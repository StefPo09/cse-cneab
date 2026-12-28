# Optional two-factor authentication for every admin-panel account

## Corrections after inspecting the code (2026-12-28)

These override the text below where they differ.

- Passkeys are not on `main`. No passkey code is added here. Session creation (`core/sessions.py`) and the audit log (`core/security_events.py`, table `security_events`) are generic so the passkey work can reuse them.
- The e-mail queue stores message text, so codes are never queued: they are sent after the response, like password-reset links. Only notices without secrets use the queue.
- There is no address verification today. Confirming an e-mail code verifies the address; if an administrator later changes it, e-mail codes are suspended until the new address is verified and the old address is told.
- `TWO_FACTOR_ENCRYPTION_KEY` is optional so existing deployments keep starting. A malformed key stops startup; a missing key disables enrolment and makes enrolled accounts fail closed.
- Recovery codes carry 80 random bits and are stored as keyed hashes (not slow password hashes), which allows atomic single use.
- A removed authenticator is deleted; the audit log keeps the fact. Admin recovery does not force re-enrolment, because the feature is optional.
- Two-person approval applies to administrator accounts. When no second approver exists, the documented emergency route is `python -m app.core.users reset-2fa <name> --reason "..."`.
- Audit history is kept 180 days and is visible only to the account's owner. Recovery request records are kept.

## Goal

Give every active account that can access the private admin panel (administrator, president, vice-presidents and secretary) the option to enable or disable two-factor authentication (2FA) on their own account. When enabled, the existing username/password login must require a second factor before a full authenticated session is created.

This is an optional account security feature. Do not force enrollment for all staff. Keep the existing password-only flow unchanged for accounts that have not enabled 2FA. This plan is separate from the passkey-login plan: implement and test the two features independently, then ensure their interaction is deliberate.

## 1. Inspect the existing authentication system first

Before coding, trace:

- FastAPI login, session creation, logout, `/me`, password change, forgotten-password/reset flows and session revocation.
- User model, SQLite/Alembic migration conventions, account activation and role authorization.
- Browser-profile bans, login attempt throttling, request-origin validation, CSRF protections and notification conventions.
- Frontend login form, account settings, account-management UI and API client.
- Existing tests and CI workflows.
- Whether a passkey implementation is already being developed or merged. Avoid duplicating authentication state or creating conflicting second-factor policies.

Document how the existing password login creates a session. The central requirement is that a user with 2FA enabled must not receive a normal authenticated session after password verification alone.

## 2. Offer two selectable verification methods

The account owner must be able to choose either of these methods for their account:

1. **Email verification code:** send a short-lived, single-use numeric code to the account's verified email address.
2. **Authenticator app (TOTP):** generate time-based one-time passwords compatible with RFC 6238 and common apps such as Authy, Microsoft Authenticator and Google Authenticator.

Allow the user to enable one method, and design the data model so both methods can be enrolled if the user later chooses that. The user must be able to choose which available method to use during login. Do not silently switch to email if the authenticator method fails or is unavailable; require an explicit choice and clearly explain the security implications.

### Authenticator-app method

Use a maintained library compatible with the project's Python version; verify its current maintenance, API and security guidance before selecting it. Do not implement the cryptographic algorithm manually. Use conventional interoperability settings (for example, a 30-second time step and six-digit codes), document the hash algorithm and permitted clock-skew window, and prevent replay of a previously accepted time-step code.

### Email-code method

Use the existing email delivery infrastructure and queue where possible. Send the code only to the email address already verified and associated with that user's account. Do not accept an arbitrary destination address supplied during login. Generate codes using a cryptographically secure random source; store only a keyed hash or other appropriately protected verifier, never the plaintext code. Codes must be short-lived (for example, five to ten minutes), single-use, invalidated when a new code is issued, and bound to the user and pending login challenge.

Apply strict per-account, per-browser and per-IP limits to code requests and verification attempts, add resend cooldowns, and avoid sending unlimited email. Use generic responses that do not reveal whether an account or email address exists. Do not include codes in logs, analytics, admin notifications or error messages. The email should identify the sign-in request and provide a clear warning not to share the code; do not include login links or session credentials.

**Security distinction:** email codes are a convenient second-step check, but are generally weaker than authenticator-app TOTP because email accounts and inboxes can be compromised and email delivery is not phishing-resistant. Explain this honestly in the UI and recommend authenticator apps for stronger protection. Do not call email verification phishing-resistant or equivalent to passkeys. Do not offer SMS as part of this plan.

## 3. Securely store 2FA state

Add a dedicated model/table and Alembic migration for account 2FA state. Choose a clear schema, potentially one-to-one with `User`, that supports:

- Whether 2FA is enabled.
- The selected/enabled method or methods (email code and/or authenticator app).
- One or more independently enrolled authenticator-app credentials per user, each with its own encrypted TOTP secret, user-assigned device label, enrollment timestamp, last-used timestamp and revocation state. Never assume that one TOTP secret represents a uniquely identifiable physical device.
- The last accepted TOTP time-step/counter for each credential, to prevent replay.
- Email-code request/verification state, including keyed code hash, expiry, attempt count, issue time and consumed state; preferably keep short-lived challenges in a dedicated table.
- When each method's setup was started, confirmed, disabled and last used.
- Created/updated timestamps and any needed recovery metadata.

Encrypt TOTP secrets at rest using authenticated encryption and a dedicated, externally configured encryption key. Do not reuse the password hash or expose the secret in API responses, logs, admin account listings or database exports intended for ordinary staff. Validate production configuration at startup; never silently use a hardcoded/default encryption key. Document backup/restore implications because encrypted secrets require the encryption key to be preserved securely.

Generate TOTP secrets and email codes with a cryptographically secure random source. Compare code verifiers safely and prevent replay. Hash recovery codes with a suitable one-way password-hashing mechanism; store only hashes, never plaintext recovery codes. Email-code verifiers should use a keyed hash with a dedicated server-side key so short numeric codes cannot be recovered by offline brute force if the database is exposed.

## 4. Enrollment and method selection

Allow each user to manage 2FA only for their own account from authenticated account settings. Enrollment and changes must require recent re-authentication with the current password or an already enrolled strong authenticator.

### A. Enable email verification

- Confirm that the account has a verified email address before enabling this method. If the project does not currently distinguish verified from unverified addresses, add a secure email-verification step before allowing email-based 2FA.
- Send a verification code to that address and require the user to enter it before enabling email verification.
- Do not let the user change the destination email during the same 2FA enrollment flow. Changing the account email must use its own verification process and notify the old address where possible.
- Explain that email codes are less secure than authenticator apps, but may be more convenient.

### B. Enable an authenticator app

1. Server generates a new TOTP secret and stores it in a pending, encrypted, not-yet-enabled state for this enrollment.
2. Client displays a standards-compatible provisioning URI as a QR code and also offers the secret as manual entry.
3. Ask the user to give this authenticator enrollment a recognizable label (for example, "Primary phone" or "Backup phone"). Do not infer or claim a precise device identity from TOTP.
4. Explain that the QR code/secret is sensitive and must not be shared. Do not persist it in browser storage, analytics or logs.
5. User enters a current authenticator-app code.
6. Server verifies the code and only then marks this individual authenticator credential as enabled.

Allow multiple independently enrolled authenticator credentials on one account, each with its own secret and label. This lets a user add a second device and later revoke one enrollment without disabling the others. Do not silently copy or expose an existing secret to add another device; use a fresh enrollment ceremony. Clearly explain that anyone who obtains a TOTP secret can generate codes, regardless of the label shown in the UI.

After at least one method is successfully enabled, generate one-time recovery codes and show them once. Pending setup must expire, must not affect login until confirmed, and must be safely discardable. Do not allow a second setup to silently replace an already enabled method.

## 5. Login flow and partial-authentication state

Modify the existing password login without weakening its current controls:

1. Verify username/password using the existing password verification path.
2. Check that the account is active and eligible for the admin panel.
3. If 2FA is not enabled, preserve the current successful login behavior.
4. If 2FA is enabled, do not create the normal `AuthSession` or set the normal session cookie yet. Instead, create a short-lived, single-use, server-side pending-authentication challenge bound to the user and the current browser context.
5. Return a response that tells the frontend a second factor is required, without revealing whether unrelated account identifiers exist.
6. User chooses one of their enabled methods: receive an email code, enter a TOTP code, or use one unused recovery code.
7. Server validates the pending challenge, expiry, user, browser context, selected method and code. Consume the challenge and code atomically.
8. Only after successful second-factor verification create the same revocable server-side session and secure HTTP-only cookie used by the existing login.

Do not treat the pending challenge as a logged-in session. It must not authorize `/me`, admin APIs, notifications, account management or any other protected endpoint. It must not be extendable indefinitely.

Apply existing origin validation, CSRF protections, browser-ban enforcement and IP/browser throttling to password, email-code request and second-factor verification steps. Rate-limit email resends and invalid email/TOTP/recovery-code attempts. A user must not be able to bypass the second factor by calling a different endpoint, replaying a prior challenge or using the forgotten-password flow to obtain a session.

## 6. Recovery codes

Generate a reasonable set of high-entropy, single-use recovery codes when enrollment is completed. Requirements:

- Generate ten unique, high-entropy recovery codes (or another clearly justified count) using a cryptographically secure random source.
- Display plaintext codes only once immediately after successful enrollment or explicit regeneration.
- Provide a clearly labeled **Download recovery codes (.txt)** action alongside the one-time display. The downloaded UTF-8 text file must contain the complete current set of plaintext codes, a brief explanation that each code is single-use, and a warning to store the file privately and securely.
- Generate the TXT file locally in the user's browser from the one-time response; do not upload it, email it, persist it on the server, or send its plaintext contents to analytics, logs or telemetry. Revoke temporary browser object URLs after the download has been initiated and avoid retaining the plaintext longer than necessary.
- Make the download an explicit user action and provide clear feedback if the browser blocks or cannot complete it. The user must be able to download the file during the one-time display; do not add a later endpoint that reveals the codes again.
- Store only secure hashes on the server. Never include plaintext codes in account APIs, admin views, notifications or database backups.
- Each code can be used once; consumption must be atomic to prevent concurrent reuse.
- Rate-limit attempts and avoid revealing whether a particular code exists.
- Show the number of remaining codes in account settings, but never show the codes themselves after the initial display.
- Require recent re-authentication to regenerate codes; invalidate all previous codes atomically when new ones are generated.
- Notify the account owner after recovery-code use or regeneration where appropriate.
- If the user loses the TXT file or closes the one-time display, do not provide a way to retrieve the old plaintext codes; require recent re-authentication and regeneration, which invalidates the previous set.

Do not provide a public endpoint that disables 2FA based only on username, email or a recovery email link.

## 7. Disable, reset and account-recovery flows

A user may manage individual 2FA methods from their own account settings after recent re-authentication and any required verification:

- Add or remove an individual authenticator-app enrollment.
- Enable or disable email verification.
- Change the preferred method among methods that remain enabled.
- Regenerate recovery codes.

Do not allow removal of the final usable second-factor/recovery route while 2FA remains enabled. If the user intends to disable 2FA entirely, require the full disable flow and recent re-authentication. Revoke other active sessions after security-sensitive changes, following the existing session-revocation policy. Notify the account owner after a method is added, removed, changed or disabled.

If the user loses access to both their authenticator and recovery codes, provide a controlled recovery process through the existing authorized administrator workflow:

- Require an administrator to verify the staff member's identity through an established offline/organizational process.
- For particularly sensitive accounts (especially the administrator account), support a two-person approval policy for recovery where operationally practical. The requester must not approve their own recovery; document an emergency exception procedure rather than creating an undocumented bypass.
- Record who requested and approved the reset, for which account, when and why.
- Notify the account owner through their configured contact address.
- Revoke active sessions and invalidate pending challenges and recovery codes.
- Require the user to enroll a new authenticator at the next appropriate sign-in, if that is the chosen policy.

Do not allow an administrator to retrieve a user's TOTP secret or recovery codes. A reset should replace/disable the factor, not reveal it. Protect the administrator account itself from unsafe self-lockout and ensure there is a documented emergency recovery procedure.

Password reset must not silently disable 2FA. Decide and document whether a successful password reset leaves 2FA intact (recommended) and ensure the reset flow cannot be used to bypass it. Account deactivation must invalidate pending challenges and prevent all login. Reactivation must not silently remove the user's 2FA configuration.

## 8. Interaction with passkeys

Keep this plan independently implementable, but define behavior if passkeys are also enabled:

- A successful WebAuthn passkey assertion with required user verification is a phishing-resistant authentication ceremony and may satisfy the configured strong-authentication policy without a second TOTP prompt. Do not accidentally require TOTP after every passkey login unless the product's explicit security policy calls for it.
- Password login for an account with TOTP enabled must still require TOTP or a recovery code.
- Do not let a user enroll a passkey or change 2FA settings using only a partial-authentication challenge.
- Require recent re-authentication before changing either method.
- Keep the two enrollment, removal, recovery and audit flows clearly distinguished in the UI.
- Treat a passkey with verified user presence and required user verification as a possible phishing-resistant sign-in route according to the separate passkey plan; do not make a weaker email fallback automatic.

If the passkey implementation is not present yet, do not add passkey code as part of this plan. Record any interface assumptions and coordinate them with the separate passkey plan.

## 9. Frontend and accessibility

Add an account security section with:

- Clear enabled/disabled status for email verification and authenticator-app TOTP separately.
- Controls to enable, disable or change the preferred method.
- Clear explanation comparing the convenience and security of email codes versus authenticator apps.
- Start/cancel setup controls.
- QR code and manual secret display during pending authenticator-app setup.
- Email address confirmation and code-entry flow for email-method setup.
- Code confirmation input with appropriate input mode and accessible label.
- One-time recovery-code display with copy guidance, a **Download recovery codes (.txt)** action, and a clear warning that the codes will not be shown again.
- Remaining recovery-code count.
- Explain that the TXT file is created locally and is not stored by the server; if it is lost, the user must regenerate the codes.
- A list of each enrolled authenticator credential with its user-assigned label, enrollment date, last-used date and an individual remove action.
- Controls to add another authenticator app/device and independently manage email verification, authenticator credentials and recovery codes.
- Prevent accidental lockout by explaining when a method cannot be removed because it is the last usable route.
- Disable and regenerate flows requiring re-authentication.
- Clear error, expiry, lockout and success messages.

Update the login page to show a second-factor step only when the server indicates that it is required. Let users choose among their enabled methods: send a code to their verified email address, enter an authenticator-app code, or use a recovery code. Support resend cooldowns and clear delivery errors without revealing whether an account exists. Preserve password-only login for accounts without 2FA. Use Romanian copy, keyboard-accessible controls, screen-reader status announcements and the existing design system. Do not rely on color alone to convey state.

## 10. Shared security dashboard, sessions and audit history

Coordinate with the passkey plan and use shared account-security infrastructure. Do not create a separate 2FA-only audit log or session-management implementation.

- Provide a **Security** overview showing registered passkeys, enabled email/TOTP methods, remaining recovery-code count and active-session count. Present factual statuses rather than a simplistic numeric security score.
- Provide an account security activity history covering successful and failed sign-ins, authentication method, passkey registration/removal, 2FA enrollment/changes/disablement, recovery-code use, administrator recovery actions and session revocation.
- Show event date/time, outcome and privacy-conscious browser/device context where available. Do not expose authentication secrets, recovery codes, email/TOTP codes, session cookies or raw session identifiers.
- Provide active-session management using the existing revocable-session model: list the user's own sessions, revoke one session, or revoke all other sessions. Re-authenticate before revoking all sessions.
- Use one shared audit-event schema/service and notification mechanism across passkey and 2FA features. Restrict access to audit history, define retention and avoid logging full authentication payloads.
- Notify the account owner about security-sensitive events, including 2FA enablement/disablement, authenticator enrollment/removal, recovery-code regeneration/use and administrator recovery. Use verified/configured contact addresses and avoid leaking secrets.
- Require recent re-authentication for sensitive changes and keep all controls accessible and consistent with the existing Romanian UI.

## 11. Testing requirements

Add backend tests for:

- Enrollment secret generation, pending setup expiry and confirmation.
- Multiple independently enrolled authenticator credentials per user, unique secrets, labels, individual removal and inability to remove the final required method.
- Incorrect, expired, malformed and replayed TOTP codes.
- Successful email-code login, TOTP login and one-time recovery-code login.
- Email code expiry, incorrect code, resend cooldown, rate limits, single-use behavior, invalidation on resend and concurrent-use race protection.
- Recovery-code reuse rejection and concurrent-use race protection.
- No full session/cookie before second-factor success.
- Pending challenge expiry, replay, browser binding and single-use behavior.
- Partial-authentication token cannot access any protected endpoint.
- Invalid attempt rate limits and lockout behavior.
- Encrypted secret storage and absence of plaintext secrets/recovery codes in database records and logs.
- Disable/regenerate requiring recent re-authentication and second-factor verification.
- Security notifications and audit events for method enrollment/removal, disablement, recovery-code use/regeneration and administrator recovery, without sensitive data leakage.
- Active-session listing, single-session revocation and revoke-all behavior using the shared session implementation.
- Two-person approval for sensitive administrator recovery where configured, including rejection of self-approval.
- Password reset preserving 2FA, account deactivation and controlled administrator recovery.
- Existing password-only login remaining unchanged for users without 2FA.
- Existing browser bans, IP/browser throttles, origin validation, roles and session revocation remaining effective.
- Passkey interaction if passkeys are implemented in the same codebase.

Add frontend tests for setup, QR/manual entry, confirmation, cancellation, adding/removing multiple authenticator enrollments, method management, recovery-code display and TXT download, login challenge, invalid code, recovery-code fallback, security dashboard, activity history, session revocation and accessible feedback. Tests must use deterministic clocks/secrets and must not depend on a real authenticator app or external email service.

## 12. Documentation and acceptance criteria

Document authenticator-app setup, safe storage of recovery codes, device migration, lost-device recovery, administrator reset procedure and the encryption-key backup requirement. Update environment examples with placeholders only; never commit real keys or secrets.

The feature is complete only when:

- Every active admin-panel account can independently enable or leave 2FA disabled.
- Accounts with 2FA enabled cannot obtain a full session with only a correct password.
- Both email verification and authenticator-app TOTP can be independently enabled and used.
- Users can enroll and manage multiple independent authenticator-app credentials, with individual labels and revocation.
- Email codes are short-lived, single-use, rate-limited and stored only as keyed hashes; TOTP secrets are encrypted at rest and recovery codes are stored only as hashes.
- The UI accurately explains that authenticator apps generally provide stronger protection than email codes.
- Challenges are short-lived, single-use and unusable as normal sessions.
- Disable/reset/recovery actions are authenticated, rate-limited and audited.
- Security-sensitive events generate appropriate notifications without exposing secrets.
- Users can inspect and revoke their own active sessions.
- The security dashboard and activity history share infrastructure with the passkey plan.
- Existing password login, forgot-password, browser bans, roles and session protections continue to work.
- All relevant backend, frontend, migration, lint, build and CI tests pass.

Do not merge or deploy. Keep implementation in its own feature branch when Claude starts coding and report the migration, required encryption-key configuration, recovery process, tests and deployment steps for review.
