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
