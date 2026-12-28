# Passkey login for every admin-panel account

## Goal

Add passkey authentication as an optional, first-class way for every active account that can access the private admin panel (administrator, president, vice-presidents and secretary). A staff member should be able to sign in with a passkey instead of typing a username and password. Keep the existing username/password login as a fallback and recovery route; do not force staff to enroll.

This is an implementation plan, not permission to change production configuration or deploy. Inspect the current repository and implement only after confirming the architecture and compatibility described below.

## 0. Decisions after inspecting the repository (2026-12-28)

These refine the sections below and win where they differ.

- Library: `webauthn` (py_webauthn) 3.1.0. No published advisories at the time of writing.
- Configuration: `WEBAUTHN_RP_ID`, `WEBAUTHN_ORIGINS`, `WEBAUTHN_RP_NAME`, `WEBAUTHN_CHALLENGE_TTL_SECONDS`. When unset in production they come from the fixed public origin already in `config.py` (never localhost), so an existing deployment keeps starting. Invalid values stop startup.
- Every account always has a password, so removing the last passkey cannot lock anyone out. No extra "last method" rule is needed.
- Discoverable credentials with required user verification; no username is asked for.
- Failed passkey assertions have their own growing per-IP delay. They do not count towards the permanent browser ban (assertions cannot be guessed, and a removed passkey still offered by a device would ban its owner). A passkey login never resets the password failure counters. An existing ban blocks passkey endpoints like all others.
- Password change and reset keep passkeys. Deactivated or non-staff accounts keep them but cannot use them. Recovery: the administrator removes an account's passkeys in the panel or with `python -m app.core.users remove-passkeys`, which also ends its sessions.
- Recent re-authentication: password or passkey confirmation, valid for 10 minutes on that session only. Password attempts share the existing password-change lock.
- 2FA (plan 09) is not implemented. Build only the shared parts (the „Securitate” section, security event log, notifications, sessions, re-authentication); show no 2FA placeholders.
- Security events are visible only to their owner and kept for 180 days.
- The optional one-time enrollment explanation is left out; enrollment is offered in „Securitate”.

## 1. Inspect the existing authentication system first

Before coding, trace and document:

- The current FastAPI login, session creation, logout, `/me` endpoint, session revocation and authentication dependencies.
- The `User` model, SQLite/Alembic migration conventions, account activation and role checks.
- Browser-profile bans, login-attempt throttling, request-origin validation and security middleware. Passkey login must not become a way around existing bans, rate limits, inactive-account checks or staff-role restrictions.
- The frontend admin login page, API client, admin account settings and any account-management UI.
- Existing CI, backend auth tests, frontend tests and test fixtures.
- The exact public origin and deployment configuration. The relying-party ID must be the site's registrable domain (not a URL or path), and the allowed origin must be the exact HTTPS origin used by the admin login page.

Do not assume file names or duplicate an existing passkey/WebAuthn implementation. Report any architectural conflicts before making schema or authentication changes.

## 2. Use the WebAuthn standard

Implement passkeys with WebAuthn/FIDO2 using a maintained, actively supported server-side library compatible with the project's Python and FastAPI versions. Verify the library's current API, maintenance status, security advisories and compatibility before choosing it. Do not implement cryptographic verification manually.

Use secure, environment-specific configuration for:

- WebAuthn relying-party ID.
- Relying-party display name (CȘE CNEAB).
- Exact allowed origin(s), HTTPS in production.
- Challenge lifetime and other library-supported security settings.

Production startup/configuration validation must reject missing, malformed or insecure WebAuthn settings. Do not silently fall back to localhost or a broad origin. Development and tests may use explicitly configured local origins.

## 3. Persist credentials safely

Add a dedicated credential model/table and Alembic migration. Store only the information required by WebAuthn, such as:

- Owning user ID (foreign key with deliberate deletion behavior).
- Credential ID, stored in a canonical binary-safe representation and uniquely indexed.
- Public key material returned by verified registration.
- Signature counter, when supported by the authenticator.
- Supported transports and backup eligibility/state when exposed by the library.
- User-friendly device label, created/updated/last-used timestamps.
- Revocation/deletion state if soft deletion is chosen.

Never store a passkey private key, biometric data, device PIN or authenticator secret. Do not log credential IDs, public-key blobs, challenges or full authentication payloads unnecessarily. Use opaque, stable, non-guessable WebAuthn user handles rather than exposing sequential database IDs.

Support more than one passkey per account so a staff member can register a phone, computer and external hardware security key. Support standards-compliant FIDO2 security keys, including USB-C and NFC transports where supported by the browser and authenticator. Treat a hardware security key as a WebAuthn authenticator, not as a separate custom authentication protocol. Enforce uniqueness and ownership at the database layer where possible.

## 4. Registration and management flow

Passkey enrollment must require an already authenticated, active staff account and a recent re-authentication with the current password (or another already enrolled strong authenticator where appropriate). Do not permit unauthenticated self-registration or enrollment on behalf of another account.

Implement the standard WebAuthn registration ceremony:

1. Authenticated user requests registration options.
2. Server creates a cryptographically random, short-lived, single-use challenge bound to that user and the current session.
3. Browser invokes `navigator.credentials.create()`.
4. Browser submits the response.
5. Server verifies challenge, origin, RP ID, ceremony type, user presence and user verification according to the chosen policy, and verifies the attestation/credential response using the library.
6. Persist the verified public credential and consume the challenge atomically.

Provide account settings for:

- Adding multiple passkeys, including platform passkeys and external FIDO2 hardware security keys where supported, with a descriptive device label.
- Listing registered passkeys with created and last-used dates, supported transport/authenticator information where reliably available, and backup eligibility/state where exposed by WebAuthn.
- Renaming a label and removing an individual passkey.
- Seeing which passkey was last used, where the library provides reliable data.
- Removing a passkey only after recent re-authentication.
- Preventing accidental lockout: do not allow removal of the final usable sign-in method unless the user has first established another valid method or completed a secure recovery process.
- Showing a confirmation and notifying the account owner after a passkey is added or removed.

Show clear guidance that synced passkeys may be available on multiple devices depending on the user's passkey provider; do not claim a credential is tied to one physical device unless that is verified.

## 5. Passkey sign-in flow

Add a clearly visible “Autentificare cu passkey” option to the admin login page, while retaining username/password and the existing forgotten-password route.

Prefer discoverable credentials (username-less passkey sign-in) if the chosen library and supported browsers can safely support it. If that is not practical, ask for the username first and then request the matching passkey. Do not collect a password in the passkey flow.

Implement the standard authentication ceremony:

1. Client requests authentication options.
2. Server creates a fresh, random, short-lived, single-use challenge.
3. Browser invokes `navigator.credentials.get()`.
4. Client sends the assertion to the server.
5. Server verifies challenge, origin, RP ID, credential ownership, signature, user-presence/user-verification flags and signature-counter behavior according to WebAuthn and library guidance.
6. Server checks the account is active and eligible for the admin panel, then creates the same kind of revocable server-side session as the existing password login.
7. Update last-used metadata and consume the challenge atomically.

Use the existing secure HTTP-only session cookie and session database; do not create a weaker parallel session mechanism. Apply existing browser-ban enforcement, origin/CSRF protections, rate limits and audit/notification conventions to passkey endpoints. Avoid account enumeration in error messages. Return generic failures for unknown credentials and invalid assertions.

If a passkey assertion is cancelled, unsupported or fails, explain that the user can retry or use the existing password login. Never silently fall back to password submission or mark login successful before server verification.

## 6. Frontend and accessibility

- Use feature detection for WebAuthn and show a useful message in unsupported browsers.
- Handle cancellation, timeout, unavailable authenticators, invalid credentials and network errors without leaving the form stuck.
- Use accessible labels, keyboard navigation, focus management and Romanian user-facing text consistent with the existing UI.
- Keep password login fully functional.
- Respect the existing light theme, brand palette and reduced-motion behavior.
- Do not display a passkey enrollment prompt on every login. Offer enrollment in account settings and optionally a single dismissible explanation.

## 7. Security, recovery and operational behavior

- Challenges must be cryptographically random, short-lived, single-use, bound to the intended user/session/ceremony, and consumed safely under concurrent requests.
- Validate exact origin and RP ID; reject cross-origin or replayed assertions.
- Require HTTPS in production and secure cookie settings.
- Do not trust client-supplied user IDs, credential ownership, counters, labels or role information.
- Ensure disabled/deactivated accounts cannot authenticate with passkeys.
- Password reset, account deactivation, role changes, session revocation and administrator account recovery must have deliberate passkey behavior. A password reset should not silently delete a user's passkeys unless the security policy explicitly requires it.
- Provide an administrator recovery procedure for a staff member who loses every passkey and cannot use the password fallback. Recovery must verify identity through the existing authorized administrative process, be audited and revoke sessions where appropriate. Do not add a hidden bypass or a public endpoint that resets credentials.
- Send security notifications to the account owner's verified/configured contact address when a passkey is registered, removed, or when all passkeys are removed. Include the event, timestamp and a safe route to review account security; never include credential secrets or authentication payloads. Avoid sending duplicate notifications for a single event.
- Record passkey registration, removal, successful authentication and relevant failures in a centralized security audit log. Store only the minimum useful metadata (user, event type, timestamp, outcome, and privacy-conscious device/browser context); never log challenges, assertion payloads, private material or unnecessary credential data. Restrict audit-log access and define retention.
- Provide active-session management through the shared account security area: list the user's active sessions with creation/last-activity time and privacy-conscious device/browser information, allow revoking one session, and allow revoking all other sessions. Reuse the existing server-side revocable-session mechanism; do not expose session tokens or raw identifiers.
- Require fresh authentication before removing a passkey, changing security settings or revoking all sessions. Apply the same recent-authentication policy across passkey and 2FA settings.
- Keep the existing browser-profile ban behavior consistent. Do not weaken the five-failure protection or accidentally let passkey attempts reset unrelated password counters.

## 8. Testing requirements

Add backend tests for:

- Successful registration and authentication.
- Invalid signature, wrong challenge, wrong origin, wrong RP ID, wrong ceremony type and replayed challenge.
- Expired challenge and concurrent/repeated challenge consumption.
- Credential ownership mismatch and unknown credential.
- Inactive account, deleted/revoked credential and invalid signature-counter behavior.
- Multiple credentials per user and duplicate credential-ID rejection.
- Registration/removal requiring authenticated recent re-authentication.
- Hardware security key registration and authentication where supported, including supported USB-C/NFC transport cases.
- Notifications and audit events for passkey registration, removal and use, without leaking sensitive payloads.
- Active-session listing, single-session revocation and revoke-all behavior using the existing session model.
- Preventing removal of the final usable sign-in method.
- Password login remaining available.
- Existing browser bans, throttling, role authorization and server-side session revocation still applying.
- Password reset, account deactivation and account recovery interactions.

Add frontend tests for supported/unsupported browsers, cancellation, errors, successful redirect, accessible controls and password fallback. Use deterministic WebAuthn test fixtures or a library-supported test verifier; do not depend on physical hardware in CI. Add at least one end-to-end flow using a virtual authenticator if the existing browser test stack supports it.

## 9. Shared account security experience

Coordinate with the separate 2FA plan so both features use one coherent account-security area and shared backend infrastructure rather than implementing competing versions.

- Provide a **Security** overview showing registered passkeys, enabled 2FA methods, remaining recovery-code count and active-session count. Present factual statuses, not a simplistic numeric security score; do not imply that merely enabling more methods always makes an account safer.
- Provide a passkey management view with individual labels, registration/last-used dates and safe removal controls.
- Provide a security activity history covering successful and failed sign-ins, authentication method, passkey registration/removal, 2FA changes, recovery-code use, administrator recovery actions and session revocation. Show date/time and privacy-conscious browser/device context where available.
- Provide active-session management: inspect the user's own sessions, revoke one session, or revoke all other sessions. Never expose session cookies, tokens or raw session identifiers.
- Use one shared audit-event schema/service and notification mechanism across passkey and 2FA features. Keep event access restricted, define retention, and avoid logging secrets or full authentication payloads.
- Notify users about security-sensitive changes, with clear guidance to contact an administrator if they did not initiate the change.
- Require recent re-authentication for sensitive changes, including adding/removing passkeys, changing 2FA methods and revoking all sessions.
- Keep all controls accessible, keyboard navigable and consistent with the existing Romanian UI and design system.

## 10. Documentation and acceptance criteria

Update the relevant admin/user documentation and deployment example with the required WebAuthn configuration, enrollment steps, supported-browser caveats and recovery procedure. Never include production secrets.

The feature is complete only when:

- Every active admin-panel account can optionally enroll one or more passkeys.
- A registered passkey can sign in without entering username/password (or username is requested only if discoverable credentials are not supported).
- Existing username/password and forgotten-password flows continue to work.
- WebAuthn verification is performed server-side using a maintained library.
- Existing session, browser-ban, rate-limit and role protections remain effective.
- Users can inspect, label, register and remove their own passkeys safely, including compatible external FIDO2 security keys.
- Security-sensitive passkey events are audited and users are notified.
- Users can inspect and revoke their own active sessions.
- The shared security overview and activity history integrate with the 2FA plan without duplicate infrastructure.
- Recovery and account deactivation behavior is documented and tested.
- All relevant backend, frontend, migration, lint, build and CI tests pass.

Do not merge or deploy. Keep the implementation in a dedicated feature branch and report the migration, configuration, tests and any deployment steps required for review.
