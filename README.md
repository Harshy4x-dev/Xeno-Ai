# XENO AI

**Intelligence, in motion.**

XENO AI is an AI-native business operating system concept designed to connect customers, operations, workflows, projects and business intelligence in one workspace.

## Stack
- Next.js + TypeScript
- Firebase Authentication, Cloud Firestore and Storage
- GSAP motion
- Three.js for future immersive 3D experiences
- Vercel hosting

## Local development
1. Install Node.js 20 or newer.
2. Run `npm install`.
3. Copy `.env.example` to `.env.local`.
4. Add the Firebase web app configuration values.
5. Run `npm run dev`.

## Current milestone
The first commit establishes the Nexus brand foundation and responsive marketing landing page. Product modules and Firebase-backed application features will be implemented in subsequent milestones.

## Security
Never commit Firebase service-account credentials, private API keys or populated environment files. Only Firebase web-app configuration values intended for client use belong in the `NEXT_PUBLIC_` variables. Enforce access through Firebase Security Rules and server-side authorization.