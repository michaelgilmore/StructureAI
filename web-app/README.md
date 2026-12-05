# Structure — web app

A React + TypeScript single-page app with the same functionality as
`android-app/` — same backend (`aws-backend/`), same Cognito user pool,
same accounts and data. See the root `README.md` and `docs/architecture.md`
for the overall project; this file covers only what's specific to the web
app.

## What's here

- **Auth** (`src/auth/`) — real SRP sign-in via
  [`amazon-cognito-identity-js`](https://github.com/aws-amplify/amplify-js/tree/main/packages/amazon-cognito-identity-js),
  the browser-side equivalent of the Android app's AWS Mobile SDK Cognito
  module (`android-app/.../auth/CognitoAuthManager.kt`). Authenticates
  against its own Cognito app client (`auth-stack.ts`'s `WebClient`, no
  secret, SRP-only) rather than reusing the Android app's client, so the
  two surfaces have independent token lifetimes.
- **API client** (`src/api/`) — a thin `fetch` wrapper
  (`src/api/client.ts`) that attaches a Bearer token to every request,
  plus one file per resource (`todos.ts`, `goals.ts`, `routines.ts`,
  `ai.ts`) mirroring the Android app's Retrofit `*ApiService.kt`
  interfaces against the same HTTP API (`aws-backend/infra/lib/api-stack.ts`,
  already CORS-open — `allowOrigins: ['*']`).
- **Screens** (`src/pages/`) — Today (Pod), Todos (list + full create/edit
  form), Goals & Routines (segmented tabs, routine progress bar, "Create
  task" action), Planner + Dialog (AI chat — plan/todo/general/planning
  subjects, created-todo chips, due-date-suggestion accept flow),
  Settings, and the completed-todos Report — one per corresponding Android
  screen; see each file's doc comment for which Kotlin file it mirrors.
- **CDK hosting** — `aws-backend/infra/lib/web-hosting-stack.ts`
  provisions an S3 bucket + CloudFront distribution (private bucket, OAI,
  SPA-style 403/404→index.html fallback) and deploys this app's `dist/`
  build output into it. Wired into `aws-backend/bin/todo-ai.ts` as
  `TodoAi-WebHosting`, alongside the existing stacks.

## What this app deliberately leaves out

Two scope decisions were made up front, both confirmed before building:

- **No voice input.** The Android app's voice-first flow
  (`VoiceInputButton`, auto-listen-on-launch, etc.) has no web equivalent
  here — everything is typing/clicking. Could be added later with the
  [Web Speech API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Speech_API)
  if wanted.
- **No offline-first local cache.** `android-app/` has Room + a sync
  outbox (`TodoRepository`/`GoalRepository`/`RoutineRepository`) so it
  works offline and queues changes. This web app calls the API directly
  on every read/write (`src/data/*Context.tsx`) and surfaces a network
  failure as an error to show, rather than queuing it — the same
  simplification `AiRepository` already uses for AI screens on Android
  ("AI screens have no local cache"). A failed request here just means
  "try again"; nothing is lost silently, but nothing works offline either.
- **Report is a live filter + browser print, not a generated PDF file.**
  Android's Report screen (`util/PdfReportGenerator.kt`) builds an actual
  PDF on-device. This web app's `src/pages/ReportPage.tsx` filters the
  live `/todos` list by `completedAt` and offers the browser's own
  print-to-PDF (`window.print()`, with a `@media print` stylesheet) for a
  shareable copy instead of pulling in a PDF-generation library.

If any of these turn out to matter in practice, they're all addable later
without restructuring anything above them.

## Setup

```sh
cd web-app
npm install
cp .env.example .env.local   # fill in with the same values as android-app/local.properties:
                              #   api.baseUrl         -> VITE_API_BASE_URL
                              #   cognito.userPoolId  -> VITE_COGNITO_USER_POOL_ID
                              #   cognito.region      -> VITE_COGNITO_REGION
                              # VITE_COGNITO_CLIENT_ID is this app's OWN client
                              # id — the `WebUserPoolClientId` CDK output from
                              # TodoAi-Auth, NOT android-app's COGNITO_CLIENT_ID.
npm run dev                  # local dev server
npm run typecheck            # tsc --noEmit
npm run build                # production build -> dist/
```

As with `aws-backend/`, this environment's `node_modules/.bin/tsc` shim can be
broken on some Linux setups (resolves to a Windows-only `node.exe`); if `npm
run typecheck`/`build` fails with `node.exe: not found`, run the compiler
directly instead: `node node_modules/typescript/bin/tsc --noEmit`. (This is
an environment quirk of certain Linux shells, not a project issue — an
ordinary Windows/macOS `npm install && npm run build` is unaffected.)

## Deploying the hosting stack

Build first, then deploy from `aws-backend/` as usual — `WebHostingStack`
reads `web-app/dist` as a CDK asset at synth time, so the build has to
exist before `cdk synth`/`deploy` runs:

```sh
cd web-app && npm run build
cd ../aws-backend
npx cdk deploy TodoAi-WebHosting
```

The stack's `SiteUrl` output is the CloudFront URL to visit. Re-run both
steps (build, then `cdk deploy TodoAi-WebHosting`) whenever the web app
changes — there's no separate CI/CD here yet, same manual-deploy posture
as the rest of this project.

## Account

Same Cognito user pool as the Android app — no separate sign-up here
either (self-sign-up is off server-side; see `auth-stack.ts`). Sign in
with the same account created via `admin-create-user` for the Android app;
both surfaces see the same todos/goals/routines/conversations.

"Forgot password?" on the login page (`pages/ForgotPasswordPage.tsx`,
`auth/cognito.ts`'s `beginForgotPassword`/`confirmForgotPassword`) mirrors
the Android app's equivalent — same user pool, same
`accountRecovery: EMAIL_ONLY` config in `auth-stack.ts`, no backend change
needed here either.
