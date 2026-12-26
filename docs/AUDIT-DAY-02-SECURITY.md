# XENO AI — Security Audit Update (2026-12-26)

## Scope

Source review of authentication routes, Firebase Admin initialization, the XENO Core chat API, Firebase client initialization, workspace persistence, repository Firebase rules/configuration, and Vercel environment-variable names. This is a source/configuration audit, not a full production penetration test.

## Authentication findings

### Password login

- Server-side Firebase Identity Toolkit password sign-in is used; the browser receives a Firebase custom token.
- Login IP attempts are rate-limited to 10 per 15-minute window using a SHA-256 hashed address key.
- Failed credentials are additionally limited to five attempts per email+IP pair per 15-minute window.
- The earlier global email-only lockout was removed because it allowed an attacker on another network to lock a known user out. Commit: `d1fdaa2b6d57e3ad19b46eb6ce125e937d68ed0a`.
- Account+IP scoping reduces cross-network lockout abuse, but distributed password guessing and the trustworthiness of proxy IP headers still require security testing.
- Rate-limit documents are written to Firestore collections (`loginIpRateLimits`, `loginAccountIpRateLimits`, `otpIpRateLimits`, and `otpVerifyIpRateLimits`). Current source does not set a Firestore TTL/expiry field on these records; stale documents may accumulate. Decide and configure a retention/TTL policy before broad release.
- Turnstile verification is implemented in the route, but is conditional on `TURNSTILE_SECRET_KEY`.

### Signup OTP

- OTP is generated with a cryptographically secure random integer, stored as a secret-bound SHA-256 hash, and expires after 10 minutes.
- Send endpoint applies a five-per-IP/15-minute limit and a 60-second per-email resend cooldown.
- Verification uses a Firestore transaction for expiry, attempt counting, and one-time consumption; incorrect attempts are capped at five.
- Verification endpoint has an additional 10-per-IP/15-minute limit.
- Corrected the email and six-digit-code regular expressions in commit `16dfe17d3a7c911d95a4907e9c46499923d2e0b7`.
- Fixed recovery when Firebase account creation fails transiently: the still-valid challenge is released for retry, except for email-already-exists. Commit `b84ca04d834cc6ae4112abba09957124395de348`.
- Remaining runtime tests: successful signup, invalid code, expired code, fifth incorrect attempt, replay, duplicate email, transient Firebase failure, and rate-limit behaviour.

### Turnstile configuration

Vercel production environment-variable inventory (names only; secret values were not retrieved) does not contain:
- `NEXT_PUBLIC_TURNSTILE_SITE_KEY`
- `TURNSTILE_SECRET_KEY`

Therefore Turnstile is not active in production yet. Configure both keys and redeploy before treating CAPTCHA protection as enabled.

## Firebase configuration and data access

- Vercel's `FIREBASE_ADMIN_PROJECT_ID` and `NEXT_PUBLIC_FIREBASE_PROJECT_ID` both identify `xeno-ai2`, matching the intended Firebase project.
- The repository's `firestore.rules` explicitly denies all browser/client reads and writes. Firebase Admin SDK operations on trusted server routes bypass Firestore Security Rules.
- No root `storage.rules` or `firebase.json` exists in the repository.
- Firebase Console Firestore and Storage rules have not been independently verified. Do not loosen rules until collection ownership, client access requirements, and field validation are designed.
- Storage is initialized in `lib/firebase.ts`, but source review did not identify a current upload/download implementation in the checked application modules. Confirm against the complete product requirements before enabling client Storage access.

## XENO Core chat and persistence

- `app/api/chat/route.ts` requires a Firebase ID token and verifies it server-side before calling Gemini.
- Chat API has a per-UID request limit (12 requests per minute) and a 128 KB request-body cap.
- Workspace chat history and business profile are currently stored in browser `localStorage`, namespaced by Firebase UID. They are not cross-device persistent records yet.
- Persistent Firestore chat/business-memory work remains blocked on the security/data-model tasks.

## Required next checks

1. Confirm Firebase Console Firestore Rules and Storage Rules for project `xeno-ai2`.
2. Configure Turnstile site and secret keys in Vercel production, then redeploy.
3. Run authenticated and unauthenticated login/signup/recovery smoke tests and OTP replay/abuse tests.
4. Design explicit user-owned Firestore collections and Storage paths before changing deny-all rules.
5. Add a Firestore TTL/retention policy for hashed rate-limit records and verify expiry behaviour.
6. Add automated tests for auth failure paths, proxy-IP handling, and distributed guessing scenarios.

## Deployment evidence

- Regex correction commit: `16dfe17d3a7c911d95a4907e9c46499923d2e0b7` — production deployment confirmed READY.
- OTP transient-recovery commit: `b84ca04d834cc6ae4112abba09957124395de348` — subsequent deployments were deployed; see current production history.
- Account-lockout mitigation commit: `d1fdaa2b6d57e3ad19b46eb6ce125e937d68ed0a` — production deployment `dpl_9f3weLXewNPjEHLpwJLbz4AiF4ZQ` confirmed READY. Homepage and `/access` returned HTTP 200; no error/fatal runtime logs were returned in the checked 30-minute window. This is route smoke evidence, not end-to-end authentication verification.
