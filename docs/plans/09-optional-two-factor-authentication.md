# Optional two-factor authentication for every admin-panel account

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

## 2. Choose a standard authenticator-app method

Implement time-based one-time passwords (TOTP) compatible with common authenticator applications and RFC 6238. Use a maintained library compatible with the project's Python version; verify its current maintenance, API and security guidance before selecting it. Do not implement the cryptographic algorithm manually.

Use conventional interoperability settings supported by authenticator apps (for example, a 30-second time step and six-digit codes), and document the chosen hash algorithm and permitted clock-skew window. Keep the accepted time window narrow and prevent the same time-step code from being replayed for the same account.

Do not use SMS as the default second factor. Do not send one-time codes by email and describe that as strong 2FA. Email may be used for security notifications and recovery communication, but not as a substitute for TOTP.

## 3. Securely store 2FA state

Add a dedicated model/table and Alembic migration for account 2FA state. Choose a clear schema, potentially one-to-one with `User`, that supports:

- Whether 2FA is enabled.
- An encrypted TOTP secret (not plaintext).
- When setup was started and when 2FA was enabled.
- The last accepted TOTP time-step/counter, to prevent replay.
- Created/updated timestamps and any needed recovery metadata.

Encrypt TOTP secrets at rest using authenticated encryption and a dedicated, externally configured encryption key. Do not reuse the password hash or expose the secret in API responses, logs, admin account listings or database exports intended for ordinary staff. Validate production configuration at startup; never silently use a hardcoded/default encryption key. Document backup/restore implications because encrypted secrets require the encryption key to be preserved securely.

Generate secrets with a cryptographically secure random source. Use constant-time comparison where applicable. Hash recovery codes with a suitable one-way password-hashing mechanism; store only hashes, never plaintext recovery codes.

## 4. Enrollment flow

Allow each user to manage 2FA only for their own account from authenticated account settings.

Enrollment must require recent re-authentication with the current password or an already enrolled strong authenticator. Then:

1. User chooses “Activează autentificarea în doi pași”.
2. Server generates a new TOTP secret and stores it in a pending, not-yet-enabled state.
3. Client displays a standards-compatible provisioning URI as a QR code and also offers the secret as manual entry for accessibility and authenticator apps that cannot scan.
4. Explain that the QR code/secret is sensitive and must not be shared. Do not persist it in browser storage, analytics or logs.
5. User enters a current authenticator-app code.
6. Server verifies the code and only then marks 2FA as enabled.
7. Generate a set of one-time recovery codes and show them once, with an instruction to save them securely. Do not show them again later; allow regeneration only after re-authentication, invalidating all old recovery codes.

Pending setup must expire after a short, documented period and must not affect login until confirmed. A failed or abandoned setup must be safely discardable. Prevent a second concurrent setup from replacing an already enabled secret without a deliberate authenticated change flow.

## 5. Login flow and partial-authentication state

Modify the existing password login without weakening its current controls:

1. Verify username/password using the existing password verification path.
2. Check that the account is active and eligible for the admin panel.
3. If 2FA is not enabled, preserve the current successful login behavior.
4. If 2FA is enabled, do not create the normal `AuthSession` or set the normal session cookie yet. Instead, create a short-lived, single-use, server-side pending-authentication challenge bound to the user and the current browser context.
5. Return a response that tells the frontend a second factor is required, without revealing whether unrelated account identifiers exist.
6. User submits a TOTP code or one unused recovery code.
7. Server validates the pending challenge, expiry, user, browser context, code and replay state. Consume the challenge atomically.
8. Only after successful second-factor verification create the same revocable server-side session and secure HTTP-only cookie used by the existing login.

Do not treat the pending challenge as a logged-in session. It must not authorize `/me`, admin APIs, notifications, account management or any other protected endpoint. It must not be extendable indefinitely.

Apply existing origin validation, CSRF protections, browser-ban enforcement and IP/browser throttling to both the password and second-factor steps. Rate-limit invalid TOTP and recovery-code attempts. A user must not be able to bypass the second factor by calling a different endpoint, replaying a prior challenge or using the forgotten-password flow to obtain a session.

## 6. Recovery codes

Generate a reasonable set of high-entropy, single-use recovery codes when enrollment is completed. Requirements:

- Display plaintext codes only once immediately after successful enrollment or explicit regeneration.
- Store only secure hashes.
- Each code can be used once; consumption must be atomic to prevent concurrent reuse.
- Rate-limit attempts and avoid revealing whether a particular code exists.
- Show the number of remaining codes in account settings, but never show the codes themselves.
- Require recent re-authentication to regenerate codes; invalidate all previous codes when new ones are generated.
- Notify the account owner after recovery-code use or regeneration where appropriate.

Do not provide a public endpoint that disables 2FA based only on username, email or a recovery email link.

## 7. Disable, reset and account-recovery flows

A user may disable 2FA from their own account settings only after recent re-authentication and verification of a current TOTP code or unused recovery code. Revoke other active sessions after a security-sensitive change, following the existing session-revocation policy. Notify the account owner that 2FA was disabled.

If the user loses access to both their authenticator and recovery codes, provide a controlled recovery process through the existing authorized administrator workflow:

- Require an administrator to verify the staff member's identity through an established offline/organizational process.
- Record who performed the reset, for which account, when and why.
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

If the passkey implementation is not present yet, do not add passkey code as part of this plan. Record any interface assumptions and coordinate them with the separate passkey plan.

## 9. Frontend and accessibility

Add an account security section with:

- Clear enabled/disabled status.
- Start/cancel setup controls.
- QR code and manual secret display during pending setup.
- Code confirmation input with appropriate input mode and accessible label.
- One-time recovery-code display with copy/print guidance and a clear warning that the codes will not be shown again.
- Remaining recovery-code count.
- Disable and regenerate flows requiring re-authentication.
- Clear error, expiry, lockout and success messages.

Update the login page to show a second-factor step only when the server indicates that it is required. Support authenticator codes and recovery codes without exposing which code was expected. Preserve password-only login for accounts without 2FA. Use Romanian copy, keyboard-accessible controls, screen-reader status announcements and the existing design system. Do not rely on color alone to convey state.

## 10. Testing requirements

Add backend tests for:

- Enrollment secret generation, pending setup expiry and confirmation.
- Incorrect, expired, malformed and replayed TOTP codes.
- Successful TOTP login and successful one-time recovery-code login.
- Recovery-code reuse rejection and concurrent-use race protection.
- No full session/cookie before second-factor success.
- Pending challenge expiry, replay, browser binding and single-use behavior.
- Partial-authentication token cannot access any protected endpoint.
- Invalid attempt rate limits and lockout behavior.
- Encrypted secret storage and absence of plaintext secrets/recovery codes in database records and logs.
- Disable/regenerate requiring recent re-authentication and second-factor verification.
- Password reset preserving 2FA, account deactivation and controlled administrator recovery.
- Existing password-only login remaining unchanged for users without 2FA.
- Existing browser bans, IP/browser throttles, origin validation, roles and session revocation remaining effective.
- Passkey interaction if passkeys are implemented in the same codebase.

Add frontend tests for setup, QR/manual entry, confirmation, cancellation, recovery-code display, login challenge, invalid code, recovery-code fallback and accessible feedback. Tests must use deterministic clocks/secrets and must not depend on a real authenticator app or external email service.

## 11. Documentation and acceptance criteria

Document authenticator-app setup, safe storage of recovery codes, device migration, lost-device recovery, administrator reset procedure and the encryption-key backup requirement. Update environment examples with placeholders only; never commit real keys or secrets.

The feature is complete only when:

- Every active admin-panel account can independently enable or leave 2FA disabled.
- Accounts with 2FA enabled cannot obtain a full session with only a correct password.
- TOTP and one-time recovery codes work securely.
- TOTP secrets are encrypted at rest and recovery codes are stored only as hashes.
- Challenges are short-lived, single-use and unusable as normal sessions.
- Disable/reset/recovery actions are authenticated, rate-limited and audited.
- Existing password login, forgot-password, browser bans, roles and session protections continue to work.
- All relevant backend, frontend, migration, lint, build and CI tests pass.

Do not merge or deploy. Keep implementation in its own feature branch when Claude starts coding and report the migration, required encryption-key configuration, recovery process, tests and deployment steps for review.
