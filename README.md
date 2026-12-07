<div align="center">

# Qapture

**A QA workspace for managing projects, tracking bugs, and accelerating test design.**

[Repository](https://github.com/AbhishekTopiwala/Bug-Tracking-Tool)

</div>

---

## Overview

Qapture is a web-based QA and bug-tracking application. The codebase includes role-aware workflows for QA users, developers, and administrators, with project and defect management alongside AI-assisted testing utilities.

## Features

- **Authentication and access control:** email/password sign-up and sign-in, protected routes, and role-aware navigation.
- **Project management:** create and manage projects and assign team members.
- **Bug tracking:** create, view, update, and organize bug reports with status, priority, comments, attachments, and activity history.
- **Team workflows:** separate administrator and developer areas, plus QA-facing project and bug views.
- **AI bug report drafting:** turn short QA notes into structured bug reports.
- **AI test case generation:** generate positive, negative, and edge test cases from a feature description or uploaded page image.
- **Similar bug suggestions:** compare a new bug title against existing project bugs.
- **Notifications:** receive in-app updates.
- **Public project status view:** expose a project-level status page.
- **CSV export:** export generated test cases.

AI-assisted features use the Gemini API. Generated content should be reviewed by a tester before it is accepted as a final test artifact.

## Tech stack

| Area | Technologies |
|---|---|
| Frontend | React 19, Vite |
| Routing and UI | React Router, Lucide React, Framer Motion |
| Authentication and data | Firebase Authentication, Cloud Firestore |
| AI utilities | Google Gemini API |
| File uploads | Cloudinary |

## Run locally

### Prerequisites

- Node.js and npm
- A Firebase project
- A Google AI Studio API key for Gemini-powered features
- A Cloudinary account and upload preset for attachment uploads

### 1. Clone and install

~~~bash
git clone https://github.com/AbhishekTopiwala/Bug-Tracking-Tool.git
cd Bug-Tracking-Tool
npm install
~~~

### 2. Configure environment variables

Copy the example file:

~~~bash
cp .env.example .env.local
~~~

On Windows Command Prompt:

~~~bat
copy .env.example .env.local
~~~

Fill in the Firebase web app configuration and Gemini key in .env.local. The complete variable names are listed in the .env.example file.

In Firebase Console, configure the web app and enable Email/Password authentication. Set up Cloud Firestore and deploy or adapt the rules and indexes in this repository for your environment.

### 3. Start the development server

~~~bash
npm run dev
~~~

Vite prints the local URL in the terminal.

### 4. Build and lint

~~~bash
npm run build
npm run lint
~~~

## Deployment

The repository includes configuration for Vercel and Firebase Hosting. Connect the repository to your chosen host, configure the same environment variables in its project settings, and deploy the production build.

## Security notes

- Do not commit .env.local or real credentials.
- Variables prefixed with VITE_ are bundled into client-side code. Treat them as browser-visible, not as server secrets.
- Review firestore.rules and storage.rules before deploying. The current Firestore rules allow broad access to several collections for authenticated users; tighten them around project membership and role permissions for a real multi-user deployment.
- Restrict API keys and upload settings to the minimum permissions and domains required by your deployment.
- Keep AI-generated bug reports and test cases under human review.

## Repository structure

~~~text
src/
├── components/     # Shared layout and route components
├── contexts/       # Authentication and user state
├── firebase/       # Firebase initialization
├── pages/          # QA, developer, and admin screens
├── services/       # Firestore, Gemini, and upload services
├── styles/         # Application styles
└── utils/          # Shared utilities
~~~

---

<div align="center">

Built to support better QA collaboration and more consistent defect reporting.

</div>
