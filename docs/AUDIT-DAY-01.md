# XENO AI — Day 1 Audit Findings

Audit date: 2026-12-26
Scope: Read-only review of the current `main` branch. No production data or secrets were accessed. No application behaviour was changed during this audit.

## Current baseline

- Stack: Next.js 15, React 19, TypeScript, Firebase Authentication, Firestore, Firebase Storage, Firebase Admin SDK, Gemini API, and Vercel.
- The chat endpoint verifies a Firebase ID token before calling Gemini.
- Email OTP signup stores challenge records in the Firestore `emailOtpChallenges` collection.
- Business profile and conversation history are currently stored in browser `localStorage`, keyed by Firebase UID.
- Projects, CRM, Flow, and Insights are visible in the workspace navigation but are explicitly marked as in development.

## Findings

### P1 — Firebase project configuration is inconsistent
- `.env.example` currently points the public Firebase configuration at project `xeno-ai2`.
- The Admin SDK uses separate `FIREBASE_ADMIN_*` variables and does not enforce that its project ID matches the public Firebase project.
- The Vercel project environment was inspected without decrypting secrets. Its production public Firebase project ID and Admin SDK project ID are both set to `xeno-ai2`; the public auth domain and storage bucket also point to `xeno-ai2`.
- The repository's `.env.example` matches that current Vercel project configuration. The previously remembered `xeno-ai` project name is not the active project ID shown in Vercel.
- No project-ID mismatch is currently evident in the inspected production Vercel variables. Firebase Console must still be checked to confirm the deployed project's Auth, Firestore and Storage resources are configured as expected.

### P1 — Persistent product data is not implemented yet
- Chat history and business profile use browser `localStorage`; they are not cross-device or server-persistent.
- The current chat route accepts the conversation supplied by the client and does not load or save conversation records in Firestore.
- Risk: users can lose history when browser storage is cleared and cannot continue reliably across devices.

### P1 — Chat endpoint has no visible application-level rate limit or usage quota
- The route validates a Firebase ID token and caps the request at 30 messages, with each message truncated to 8,000 characters.
- No per-user request budget, concurrency limit, or durable usage metering is present in the inspected route.
- Firebase Authentication's own protections do not replace API-level quota and abuse controls.
- Risk: authenticated accounts can consume excessive Gemini quota or incur unexpected costs.

### P1 — Firestore and Storage security rules were not found in the repository root
- A root-level `firestore.rules` file is absent from the current repository contents.
- This does not prove that Firebase Console rules are missing; deployed rules must be inspected separately.
- Risk: access isolation cannot be verified from repository code alone.

### P2 — OTP throttling needs stronger concurrency and abuse controls
- Sending a code has a 60-second per-email cooldown stored in a Firestore transaction.
- Verification permits up to five attempts, but the read/check/update sequence is not transactional; concurrent requests may race.
- No IP/device-level throttling is visible in the inspected send/verify routes.
- Risk: parallel verification attempts and distributed signup abuse are not adequately controlled.

### P2 — Gemini model configuration is hard-coded
- The chat route directly calls `gemini-4-hydrogen`.
- Temporary 503 responses are retried, but 429 quota responses are returned to the user without a fallback or backoff policy.
- The model identifier is not read from an environment variable.
- Risk: model availability or quota changes require a code deployment and can interrupt service.

### P2 — Authentication token verification result is not retained
- The chat route calls `verifyIdToken`, but discards the decoded identity.
- This is not currently an authorization bypass by itself because the route has no user-specific data operation, but future persistence and quotas must use the verified UID, never a client-supplied UID.

### P3 — Product modules are still placeholders
- Projects, CRM, Flow, and Insights are displayed as navigation items but the current workspace labels them as in development.
- No evidence of working database-backed implementations for these modules was found in the inspected workspace page.

## Day 1 acceptance status

- [x] Inspect the current chat route and workspace data handling.
- [x] Inspect Firebase client and Admin SDK configuration.
- [x] Inspect OTP send and verification routes.
- [x] Identify placeholder modules and current persistence boundaries.
- [x] Confirm Vercel production public and Admin Firebase project IDs match: `xeno-ai2`.
- [ ] Inspect deployed Firestore and Storage rules in Firebase Console.
- [ ] Run a clean production build and record the result (latest production deployment is currently building).

## Do not change yet

Do not blindly replace `xeno-ai2` with `xeno-ai` until the production Vercel environment and Firebase Console project are confirmed. Do not deploy permissive Firestore or Storage rules as a workaround.


## Day 2 — Security verification and baseline testing

Audit date: 2026-12-26

### Verified during Day 2

- [x] Confirmed the latest production deployment for commit `f28a39df37ab2b56114399f1b3147506e32f82a7` is `READY` on Vercel.
- [x] Re-inspected the production chat route. Firebase ID-token verification is present; the decoded UID is not retained for per-user authorization, metering, or quotas.
- [x] Re-inspected OTP send and verify routes. Send cooldown is transaction-backed (60 seconds per normalized email). Verification attempts are incremented with a separate read/update sequence, so simultaneous attempts can race.
- [x] Confirmed there is no `firebase.json`, root `firestore.rules`, or root `storage.rules` in the repository paths checked. This does not establish whether rules exist in Firebase Console.
- [x] Queried Vercel production runtime logs for the latest 30 minutes; the logs API returned no records. This is not proof that all routes work or that no errors occurred.
- [x] Confirmed the Vercel Hobby runtime-log retention rejected a 60-minute query; no broader runtime-log conclusion can be made from that failed query.

### Day 2 findings and limits

1. **P1 — Firestore and Storage rules remain unverified.** The repository has no Firebase deployment config or rules files at the checked root paths, and this workspace has no direct Firebase Console access. Do not deploy guessed or permissive rules.
2. **P1 — Chat usage controls remain absent.** Authentication is checked, but the route has no visible per-user rate limit, concurrency control, or durable usage accounting.
3. **P2 — OTP verification attempts are not atomic.** Concurrent requests can read the same attempt count and both proceed before either update is committed. This should be replaced with a transaction that checks expiry/attempt count and increments atomically.
4. **P2 — Production smoke tests are incomplete.** Vercel reports the deployment as READY, but runtime logs alone cannot prove that signup, login, authenticated chat, Firestore access, or Storage access work end to end.

### User-side verification required

Open Firebase Console for project `xeno-ai2` and share screenshots of:
- Authentication → Sign-in method (enabled providers only; hide personal email addresses if shown).
- Firestore Database → Rules.
- Storage → Rules.

Do not share service-account private keys, API secrets, OTP values, or other credentials.

### Day 2 status

- [x] Production deployment state checked.
- [x] Chat authentication and quota boundary rechecked.
- [x] OTP send/verify security paths rechecked.
- [x] Repository Firebase rules/config presence checked.
- [ ] Firebase Console Authentication, Firestore Rules, and Storage Rules inspected.
- [ ] Authenticated and unauthenticated production smoke tests completed.
- [ ] Clean production build independently executed and recorded.

**Status: IN PROGRESS.** No application code or production configuration was changed during this Day 2 review.


## Day 3 — OTP verification hardening

Audit date: 2026-12-26

### Implemented
- Reworked `app/api/auth/verify-otp/route.ts` so challenge lookup, expiry checks, attempt-count checks, failed-attempt increments, and one-time challenge consumption run inside a Firestore transaction.
- Added explicit rejection for already-consumed challenges.
- The fifth incorrect attempt now locks and deletes the challenge atomically, preventing parallel requests from bypassing the attempt limit.
- Kept the existing email normalization, six-digit code format, hashed-code comparison, name check, and Firebase account creation flow.

### Verification still required
- [ ] Confirm the Firestore Admin SDK has access to the `emailOtpChallenges` collection in the active production project.
- [ ] Run concurrent incorrect-code tests and confirm the attempt cap cannot be bypassed.
- [ ] Run a successful signup test and confirm the OTP cannot be replayed.
- [ ] Run a clean production build and verify the deployment reaches READY.
- [ ] Confirm failure recovery if Firebase account creation fails after the OTP challenge is marked consumed.

**Status: Implemented in source; not yet runtime-verified.**
