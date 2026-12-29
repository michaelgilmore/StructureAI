# Structure

A todo manager that plans your day, week, month, and year with you — running on
Amazon Bedrock when you're anywhere, or on your own Ollama box at home, reached
over Telegram, when you'd rather keep it local.

**Status:** Phase 0 (Cognito auth, Todo CRUD API, reminder scan), Phase 1
(`android-app/` — auth, todo CRUD, recurrence/reminders, offline sync, push
notifications, Settings screen), and Phase 2 (Bedrock-backed plan
generation + dialog, Cloud mode only) are all deployed/built and
**confirmed working end to end** against the real AWS account — backend,
the Android Planner/Dialog screens, the Settings screen, and push
notifications (a real device test: create a reminder, get the actual
notification) — see
[`aws-backend/lambdas/ai-orchestrator/README.md`](aws-backend/lambdas/ai-orchestrator/README.md),
[`aws-backend/README.md`](aws-backend/README.md#push-notifications-phase-1-follow-up),
and [`android-app/README.md`](android-app/README.md#about-verification)
for the real bugs that surfaced (and were fixed) getting there — including
a device-registration-timing bug in the push notification path. AI mode
(Cloud/Home) is now persisted via DataStore as groundwork for Phase 3, but
Home mode itself still isn't selectable — see
[`docs/architecture.md`](docs/architecture.md) §08.

Phase 3's **AWS backend half is now built** — `ai-orchestrator` dispatches
`mode: "home"` requests over Telegram, `telegram-webhook` finishes them,
`home-status` and `ai-request-timeout` round it out — but not yet deployed
or tested, and it can't complete a Home-mode request end to end until the
Home Bridge Bot (the process that runs at your house) exists, which is
next. See [`aws-backend/README.md`](aws-backend/README.md#telegram-bridge-phase-3)
for setup and status.

See [`docs/architecture.md`](docs/architecture.md) for the full design and
roadmap.

## Layout

```
todo-ai/
├── docs/                  Documentation — start here
│   ├── architecture.md    The living design doc (system, data model, roadmap)
│   ├── decisions/         One file per real decision (ADRs)
│   └── api/                REST API contract, once it exists (Phase 0)
├── android-app/           Kotlin / Jetpack Compose client            (Phase 1+)
├── web-app/               React / TypeScript web client (same backend,
│                           same account, no voice input, no offline
│                           cache — see web-app/README.md)
├── aws-backend/           CDK infra + Lambda functions               (Phase 0+)
│   ├── infra/              CDK stacks (API Gateway, DynamoDB, Cognito, web hosting, …)
│   ├── lambdas/             One folder per function
│   │   ├── todo-api/            Todo CRUD
│   │   ├── ai-orchestrator/     Plan + chat requests, Bedrock or Telegram relay
│   │   ├── telegram-webhook/    Cloud Relay Bot — Telegram → AWS
│   │   ├── home-status/         Home Ollama presence for the app
│   │   ├── ai-request-timeout/  Gives up on a stuck Home-mode request (~2 min)
│   │   └── reminder-scan/       EventBridge-triggered due-date scan
│   └── shared/              Types/schemas shared across lambdas
├── home-bridge-bot/       Standalone service that runs at your house  (Phase 3)
│                           — polls Telegram, calls local Ollama, never
│                             accepts an inbound connection
└── scripts/                Local dev / deploy helper scripts
```

## Where things run

| Piece | Runs | Phase |
|---|---|---|
| `android-app/` | Your phone | 1 |
| `web-app/` | Any browser, via CloudFront (`TodoAi-WebHosting` stack) | — |
| `aws-backend/` | AWS (serverless) | 0 (API/data), 2 (Bedrock), 3 (Telegram webhook) |
| `home-bridge-bot/` | Your home machine, next to Ollama | 3 |

## Roadmap

0. **AWS foundation** — CDK skeleton, Cognito, DynamoDB, Todo CRUD API, reminder scan. *Deployed and verified.*
1. **Android app skeleton** — auth, todo list/detail, recurrence & reminders, offline queue. *Built and running.*
2. **Cloud AI** — Bedrock-backed plan generation and dialog. *Backend and Android Planner/Dialog screens both deployed/built and confirmed working end to end.*
3. **Telegram bridge** — Cloud Relay Bot, Home Bridge Bot, Ollama integration, presence heartbeat. *AWS backend half built, not yet deployed/tested; Home Bridge Bot not yet built.*
4. **Polish** — widgets, offline conflict resolution, bigger home model.

Full detail, diagrams, and the open question on this round: [`docs/architecture.md`](docs/architecture.md).

## Release notes

The current version number is shown in-app: Android's Settings screen
("About" section, sourced from `BuildConfig.VERSION_NAME`) and the web
app's Settings page (same section, sourced from `package.json`'s
`version` at build time — see `web-app/vite.config.ts`).

### 1.0 — 2026-12-29

First tagged release. Everything below works today, across the backend
and both clients unless noted otherwise.

**Todos** — create, edit, complete, and delete, with priority, due date,
notes, project, and tags. Recurring todos (daily/weekly/monthly/yearly)
automatically create their next occurrence on completion. Due-date
reminders arrive as push notifications (Android). The Today screen shows
overdue and due-today todos with drag-to-reorder and priority shown
inline; the Todos screen groups everything by day for the coming week,
then by month, with a separate section for anything with no due date.
Priority and due date can both be edited inline from either list.

**Goals** — longer-running intentions with notes and an optional target
date, a manual progress bar, and a free-text tag (e.g. "2027 Resolution")
with tag-based filtering.

**Routines** — recurring commitments tracked by a count per day/week/month
rather than a single due date, with a progress bar, a one-tap "create
today's task" action (with toast confirmation), filtering by cadence, and
a settable time of day for daily routines.

**AI planning** — Bedrock-backed (Claude on Amazon Bedrock) plan
generation for a day, week, month, or year, with an optional focus, plus a
grounded chat against a specific todo, a generated plan, or your todos in
general, with conversation history. Cloud mode only for now — Home mode
(your own Ollama, reachable over Telegram) has its AWS backend half built
but isn't wired up end to end yet (see the Roadmap above).

**Daily Review, Journal & Insights** (Android) — an evening chat that
reviews what got done against the day's plan, plus trend views for
routine adherence, goal timelines, and review consistency.

**Accounts** — Cognito-backed sign-in, shared between both apps, with
self-service password reset.

**Android app** — voice-first entry (say what you want to do when you
open the app), an offline-first local cache with a sync outbox so it
keeps working without a connection, push notifications, and a
completed-todos PDF report.

**Web app** — the same backend, same account, from any browser —
everything above except voice input, the offline cache, and Daily
Review/Insights; the completed-todos report is a live filterable list
with browser print-to-PDF instead of a generated file.

**Claude connector (MCP)** — a remote MCP server so Claude, or any other
MCP-compatible chat app, can list, add, update, and complete todos
directly, authenticated by a personal access token rather than signing in
through either app.
