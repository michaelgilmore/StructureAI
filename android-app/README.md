# android-app

Kotlin / Jetpack Compose client — Phase 1. See
[`../docs/architecture.md` §08](../docs/architecture.md#08--android-app)
for the original intent; a couple of things below are deliberate
deviations from that doc (mainly: manual DI instead of Hilt), noted where
they come up.

**Status: Phase 1 and Phase 2 (AI planning & dialog) are both built and
confirmed working end to end** against the real deployed API and Bedrock,
including the Settings screen and push notifications (a real device test —
create a reminder, get the actual notification) — see "About verification"
below for the real bugs that surfaced (and were fixed) getting there.

## What's here

Auth (Cognito SRP), a todo list and create/edit screen with priority, due
date, recurrence, and reminder — all wired to the real deployed API — plus
an offline-first local cache with a background sync queue, and push
notifications for due-date reminders (client and server both — see below).

**Phase 2 (AI planning & dialog) frontend — confirmed working** — see "AI
planning & dialog (Phase 2)" below, including two real bugs that surfaced
(and were fixed) getting it there.

**Settings screen — confirmed built and working**, including AI-mode
persistence groundwork for Phase 3. See "Settings" below.

**Show/hide completed todos + PDF completion report — built, not yet
verified against a real build.** See "Show/hide completed + PDF report"
below.

**Plan Of the Day ("Today" tab) — built, not yet verified against a real
build.** A new bottom-nav tab listing every open todo due today or
overdue. See "Plan Of the Day (Today tab)" below.

```
android-app/
├── settings.gradle.kts, build.gradle.kts, gradle.properties
├── gradle/wrapper/gradle-wrapper.properties   pins Gradle 8.9 — see "Building" below
└── app/
    ├── build.gradle.kts        dependencies, BuildConfig fields (API URL, Cognito ids)
    ├── google-services.json    YOU must add this — see "Firebase setup"
    └── src/main/kotlin/cc/gilmore/todoai/
        ├── AppContainer.kt      manual DI — the whole object graph, one file, see below
        ├── TodoAiApplication.kt, MainActivity.kt
        ├── model/                Priority, TodoStatus, PlanScope, ChatSubjectType — mirror aws-backend/shared/types.ts
        ├── data/
        │   ├── local/             Room (v2 — see completedAt below): TodoEntity (cache + outbox in one table), TodoDao, AppDatabase (MIGRATION_1_2)
        │   └── remote/            Retrofit: TodoApiService, AiApiService, AuthInterceptor, NetworkModule, dto/
        ├── auth/                 CognitoAuthManager (SRP), CredentialStore ("remember me" — see below), wrapped by repository/AuthRepository.kt
        ├── repository/            TodoRepository (source of truth), AiRepository (Phase 2), AuthRepository, Mappers
        ├── sync/                  SyncScheduler + SyncWorker (WorkManager)
        ├── connectivity/          ConnectivityObserver
        ├── push/                  TodoFcmService, NotificationHelper
        ├── util/                  DateUtils, PdfReportGenerator (completed-todos PDF — see below)
        └── ui/                    theme/, navigation/, login/, todolist/, tododetail/, planner/, dialog/, settings/, report/, pod/ (Plan Of the Day — see below), components/ (incl. shared TodoRow)
```

## Why manual DI instead of Hilt

`docs/architecture.md` originally named Hilt. I used a hand-written
`AppContainer` instead — see its doc comment for the reasoning, but
briefly: Hilt's annotation processor is one more thing that can fail in a
way I can't diagnose without a real build (see "About verification"), and
this app is small enough that one file readable top-to-bottom is a
reasonable trade for that risk. Room still needs KSP (harder to avoid),
but Hilt's own codegen is the piece skipped. If you'd rather have Hilt,
that's a real option later — `AppContainer` is small and isolated enough
that swapping it out wouldn't touch much else.

## Login: password visibility toggle and "remember me"

The login screen (`ui/login/LoginScreen.kt`) has an eye icon that toggles
the password field between masked and plaintext while typing — that part's
purely cosmetic, no data implications.

"Remember me" is the one with a real tradeoff: checking it stores your
username and password on-device via `auth/CredentialStore.kt`, using
`EncryptedSharedPreferences` (AES256-SIV/AES256-GCM, key held in the
Android Keystore, never in app code or backed up — see
`res/xml/backup_rules.xml` and `data_extraction_rules.xml` for the explicit
exclusion this needed). That's meaningfully better than plaintext storage,
but it is still storing a real password at rest, not a token: anything
that can run as this app on an unlocked device can read it back, the same
as anything else this app does when signed in. `CredentialStore`'s own doc
comment goes into this in more depth, including why "remember me" isn't
actually load-bearing for staying signed in day to day — the Cognito SDK's
own refresh-token persistence already does that for free, with no password
stored anywhere. This feature is purely the convenience of not having to
retype the password on a *new* sign-in (e.g. after an explicit sign-out or
a fresh install).

## Forgot password

"Forgot password?" on the login screen leads to `ui/login/ForgotPasswordScreen.kt`
+ `ForgotPasswordViewModel.kt` — a two-step flow (request a code, then
submit the code with a new password) backed by
`CognitoAuthManager.beginForgotPassword`/`ForgotPasswordFlow.confirm` in
`auth/CognitoAuthManager.kt`, which wrap the SDK's own
`CognitoUser.forgotPasswordInBackground`/`ForgotPasswordContinuation`
callback flow.

No backend/CDK change was needed for this: `auth-stack.ts`'s `UserPool`
already has `accountRecovery: cognito.AccountRecovery.EMAIL_ONLY` and
`autoVerify: { email: true }` set, so Cognito already emails a reset code
on request — this feature is a client-only addition on top of that.

`web-app/` has the same feature — see its own README's "Account" section.

## Offline sync model

Each todo is one row in Room (`TodoEntity`) with a `syncState` column
(`SYNCED`, `PENDING_CREATE`, `PENDING_UPDATE`, `PENDING_DELETE`) instead of
a separate generic operation-log table. That's a deliberate simplification
over a more "correct" append-only outbox:

- A todo can only be in one pending state at a time, which is true in
  practice for a single-device v1 — you can't out-of-order a create and a
  delete of the *same* todo when there's only one queue slot for it.
- Edit a todo that's still `PENDING_CREATE` (created while offline, never
  synced) → it stays `PENDING_CREATE` with the new field values. No PATCH
  is ever needed; the eventual POST just carries the latest data.
- Delete a todo that's still `PENDING_CREATE` → the local row is deleted
  immediately, no network call ever happens for it.
- Otherwise, delete marks `PENDING_DELETE` (hidden from the UI, not yet
  removed from Room) until the server confirms.

`TodoRepository.syncNow()` — called by `SyncWorker` on a 30-minute
WorkManager schedule (network-constrained, so WorkManager itself defers
and retries as connectivity changes) and right after every local mutation
via `SyncScheduler.syncSoon()` — processes deletes, then creates, then
updates, then does a full `GET /todos` pull to reconcile (server wins for
any row that isn't itself still pending). `TodoListViewModel` also listens
to `ConnectivityObserver` directly so a sync fires the moment the app
notices it's back online, rather than waiting on WorkManager's own
scheduling latency.

What this does *not* handle: conflicting edits to the *same* todo from two
different devices/sessions both offline at once. Fine for "you, one phone"
today; worth revisiting before this app has more than one real user.

## AI planning & dialog (Phase 2)

Two new screens, reachable via a bottom navigation bar added alongside
them (Todos / Plan — Todo detail and the Dialog screen are pushed on top
of whichever tab is active rather than being tabs themselves):

- **Planner** (`ui/planner/`) — a minimal launcher: a short explanation and
  a single "Start planning" button that opens Dialog grounded in
  `ChatSubjectType.PLANNING`. Generating a plan is no longer a one-shot
  scope/date/focus form — it's a conversation (see "Planning is now
  conversational" below). The old form and its `PlannerViewModel` still
  exist but are unreferenced by this screen now.
- **Dialog** (`ui/dialog/`) — a chat screen grounded in one of four
  subjects (`ChatSubjectType`): a single todo (opened via "Ask AI about
  this" on `TodoDetailScreen`), a generated plan (grounded conversation
  reachable by a stored Plan record's `"{scope}#{periodStart}"` id — the
  old one-shot path, still supported but no longer reachable from the
  Planner tab), a fresh planning session (`PLANNING`, opened via Planner's
  "Start planning"), or general/no specific subject (opened via a chat
  icon on the todo list's top bar). Multi-turn: the server's
  `conversationId` from the first reply is threaded through subsequent
  sends so the model sees prior turns; losing it (process death, or
  leaving and reopening the screen) just starts a fresh conversation
  rather than crashing.

**Planning is now conversational, and plays a more active role.** Opening
Planner and tapping "Start planning" drops straight into Dialog
(`ChatSubjectType.PLANNING`), which opens with a seeded "How many days
would you like me to plan for?" (`DialogViewModel`'s `init` block — purely
a local UI nicety, never sent to the server or counted in `conversationId`
history; the model is separately instructed to ask the same thing for real
on the first real turn — see `docs/api/README.md`'s "Planning mode"). Once
that's answered, the model reviews every open todo (not just ones already
due soon) and, rather than just repeating whatever due dates are already
set, may propose changing one via `suggestedDueDateChanges` — e.g. two
related todos, or one it infers depends on another, whose current due
dates don't line up.

Each suggestion is a **proposal the person reviews individually, never
auto-applied** — same shape as "Dialog can create todos" below, but instead
of a tappable chip it's a small card under the assistant's bubble (title,
"Move to `<date>` (was `<date>`)", the model's one-line rationale, an
Accept button, and a "View todo" button). `DialogViewModel.send()` resolves
each suggestion's todo from the local Room cache (`TodoRepository.getTodo`)
to fill in the title/current-date, silently dropping any suggestion whose
todo isn't found locally rather than showing a broken card.
`acceptDueDateSuggestion(messageId, suggestion)` fetches the existing
`TodoEntity` and calls `TodoRepository.updateTodo` with every field
unchanged except the new due date — `updateTodo` is a full replace, not a
partial patch (see its own doc comment), the same fetch-then-full-resubmit
shape `TodoRepository.completeTodo()` already uses — then flips that one
suggestion's card to a disabled "Moved" state. Nothing else about the todo,
and no other suggestion, is touched.

Both are wired through a new `AiApiService`/`AiRepository` pair
(`data/remote/AiApiService.kt`, `repository/AiRepository.kt`) rather than
extending `TodoApiService`/`TodoRepository` — deliberately, for two
reasons documented on `AiRepository` itself: there's no Room cache behind
either screen (a plan or a chat reply is a live Bedrock call each time,
not offline-first data — see `docs/architecture.md` §07), and a failed
request is surfaced to the screen as an inline error instead of being
swallowed the way `TodoRepository.refresh()` swallows a network failure —
"the AI didn't answer" is something worth showing, not retrying silently.
`mode` is hardcoded to `"cloud"` throughout; there's no Home-mode toggle
in the app yet (Phase 3, once Home mode actually exists — see
`docs/architecture.md` §11).

**Dialog can create todos.** If you clearly ask it to add/create/remember a
task, the assistant creates it for real (server-side, `source: "ai"` — see
`docs/api/README.md`'s "Chat can create todos") as part of the same reply,
rather than needing a separate confirm step. `DialogViewModel.send()`
upserts any `createdTodos` from the response straight into the Room cache
(`TodoRepository.upsertFromServer`) so they're already synced by the time
the reply renders, and `DialogScreen` shows one tappable chip per created
todo under the assistant's bubble — tapping one opens `TodoDetailScreen`
the same way tapping a row anywhere else in the app does. Cloud mode only:
a Home-mode reply still creates the todo(s), but the app finds out via its
next background sync rather than a chip in the chat, since
`telegram-webhook` has no synchronous response channel back to the app —
see that lambda's doc comment.

One nav-graph detail worth flagging: Dialog's route carries a
`subjectId` (a todo id, or a plan's `"{scope}#{periodStart}"` composite
key) and a `subjectLabel` (a todo's title, or a plan's date range — both
arbitrary user/model text). Navigation Compose route strings are just
`&`/`=`-delimited query strings under the hood, so both are
percent-encoded before being placed in the route and decoded on the way
out (`NavGraph.kt`'s `navEncode`/`navDecode`) — a todo titled e.g.
`"Q&A prep"` would otherwise corrupt the route or crash argument parsing
unescaped.

**Confirmed working end to end** against the real deployed API and
Bedrock. Two real bugs surfaced getting there, both fixed:

- Every Planner/Dialog request failed with the app showing "validation
  required." Root cause: `PlanRequestBody`/`ChatRequestBody`'s `kind`
  field (`AiDto.kt`) has a Kotlin default (`= "plan"` / `= "chat"`), and
  kotlinx.serialization's own default is `encodeDefaults = false` — any
  field whose value equals its declared default is silently **omitted**
  from the outgoing JSON, not sent as the default value. Since `kind` was
  always constructed at its default, it was never actually sent, and the
  server's `z.discriminatedUnion('kind', ...)` (`shared/ai-schema.ts`,
  no default for the discriminator) failed validation before it could
  even tell which request kind it was looking at. Fixed by setting
  `encodeDefaults = true` on `NetworkModule.json` — safe against every
  other DTO in the app, since `explicitNulls = false` independently keeps
  omitting genuinely-null fields (confirmed against kotlinx.serialization's
  docs) regardless of `encodeDefaults`.
- After that fix, every request instead failed with
  `AccessDeniedException: Model access is denied due to IAM user or
  service role is not authorized to perform the required AWS Marketplace
  actions`. This one's server-side — see `aws-backend/README.md`'s "AI
  planning & dialog (Phase 2)" for the fix (an additional IAM grant on the
  orchestrator Lambda's role, separate from `bedrock:InvokeModel`/
  `Converse`).

## What doesn't work end-to-end yet

- **Push notifications — confirmed working end to end**, including a real
  device test (created a reminder in the app UI, the reminder-scan Lambda
  picked it up, and the push notification actually arrived on the phone).
  `POST /device/token` (`TodoApiService.registerDeviceToken`) is
  implemented in `aws-backend` — see `aws-backend/lambdas/device-token/`
  and `aws-backend/README.md`'s "Push notifications" section — and needs
  the one manual Firebase service-account secret in Secrets Manager
  (documented there; it's a private key, so it deliberately isn't
  something CDK creates for you) before that stack deploys. Once deployed,
  registration → `reminder-scan`'s SNS publish → FCM is a confirmed
  real end-to-end path. See `aws-backend/TESTING.md` §6 for how to test
  it yourself.
- **Update:** found and fixed a real registration-timing gap while
  reviewing this end to end. `registerDeviceTokenIfNeeded` previously had
  exactly one caller: `TodoFcmService.onNewToken`. That callback normally
  fires once, at first app install, when FCM generates its token — and
  Firebase Messaging auto-initializes independently of Cognito auth, so
  that call typically lands *before* sign-in completes. `POST /device/token`
  requires a signed-in Cognito JWT (`infra/lib/api-stack.ts`'s authorizer
  on that route), so the one real registration attempt would 401 — and
  since the token doesn't change again afterward, `onNewToken` would never
  fire a second time to retry it. A real install could go through
  onboarding and sign-in and simply never end up registered, silently
  (the failure is logged, not surfaced). Fixed by adding
  `TodoRepository.refreshDeviceTokenRegistration()` — fetches the current
  token via `FirebaseMessaging.getInstance().token` (bridged to a suspend
  call with `suspendCancellableCoroutine` rather than pulling in
  `kotlinx-coroutines-play-services` for one call site — verified against
  Firebase's `Task<TResult>` callback contract first) and registers it —
  called once per sign-in from a `LaunchedEffect(isSignedIn)` in
  `NavGraph.kt`, covering both a fresh login and a restored session. Cheap
  to repeat: the server already treats "same token, same user" as a no-op
  touch. `TodoFcmService.onNewToken` is still useful (a real token
  rotation, rare as that is) and unchanged.
- **Update: confirmed on a real device.** Deployed with the Firebase
  secret in place, signed in on the phone, created a todo with a
  near-past reminder from the app UI, and got the actual system
  notification. The registration-timing fix above was real and
  necessary — this section's earlier "unverified against a real build"
  caveat is resolved for push notifications specifically.

## Settings

`ui/settings/` — reachable via the gear icon on the todo list's top bar
(alongside the existing sign-out icon, which stays there too — Settings
also has its own "Sign out" button, but the top-bar one is the faster path
for the one action most people use daily).

- **Account** — the signed-in Cognito username (`AuthRepository.currentUsername`,
  a thin pass-through to `CognitoAuthManager.currentUsername`, which the
  AWS Mobile SDK already tracks — no new plumbing needed there) and a
  "Sign out" button.
- **AI mode** — Cloud shown active, Home shown but disabled. Not a live
  toggle: there's only one mode that actually works until Phase 3 exists
  to answer for Home mode, so both chips are non-interactive rather than
  wired to a setting nothing would do anything with yet.
- **Home (Phase 3)** — "Home Ollama status" and "Telegram link" rows,
  both static "Not available yet." Placeholders, not live status — they
  start meaning something once `home-bridge-bot` and the Telegram webhook
  exist.
- **About** — app version, from `BuildConfig.VERSION_NAME`.

**AI mode persistence (groundwork for Phase 3):** `data/local/AiModeStore.kt`
(Preferences DataStore) and `model/AiMode.kt` now exist, and `AiRepository`
reads the persisted mode on every plan/chat request instead of hardcoding
`"cloud"` in the DTO. This is deliberately *not* a live feature yet —
`SettingsScreen`'s Home chip stays `enabled = false` and nothing reachable
from the UI can write `AiMode.HOME`, so real behavior is unchanged: every
request still ends up built with `AiMode.CLOUD`, exactly as before this
existed. `SettingsViewModel.setMode` has no caller today. It's built now,
ahead of need, so that enabling the toggle once Phase 3 lands is a
`SettingsScreen`-only change (flip `enabled`, point each chip's `onClick`
at `setMode`) instead of new storage/repository plumbing built under time
pressure later.

## Show/hide completed + PDF report

Two related additions to the todo list, both reachable from new icons on
`TodoListScreen`'s top bar (alongside the existing Chat/Refresh/Sign
out/Settings ones):

- **Show/hide completed** — an eye icon toggles `TodoListViewModel`'s
  in-memory `showCompleted` flag, which filters the list (`status == DONE`
  hidden by default). Deliberately not persisted across app restarts (no
  DataStore, unlike `AiModeStore`) — this is a lightweight view filter, not
  a preference worth the extra moving part.
- **Completed todos report** (`ui/report/ReportScreen.kt` +
  `ReportViewModel.kt`) — pick a "From"/"To" date range (reusing
  `ui/components/Pickers.kt`'s `DueDatePicker`, same as everywhere else
  that needs one) and generate a PDF listing every todo completed in that
  range, then share/view it via the system share sheet.

Both depend on a new `completedAt` field, added end-to-end:

- **Backend** (`aws-backend/shared/types.ts`, `lambdas/todo-api/index.ts`):
  server-derived only, never client-settable. `updateTodo` stamps it to
  the same timestamp as `updatedAt` exactly when a PATCH transitions
  `status` to `'done'`, clears it exactly when a PATCH transitions away
  from `'done'` (reopening), and leaves it alone (carried forward) for any
  other edit — reusing the transition-detection (`completingNow`) that
  already existed there for recurrence materialization. Deliberately not
  the same as `updatedAt`, which moves on every edit regardless of
  completion — a date-range report needs the date something was actually
  completed.
- **Android**: `TodoEntity`/`TodoDto` both gained a `completedAt: String?`
  field (see their doc comments). `AppDatabase` bumped `version = 1 → 2`
  with an additive `MIGRATION_1_2` (`ALTER TABLE todos ADD COLUMN
  completedAt TEXT`) — deliberately **not**
  `fallbackToDestructiveMigration()`, since this table doubles as the
  offline outbox (see "Offline sync model" above); a destructive migration
  could silently drop real unsynced edits still waiting on `SyncWorker`.
  `TodoRepository.updateTodo` also stamps/clears `completedAt`
  optimistically on the same status transition, client-side, so a todo
  completed while offline shows its "Completed <date>" row and appears in
  the report immediately — not only after the next sync pulls the
  server's own value back down.

The report itself is generated client-side, not via a new backend
endpoint: `TodoRepository`'s Room cache already holds a full local copy of
every non-deleted todo (single-user app, already synced), so
`ReportViewModel` just does a one-shot query (`TodoDao.getAllOnce()` →
`TodoRepository.getAllTodosOnce()`) and filters by `completedAt` in
memory, rather than adding server-side date-range query support for a
single-device app that doesn't need it.

`util/PdfReportGenerator.kt` renders the PDF with Android's built-in
`android.graphics.pdf.PdfDocument` — manual `Canvas`/`Paint` drawing and
manual pagination, no third-party PDF library, matching this project's
minimal-dependency stance elsewhere (see "Why manual DI instead of Hilt"
above). The file is written to `context.cacheDir/reports/` and exposed to
the share sheet via a new `FileProvider` (`AndroidManifest.xml`'s new
`<provider>` entry + `res/xml/file_paths.xml`) — no legacy storage
permission needed, scoped-storage-compliant.

## Plan Of the Day (Today tab)

A third bottom-nav tab, `ui/pod/PodScreen.kt` + `PodViewModel.kt`, placed
first (before Todos/Plan). Lists every **open** todo whose `dueDate` is
today or earlier, split into an "Overdue" section and a "Due today"
section — a todo with no due date never appears here, same as it doesn't
on any other date-based view in this app. This is a plain mechanical
filter, no AI/Bedrock call involved — not to be confused with `PlannerScreen`
(Phase 2's AI-generated day/week/month/year agenda), which is a different
screen reached from the existing "Plan" tab.

No new data layer needed: `PodViewModel` filters the same live stream
`TodoListViewModel` already reads (`TodoRepository.observeTodos()`), so a
completion or edit made anywhere in the app updates this screen
immediately, same as everywhere else. Each row is the same
`ui/components/TodoRow.kt` used by the main todo list — pulled out of
`TodoListScreen.kt` into its own file as part of this change specifically
so both screens render an identical row instead of two copies drifting
apart — with the same checkbox-to-complete/tap-to-open/delete behavior.

One known rough edge, documented in `PodViewModel`'s doc comment: "today"
is computed fresh each time the underlying todo list changes, not on a
timer, so this screen won't re-sort itself out of "Overdue" into some
past-midnight state purely from the clock ticking over with nothing else
happening — a manual refresh (the same refresh icon `TodoListScreen` has)
or any edit re-triggers it. Not expected to matter in practice for a
single-user app you open more than once a day, but worth knowing about.

The app's start destination was originally left unchanged (`TODO_LIST`) when
this tab was first added, specifically to avoid touching the notification-tap
routing logic that lived on `TODO_LIST`'s `composable` block in
`NavGraph.kt` — **since superseded**: the start destination is now `POD`
("Today"), and that routing logic moved with it. See "Splash screen +
default tab" below for the full story.

## Splash screen + default tab

`ui/splash/SplashScreen.kt`: a full-screen brand moment shown on every cold
start, before Login or any app screen — "Structure" plus the tagline "Add
Structure to your life" over a 5-second progress bar, on the same brand
green as the launcher icon (`@color/launcher_background`, `#1B5E20`). The
three-block "building" motif from `res/drawable/ic_launcher_foreground.xml`
reappears here too, scaled up: each block rises into place and the
checkmark lands on the tallest one as the bar fills, all driven off the
same `Animatable<Float>` as the progress bar itself — not two independently
timed animations that could drift apart.

`NavGraph.kt`'s `TodoAiNavGraph` gates everything else behind a `showSplash`
boolean (`SplashScreen(onFinished = { showSplash = false })`, then an early
`return`) rather than making the splash a nav-graph route — it's shown
exactly once per process lifetime and is never something you'd navigate
back to, so it didn't need to be part of the back stack at all. The
session-check and device-token-registration `LaunchedEffect`s are
deliberately declared *before* that gate, not after, so they start running
immediately in parallel with the 5-second animation instead of waiting for
it — by the time the splash finishes, `isSignedIn` has almost always
already resolved.

**The default screen changed as part of this**: `NavHost`'s
`startDestination` is now `Routes.POD` ("Today") instead of `Routes.TODO_LIST`.
The one piece of logic that assumed `TODO_LIST` was always first — the
`LaunchedEffect` that turns a reminder notification tap into an immediate
navigation to that todo's detail screen — had to move with it: it's no
longer nested inside `composable(Routes.TODO_LIST) { ... }` (which now only
composes if you actually switch to the Todos tab) but hoisted up to
`TodoAiNavGraph`'s top level, alongside `backStackEntry`/`currentRoute`, so
it fires regardless of which tab the user lands on first.

Two Kotlin-source risks worth naming, checked more carefully than
typical-usage guessing for that reason: `Animatable(0f)`'s no-type-converter
constructor is the dedicated `Float` overload Compose ships specifically for
cases like this (confirmed against `androidx.compose.animation.core`'s
actual API, not assumed from the generic `Animatable<T, V>` constructor
shape), and `LinearProgressIndicator(progress = <Float>, ...)` deliberately
uses the older Float-parameter overload rather than the newer
`progress: () -> Float` lambda one some recent Material3 versions prefer —
both exist side by side (the Float one is deprecated-but-present, not
removed), and the older one is the safer bet across `compose-bom`
`2024.10.01`'s exact Material3 point version without a real Gradle sync to
confirm which lambda overloads landed. If this does throw an
overload-resolution error, that line is the first place to look.

## Add-todo FAB on Today, and the keyboard-covers-fields fix

Two small, related changes to the add/edit todo flow:

**Today screen gets its own add button.** `PodScreen.kt` now has a
`floatingActionButton` (same `Icons.Filled.Add` FAB `TodoListScreen.kt`
already had), wired in `NavGraph.kt` to navigate to `Routes.TODO_DETAIL`
with a new `defaultDueDate` query arg set to today's date
(`DateUtils.formatDueDate(LocalDate.now())`). The Todos tab's existing FAB
is untouched — it still navigates to `Routes.TODO_DETAIL` with no args, so
a todo created from there still starts with an empty due date, same as
before.

The new arg threads through as `TodoDetailScreen(..., defaultDueDate:
LocalDate? = null)` → `TodoDetailViewModel(repository, todoId,
defaultDueDate)`, which only applies it when seeding the *initial*
`TodoDetailUiState` for a brand-new todo (`todoId == null`); editing an
existing todo builds its `TodoDetailUiState` entirely from the loaded todo
in `init`, so `defaultDueDate` is never in a position to overwrite a real
todo's due date. `Routes.TODO_DETAIL`'s route string now declares two
independent optional query args (`todoId`, `defaultDueDate`), the same
either-or-both-or-neither pattern the `DIALOG` route already used — every
existing caller that only passes `todoId` (the Todos tab's `onOpenTodo`,
the notification-tap deep link, `DialogScreen`'s `onOpenTodo`) is
unaffected, since the new arg just resolves to its `null` default.

**Keyboard no longer hides the lower fields.** `TodoDetailScreen.kt`'s form
`Column` already had `.verticalScroll(rememberScrollState())`, but nothing
told it to make room for the on-screen keyboard, so Due date/Reminder/
Recurrence stayed pinned behind it with no way to scroll them into view.
Fixed two ways together:

- `Modifier.imePadding()` added as the last (innermost) modifier on that
  `Column`, after `.verticalScroll(...)` — that ordering matters: applying
  it *inside* the scroll makes the scrollable *content* taller by the
  keyboard's height rather than just padding the viewport around it, which
  is what actually gives the scroll something to scroll so the last field
  can reach above the keyboard.
- `android:windowSoftInputMode="adjustResize"` added to `MainActivity` in
  `AndroidManifest.xml`. This app targets SDK 35 (Android 15), which
  enforces edge-to-edge and stops the window from resizing itself on
  keyboard show regardless of this flag — `imePadding()` is what actually
  does the work there — but `adjustResize` is still the documented pairing
  for `imePadding()` and is what makes this behave the same way on
  pre-Android-15 devices, where the window resize model still applies.

## Firebase setup (required before this builds at all)

The `com.google.gms.google-services` Gradle plugin fails the build
outright if `app/google-services.json` is missing — this isn't optional
polish, it blocks `gradle sync` entirely:

1. Create a Firebase project (or reuse one) at https://console.firebase.google.com.
2. Add an Android app to it with package name **`cc.gilmore.todoai`** —
   must match `applicationId` in `app/build.gradle.kts` exactly.
3. Download the generated `google-services.json` and put it at
   `android-app/app/google-services.json`.

## Fill in the real backend values

`app/build.gradle.kts` exposes four `BuildConfig` fields (`API_BASE_URL`,
`COGNITO_USER_POOL_ID`, `COGNITO_CLIENT_ID`, `COGNITO_REGION`, read in both
the `debug` and `release` blocks — Gradle doesn't inherit `debug`'s into
`release`), sourced from `android-app/local.properties` rather than
hardcoded in the file. These aren't secrets — this app's Cognito app
client has no client secret (see `auth/CognitoAuthManager.kt`), so knowing
the Pool ID/Client ID/API URL alone gets you nothing without a real
password — but there's no reason to publish one specific deployment's
exact infra in a tracked file either, and `local.properties` is the
standard place Android tooling already keeps machine-local config
(`sdk.dir` lives there too), so these are one more line in a file that was
already gitignored.

**Setup:** copy `android-app/local.properties.example` to
`android-app/local.properties` (the `.example` file is safe to commit —
just placeholders; the real one is gitignored) and fill in:

- `api.baseUrl` — the `ApiUrl` output from `aws-backend`'s `TodoAi-Api`
  stack, e.g. `https://xxxxxxxxxx.execute-api.us-east-1.amazonaws.com/`
  (keep the trailing slash — Retrofit's relative paths depend on it).
- `cognito.userPoolId`, `cognito.clientId` — the `UserPoolId` /
  `UserPoolClientId` outputs from `TodoAi-Auth`.
- `cognito.region` — e.g. `us-east-1`.

Get the current values with the same commands `aws-backend/TESTING.md`
uses:
```powershell
aws cloudformation describe-stacks --stack-name TodoAi-Auth --query "Stacks[0].Outputs" --output table
aws cloudformation describe-stacks --stack-name TodoAi-Api --query "Stacks[0].Outputs" --output table
```

Leaving `local.properties` missing, or a key out of it, doesn't break the
build — `build.gradle.kts` falls back to the same obvious
`REPLACE_WITH_YOUR_...` placeholder strings this section used to have
hardcoded, so a fresh clone still compiles; it'll just be pointed at
nothing until you fill this in.

## Building

Prerequisite: Android Studio (Ladybug or newer) is the path of least
resistance — it bundles a compatible JDK. Open `android-app/` as a project
and let it sync; that sync is also your first real build check, since none
of this has been compiled anywhere yet.

`gradlew`, `gradlew.bat`, and `gradle/wrapper/gradle-wrapper.jar` are
included (generated with a real `gradle wrapper --gradle-version 8.9` run,
not hand-typed), so `.\gradlew.bat assembleRelease` also works standalone
from a terminal, no Android Studio required for the build itself (you'd
still want the IDE for editing/debugging).

**If a build ever complains about a Gradle 7.5 distribution** (a
"Could not locate the Gradle launcher JAR" error, or anything else
mentioning `gradle-7.5`) despite `gradle/wrapper/gradle-wrapper.properties`
correctly pinning 8.9: that means something regenerated the wrapper using
a different default instead of reading this project's properties file —
older Android Studio versions have been known to do this for a project
that's missing the wrapper jar. Now that the real `gradlew`/`gradlew.bat`/
`gradle-wrapper.jar` are checked in, this shouldn't happen again, but if it
does: delete the stale cached distribution
(`Remove-Item -Recurse -Force "$env:USERPROFILE\.gradle\wrapper\dists\gradle-7.5-all"`)
and re-sync — Android Studio should then use the wrapper files already in
the project instead of generating its own.

## Debugging a crash on launch

Logging is deliberately heavy along the whole app-launch path — every
dependency `AppContainer` builds, `TodoAiApplication.onCreate`,
`MainActivity.onCreate`, plus the sync engine (`TodoRepository`,
`SyncWorker`) and Cognito auth calls — because a failure early in that path
(e.g. `AppContainer`'s eager construction of `CognitoAuthManager`) takes
the whole process down before a single screen draws, with nothing visible
in the UI to go on.

Everything uses a `TodoAi.*` tag prefix so you can filter to just this
app's own logs and skip the rest of the system noise:

```powershell
adb logcat -v time "TodoAi.*:V" "*:S"
```

or use Android Studio's Logcat panel with a tag filter of `TodoAi.`.

`TodoAi.Application` also installs a default uncaught-exception handler
before anything else runs, so **any** crash — not just one during
`AppContainer` construction — gets one clear `"FATAL: uncaught exception on
thread '...'"` line with the real stack trace before the process dies, even
if it happens well after launch.

The most likely first-run cause: `app/build.gradle.kts`'s
`COGNITO_USER_POOL_ID`, `COGNITO_CLIENT_ID`, and `API_BASE_URL`
`buildConfigField`s still holding their `REPLACE_WITH_YOUR_*` placeholder
values (see "Fill in the real backend values" above) rather than your actual deployed
`aws-backend` outputs. `TodoAi.CognitoAuth` and `TodoAi.NetworkModule` both
log the exact values they're constructed with, so that's the first thing
to check in Logcat before looking at anything else.

## About verification

Same situation as `aws-backend`, one level worse: I don't have an Android
SDK in this session at all, and Maven Central / Google's Maven repo are
both network-blocked here exactly like `registry.npmjs.org` was — I
confirmed with a direct request, same 403. That means this was never
Gradle-synced, never compiled, never run — not even a dependency
resolution check. Everything here is hand-written and hand-reviewed
against how I understand these APIs to work, not verified against the
actual libraries.

The single riskiest piece: `auth/CognitoAuthManager.kt` wraps
`com.amazonaws:aws-android-sdk-cognitoidentityprovider` (the SRP auth
client) — the constructor and callback-interface shapes there are written
from typical/documented usage of that SDK, not confirmed against the
actual jar. If this fails to compile, that file is the first place to
look; the fix is likely a small signature adjustment, not a design
problem.

Before you spend real time on this: open it in Android Studio, let it
sync, and send me whatever the first error is — same loop as
`aws-backend`. I'd rather fix a real compiler error than have you debug my
guesses.

One exception to "not confirmed against the actual jar": `auth/CredentialStore.kt`'s
use of `MasterKey.Builder`/`EncryptedSharedPreferences.create` was checked
against AndroidX's actual source (both classes' constructors and static
factory signatures), not just typical-usage guessing, precisely because
`com.amazonaws:aws-android-sdk-cognitoidentityprovider` above already
burned two real bugs this way (a wrong import path and a wrongly-declared
non-null parameter that crashed at runtime) — worth the extra step for
anything touching stored credentials specifically.

**Update (Phase 2 frontend pass): now confirmed working end to end**,
against the real deployed API and Bedrock — everything under "AI planning
& dialog" above (`AiApiService`/`AiRepository`, `PlannerScreen`/
`DialogScreen` + their ViewModels, the `NavGraph.kt` bottom-nav rewrite,
the `TodoDetailScreen.kt`/`TodoListScreen.kt` edits) has moved from
"unverified" to "verified by an actual run," after two real bugs (see "AI
planning & dialog" above) were found and fixed. Two things worth naming
specifically from when this was still unverified, since they were
deliberately checked more carefully than typical-usage guessing and it's
worth recording why that paid off (or didn't):

- The icons used for the new bottom-nav items and buttons
  (`Icons.Filled.Checklist`, `CalendarMonth`, `Chat`, `Send`) were checked
  against `app/build.gradle.kts`'s dependencies — the app already pulls in
  `androidx.compose.material:material-icons-extended` (the full Material
  icon set, not just the small default subset bundled with
  `material3`), and these are common, long-standing icon names in that
  set — but the exact set of icon names available is still something only
  a real Gradle sync confirms.
- `AiRepository`'s JSON handling (`Json.decodeFromJsonElement`,
  `AiRequestResponseDto.result` as a raw `JsonElement` decoded per-`kind`)
  was checked against kotlinx.serialization's actual API docs, not just
  typical-usage memory — the exact same discipline
  `auth/CredentialStore.kt` got above, for the same reason: this is the
  one new piece of this pass doing something a little less standard than
  "define a data class and let Retrofit's converter handle it."

The plain Column-instead-of-LazyColumn choice in `PlannerScreen.kt`'s
agenda list is deliberate, not an oversight: nesting a `LazyColumn` inside
the screen's outer `verticalScroll` `Column` is a real, well-documented
Compose crash ("vertically scrollable component was measured with an
infinity maximum height constraint"), and plan items are capped
server-side (`MAX_PLAN_CANDIDATES` = 60 in `ai-orchestrator/index.ts`) —
small enough that a non-lazy list is the correct choice here, not just a
workaround.

**Update (Settings screen pass):** back to unverified for this newest
piece — `ui/settings/SettingsScreen.kt`/`SettingsViewModel.kt`, the
`AuthRepository.currentUsername` pass-through, and the `NavGraph.kt`/
`TodoListScreen.kt` wiring for it. Lower risk than most additions so far,
though: no new library surface (everything used —
`AuthRepository`/`CognitoAuthManager`, `FilterChip`, `BuildConfig.VERSION_NAME`
— already existed and compiles elsewhere in this app), and
`Icons.Filled.Settings` specifically (as opposed to some of the Phase 2
icon names, checked only against dependency presence — see above) is one
of the handful of icons bundled in compose-material's small default
subset, not just the extended set, so it's about as safe a bet as an icon
name gets without an actual Gradle sync.

**Update:** the "no new library surface" confidence above didn't cover
argument-level API shape, and that's exactly where the first real bug in
this pass showed up. `SettingsScreen.kt` had two calls of the form
`Modifier.padding(horizontal = 16.dp, top = 8.dp, bottom = 8.dp)` — mixing
named arguments from `Modifier.padding(horizontal: Dp, vertical: Dp)` and
`Modifier.padding(start: Dp, top: Dp, end: Dp, bottom: Dp)`, two distinct
overloads with no combined form. Gradle failed both with "None of the
following candidates is applicable," reported for the `Text` modifier in
the AI-mode section (line 86); the identical mistake in the private
`SectionHeader` composable hadn't been reached by the compiler yet but
would have failed the same way. Fixed by spelling out all four sides
(`start`/`top`/`end`/`bottom`) at both call sites. Re-grepped every
`.padding(...)` call across `android-app/` afterward — no other instance
of the mixed-overload pattern turned up.

**Update:** confirmed — **the Settings screen builds and runs correctly**
with that fix in. This section's "About verification" caveat for the
Settings-screen pass is resolved.

**Update (AI mode persistence):** new, unverified piece —
`data/local/AiModeStore.kt`, `model/AiMode.kt`, and the `AiRepository`/
`SettingsViewModel`/`SettingsScreen`/`AppContainer` wiring for them (see
"Settings" above). Same low-risk shape as the original Settings pass: no
new library beyond `androidx.datastore:datastore-preferences`, which was
already sitting in `app/build.gradle.kts` unused, presumably added ahead
of time for exactly this. The one real risk worth naming: `Flow.catch`'s
`emit(emptyPreferences())` inside `AiModeStore.mode` assumes `catch`'s
receiver can call `emit` directly (it can — `catch` is a `FlowCollector`
extension, unlike a plain `try/catch` around a `Flow` builder) — reviewed
against kotlinx.coroutines' own docs/samples for that operator, not just
assumed, but still unbuilt on my end like everything else in this list.

**Update (show/hide completed + PDF report pass):** new, unverified piece
— everything under "Show/hide completed + PDF report" above. The two
riskiest bits, checked more carefully than typical-usage guessing for that
reason:

- `AppDatabase`'s `MIGRATION_1_2` (`ALTER TABLE todos ADD COLUMN
  completedAt TEXT`) — Room's `Migration`/`SupportSQLiteDatabase` API
  shape was checked against Room 2.6.1's actual class signatures, since a
  wrong migration here is the one mistake in this pass that could
  genuinely corrupt or lose local data (the offline outbox) rather than
  just fail to compile. Still unconfirmed against a real Room schema
  export, though — there is no `app/schemas/` directory in this repo at
  all (`exportSchema = true` has never actually run), so I couldn't diff
  this migration against a captured v1 schema the way you normally would.
  **If you hit a Room crash on first launch after pulling this change,
  this migration is the first place to look**, and the safe fallback if
  something's wrong with it is to uninstall/reinstall (losing any
  still-unsynced local edits) rather than guess at a fix blind.
- `android.graphics.pdf.PdfDocument`'s API (`startPage`/`finishPage`/
  `PageInfo.Builder`/`writeTo`) was checked against Android's actual
  platform docs, not just remembered — it's used correctly as far as I can
  tell, but the manual pagination logic (the `y > PAGE_HEIGHT - MARGIN -
  ENTRY_GAP` check in `PdfReportGenerator.generate`) is exactly the kind
  of off-by-one-prone code a real device test would catch fastest — worth
  generating a report with enough completed todos to force a second page
  as your first real test of this feature.

One pre-existing issue noticed while reading `todo-api/index.ts` for this
pass, **not fixed, out of scope for this change**: `buildItem`'s `const
status: TodoStatus = input.status ?? 'open'` means a PATCH that omits
`status` entirely would silently reset a todo to `'open'`, because
`toInput(existing)` (used to seed the merged input for a partial update)
doesn't carry `status` forward. This is currently masked because
`TodoEntity.toUpdateRequest()` always sends `status` on every PATCH
(full-replace, not a partial diff — see its own doc comment), so no real
request today triggers it. Worth fixing before anything else ever PATCHes
this endpoint with a genuinely partial body.

**Update (Plan Of the Day pass):** new, unverified piece —
`ui/pod/PodScreen.kt`/`PodViewModel.kt`, the extraction of
`ui/components/TodoRow.kt` out of `TodoListScreen.kt`, and the `NavGraph.kt`
third-tab wiring. Low risk: no new library surface at all (everything used
— `LazyColumn`, `NavigationBarItem`, `TodoRepository.observeTodos()`,
`DateUtils.parseDueDate`, `Icons.Filled.Today`) already compiles elsewhere
in this app or is one of the well-established default-set icon names.
`Icons.Filled.Today` specifically wasn't previously used anywhere in this
app, unlike `Checklist`/`CalendarMonth` (already load-bearing on the
existing two tabs) — it's a long-standing, common Material icon name, but
still worth a glance at Android Studio's icon picker on first sync just to
be sure it resolves. The `TodoRow` extraction itself is a pure
copy-and-import-fix with no logic change, so the main risk there is a
stray unused-import warning, not a real bug — I re-checked
`TodoListScreen.kt`'s import list by hand after removing the private copy.

**Update (AI-can-create-todos pass):** new, unverified piece — the
`ChatSendResultDto.createdTodos` field (`AiDto.kt`), `TodoRepository.upsertFromServer`,
the `DialogViewModel`/`DialogScreen` changes (`CreatedTodoUi`, the chip row
under an assistant bubble), and the `NavGraph.kt`/`DialogScreen` wiring for
`todoRepository`/`onOpenTodo`. Backend half (`shared/todo-item.ts`,
`shared/ai-schema.ts`'s `aiCreateTodoSchema`, `shared/ai-finalize.ts`'s
`createRequestedTodos`, the `ai-orchestrator`/`telegram-webhook` call
sites) is covered by `aws-backend/README.md`'s own verification notes —
same no-npm-registry, never-actually-run caveat as the rest of that side.

On the Android side, the one new library surface is `AssistChip`/
`AssistChipDefaults` (`androidx.compose.material3`) — not previously used
anywhere in this app, unlike `FilterChip` (already load-bearing in Settings
and Planner). Checked against Compose Material3's actual API (a stable,
long-standing component — `onClick`/`label`/`leadingIcon` are its
documented constructor params, and `AssistChipDefaults.IconSize` is the
standard way to size a chip's leading icon) rather than guessed from
`FilterChip`'s shape, but still only confirmed by reading, not by an actual
Gradle sync. `Icons.Filled.Checklist` (reused for the chip's leading icon)
was already confirmed available in this app's icon set for the "Todos" bottom-nav
tab, so no new icon-name risk there. Everything else — `TodoRepository.upsertFromServer`
reusing the existing `TodoDto.toEntity`/`dao.upsert` pair, the DTO field
addition (`ChatSendResultDto.createdTodos`, defaulted so it degrades
cleanly against an older-deployed backend) — is a straightforward extension
of patterns already verified working in the original AI planning & dialog
pass.

**Update (rename to "Structure"):** display-name-only rename, scoped
deliberately — the Kotlin package (`cc.gilmore.todoai`), class/log-tag
names, and the AWS resource names all still say "Todo AI"/"todo-ai"; only
what a user actually sees changed. `res/values/strings.xml`'s `app_name`
is now the single source of truth ("Structure"); `LoginScreen.kt`,
`TodoListScreen.kt`, and `SettingsScreen.kt` previously each hardcoded
their own separate `"Todo AI"` literal for their title/heading text — all
three now read `stringResource(R.string.app_name)` instead, so this exact
multi-location drift (three copies of the name, one per screen) can't
happen again on the next rename. No new library surface — `stringResource`
is a standard, long-established Compose API already implicitly available
via the `androidx.compose.ui` dependency this app already has. Low risk,
but still unbuilt on my end like everything else in this list.

**Update (splash screen + default-tab change):** new piece — see
"Splash screen + default tab" above for the full design, including the two
API-shape risks I checked more carefully than typical-usage guessing
(`Animatable(0f)`'s Float overload, and using `LinearProgressIndicator`'s
older Float-parameter form rather than the newer lambda one). Beyond
those two, `androidx.compose.animation`'s `AnimatedVisibility`/`fadeIn`/
`slideInVertically` are long-standing, stable APIs already exercised
elsewhere in Jetpack Compose generally (if not yet in this specific
codebase) — lower risk than the two flagged above. The `NavGraph.kt`
refactor (hoisting the notification-deep-link `LaunchedEffect` out of
`composable(Routes.TODO_LIST)` to the top level, changing
`startDestination` to `Routes.POD`) is a structural change worth a
deliberate first-launch test on a real device: confirm the app opens on
"Today," and separately confirm tapping a reminder notification still
lands on that todo's detail screen (not just on "Today") — both paths
share the same `initialTodoIdFromNotification` value but now take
different code paths to get there than before this change.

**Update (Today FAB + keyboard-scroll fix):** new, unverified piece — see
"Add-todo FAB on Today, and the keyboard-covers-fields fix" above. No new
library surface (`FloatingActionButton`/`Icons.Filled.Add` were already
load-bearing on `TodoListScreen.kt`'s identical FAB; `imePadding()` is a
standard, long-standing `androidx.compose.foundation.layout` modifier).
The one thing genuinely worth a real-device check rather than just a
Gradle sync: whether `imePadding()` alone is sufficient on this app's exact
compose-bom/`androidx.activity` versions, or whether `MainActivity` also
needs an explicit `enableEdgeToEdge()`/`WindowCompat.setDecorFitsSystemWindows(window,
false)` call for IME insets to be dispatched into Compose correctly on
some OS versions — this app currently does neither, and I couldn't find
a way to confirm which configurations need it without a real build. If the
lower fields are still hidden behind the keyboard after pulling this
change, that's the first thing to try next.

**Update (backend config moved to local.properties):** new, unverified
piece — see "Fill in the real backend values" above for the full picture.
`app/build.gradle.kts`'s top-level `localProperties`/`localProperty(...)`
reads use only `java.util.Properties` and `java.io.FileInputStream`, both
plain JDK, not Android/AGP API surface — about as low-risk as a build
script change gets, and `rootProject.file("local.properties")` (resolving
to `android-app/local.properties`, the Gradle root for this module, not
the outer git repo root) is a long-standing, stable Gradle API. The one
thing this genuinely changes your workflow: **if you already hand-edited
the real values into `app/build.gradle.kts` directly** (as opposed to a
`local.properties` file) before this change, that file now reads from
`local.properties` instead — copy `local.properties.example` to
`local.properties` and fill in the same four values, or the build will
fall back to the `REPLACE_WITH_YOUR_...` placeholders and silently point
at nothing. This was prompted by a source-control review that found the
real Pool ID/Client ID/API URL had been hand-edited into the tracked
`build.gradle.kts` — not secrets (see above), but worth keeping out of a
committed file on general principle; the review's one actual finding, a
real Cognito password sitting in plaintext in some now-gitignored scratch
scripts, was unrelated to this change and already fixed separately.

**Update (conversational planning pass):** new, unverified piece — see
"Planning is now conversational, and plays a more active role" above for
the full design. Touches `model/ChatSubjectType.kt` (new `PLANNING` entry),
`data/remote/dto/AiDto.kt` (new `DueDateChangeSuggestionDto`, the
`ChatSendResultDto.suggestedDueDateChanges` field, defaulted so it degrades
cleanly against an older-deployed backend — same pattern as `createdTodos`
before it), `ui/dialog/DialogViewModel.kt` (`DueDateSuggestionUi`, the
`ChatMessageUi.id`/`dueDateSuggestions` fields, the `init`-block seed
message, `acceptDueDateSuggestion`), `ui/dialog/DialogScreen.kt` (the new
`DueDateSuggestionCard` composable and the `onAcceptDueDateSuggestion`
wiring), the rewritten `ui/planner/PlannerScreen.kt`, and `NavGraph.kt`'s
simplified `composable(Routes.PLANNER)` block. Backend half
(`subjectType: "planning"`, `suggestedDueDateChanges`,
`filterValidDueDateChanges`) is covered by
`aws-backend/lambdas/ai-orchestrator/README.md`'s own verification notes —
same no-npm-registry, never-actually-run caveat as the rest of that side.

No new library surface on the Android side at all — `FilledTonalButton`/
`TextButton`/`Icons.Filled.Check` are the only names not previously used
elsewhere in this app, and all three are long-standing Compose
Material3/material-icons-extended members (checked against the same
already-confirmed-available icon set `Icons.Filled.Checklist` came from for
the AI-can-create-todos pass, not newly risked). Everything else —
`ChatMessageUi` gaining a `UUID.randomUUID()`-defaulted `id`,
`TodoRepository.getTodo`/`updateTodo` (both pre-existing, unchanged),
`mapNotNull` over the resolved suggestions — is a straightforward extension
of patterns already verified working in the original AI planning & dialog
pass and the AI-can-create-todos pass. `PlannerViewModel.kt` and the
backend's one-shot `kind: "plan"` machinery are now dead code — left in
place rather than deleted (removing files on your machine needs an
explicit delete-permission grant this pass didn't ask for), but worth
knowing about if you're looking for where "generate a plan" used to work
and coming up empty in the UI.

## Add a todo by voice

A small secondary FAB (mic icon, stacked above the existing "+" FAB) on
both the Todos tab (`TodoListScreen`) and the Today tab (`PodScreen`).
Tapping it launches the system's own speech-to-text screen
(`android.speech.RecognizerIntent.ACTION_RECOGNIZE_SPEECH` — the same
one-shot dictation dialog Google's own apps use), takes the top
transcription candidate, and creates a todo titled with that text — no
form, no confirmation dialog, just a Snackbar ("Added "..."") once it's
in. Backing out of the mic dialog, or a transcript that comes back blank,
does nothing — same as dismissing the manual add-todo form without saving.

This deliberately isn't a hands-free "Ok Google, add a todo" — see the
"Voice-adding todos: why not 'Ok Google'" research below for why that's a
much bigger lift than it looks, and why this in-app mic button was the
path actually chosen. You still have to open the app (or at least have it
in the foreground) and tap the mic; from there, speaking is the only input
needed.

`VoiceInputButton` (`ui/components/VoiceInputButton.kt`) is the shared
composable both screens use, extracted the same way `DueDatePicker` is
shared across `PlannerScreen`/`TodoDetailScreen`/`ReportScreen`.
`TodoListViewModel.addTodoFromVoice`/`PodViewModel.addTodoFromVoice` both
call the existing `TodoRepository.createTodo(...)` — title only, every
other field defaulted the same way an empty manual add-todo form would
leave them, except `dueDate`: Today's voice button defaults it to today
(matching that tab's own manual FAB, so a voice-added todo actually shows
up there instead of landing undated on the Todos tab), the Todos tab's
voice button leaves it unset (matching ITS manual FAB).

**Why `RecognizerIntent` instead of a custom `SpeechRecognizer`:**
delegating to the system activity needs no new runtime permission (no
`RECORD_AUDIO` in `AndroidManifest.xml` — the system's own speech app holds
that permission, not this one) and no `RecognitionListener` lifecycle
(partial results, no-match, network-error states) for this app to manage.
`ActivityNotFoundException` (caught in `VoiceInputButton`, surfaced as a
Snackbar) is the only failure path, for a device with no speech-input app
at all — which Android's own package-visibility documentation recommends
over a `PackageManager.resolveActivity()` pre-check, since Android 11+'s
visibility filtering can make that kind of check return null even when a
recognizer IS installed. No `<queries>` manifest entry is needed either —
that restriction governs introspecting other apps, not `startActivity()`
itself.

### Voice-adding todos: why not "Ok Google"?

Before building the in-app mic button above, I looked into whether
Structure could hook into "Ok Google"/"Hey Google" directly, the way e.g.
a shopping-list app can. Short version: Google Assistant itself was
retired on Android in favor of Gemini this year, and the mechanism for a
third-party app to respond to a voice phrase hasn't caught up to that
switch:

- **App Actions** (`shortcuts.xml` + built-in intents) is the only
  currently-working mechanism, and the closest built-in intent to "add a
  todo" is `actions.intent.UPDATE_ITEM_LIST` ("Add milk to my Structure
  list"), not a dedicated task/todo intent. But real voice invocation (not
  just the Android Studio plugin's simulated `adb` trigger) appears to be
  tied to your Play Store app identity — which would mean a one-time $25
  Play developer account and at least an internal-track upload of
  Structure, on top of the `shortcuts.xml`/manifest/fulfillment-activity
  work, for an app that's never touched Play Console.
- **Gemini AppFunctions** is Google's actual modern answer (annotate
  Kotlin functions with `@AppFunction`, Gemini calls them as on-device
  tools) but needs Android 16 (API 36)+, and the Gemini-triggering half is
  still a private Early Access Program as of this year, with no guaranteed
  access for a personal app.

Given that, the in-app mic button above was the path actually chosen: no
Play Console, no preview program, works today. If Google opens up
AppFunctions more broadly later, that'd be worth revisiting — it's the
only path that could get to a genuine hands-free "Ok Google, add X."

**Update (voice-add pass):** new, unverified piece — see above. Touches
`ui/components/VoiceInputButton.kt` (new file), `ui/todolist/TodoListScreen.kt`/
`TodoListViewModel.kt`, and `ui/pod/PodScreen.kt`/`PodViewModel.kt` (both
screens' `floatingActionButton` slot, a new `SnackbarHost`, and the
`addTodoFromVoice` function on each ViewModel). No new Gradle dependency —
`rememberLauncherForActivityResult`/`ActivityResultContracts` come from
`androidx.activity:activity-compose`, already a dependency (see
`app/build.gradle.kts`). Two names are new to this app and worth flagging
the same way past passes flagged first-use icons/components:
`SmallFloatingActionButton` and `Icons.Filled.Mic` — both long-standing,
stable Compose Material3/material-icons-extended members, checked against
the actual API docs rather than guessed, but — like everything else in
this list — not confirmed by an actual Gradle sync. The one thing worth a
deliberate first real-device test: whether `RecognizerIntent.ACTION_RECOGNIZE_SPEECH`
resolves on your specific device/Android version without any extra setup
— it should on any phone with the Google app installed (effectively all
of them), but a device with no Google speech services at all would hit the
`ActivityNotFoundException`/"Voice input isn't available" path instead,
which is the intended graceful fallback, not a bug, if you ever see it.

## Hands-free voice-add: "Listen for a new todo when I open the app"

A Settings switch (`ui/settings/SettingsScreen.kt`, "Voice" section), off
by default. On: a genuine cold start of the app immediately pops the same
speech-to-text screen the mic FAB uses (see "Add a todo by voice" above),
so "Ok Google, launch Structure" + speaking the todo is the entire
interaction — no tap anywhere. Off: the Today tab opens normally, same as
before this existed, and the mic FAB still works as a manual tap.

This exists because "Ok Google, launch Structure" (which already worked
for free — Assistant/Gemini's generic "open an app by name" command needs
no developer setup at all) can't be told to also press the mic button:
that generic command carries no parameters and gives the app no signal
distinguishing "opened by voice" from "opened by a tap," so there's
nothing to hook into without building the full Play-Console-gated App
Actions path this project deliberately skipped (see "Voice-adding todos:
why not 'Ok Google'?" above). Popping the mic dialog on every cold start —
gated behind an opt-in switch rather than always-on — gets to the same
hands-free result without any of that.

**The hard part was correctly detecting "cold start."** A naive
`LaunchedEffect(Unit)` inside `PodScreen` (the start destination, so the
one screen guaranteed to compose on every real launch) isn't enough on its
own — it re-runs every time `PodScreen` re-enters composition, which also
happens when navigating back to the Today tab from Todos/Plan, and when
"Ok Google, launch Structure" simply brings an already-running process's
existing task back to the foreground (Android doesn't recreate the
process or the Activity for that — there'd be nothing to "cold start").
Both of those would otherwise re-pop the mic dialog on every tab switch
or app resume, not just on a genuine fresh launch. The fix:
`TodoAiApplication.hasAutoListenedThisLaunch`, a plain `var` on the
Application singleton (not a ViewModel-held flag, which survives a
configuration change but not "Activity destroyed and recreated by the
same still-alive process" — not what's needed here either), consumed at
most once and never reset until the process itself actually restarts.
`PodViewModel.shouldAutoListenOnLaunch()` reads the preference with a
direct `suspend` call (`VoiceLaunchPreferenceStore.currentlyEnabled()`,
`dataStore.data.first()`) rather than collecting the exposed `StateFlow`,
specifically to avoid a race against DataStore's first real emission —
the `StateFlow`'s seeded default (`false`) could otherwise read as "off"
for an instant before the real persisted value arrives.

`VoiceInputButton.kt` was split into `rememberVoiceInputLauncher`
(the actual `RecognizerIntent` launch + result-parsing logic, returning a
trigger function) and `VoiceInputButton` (a thin FAB wrapper around it),
so `PodScreen`'s auto-listen effect and its own mic FAB share one
implementation instead of two copies that could drift apart.

**Update (hands-free auto-listen pass):** new, unverified piece — see
above. Touches `data/local/VoiceLaunchPreferenceStore.kt` (new file,
same DataStore-backed shape as `AiModeStore`), `AppContainer.kt` (new
property), `TodoAiApplication.kt` (new `hasAutoListenedThisLaunch` flag),
`ui/components/VoiceInputButton.kt` (split into
`rememberVoiceInputLauncher` + `VoiceInputButton`), `ui/pod/PodViewModel.kt`/
`PodScreen.kt` (new constructor param, the cold-start `LaunchedEffect`),
`ui/settings/SettingsViewModel.kt`/`SettingsScreen.kt` (new constructor
param, the "Voice" section, a new `SettingsSwitchRow` composable), and
`NavGraph.kt`'s `Routes.POD`/`Routes.SETTINGS` composable blocks. One name
is new to this app: `androidx.compose.material3.Switch` — a long-standing,
stable Material3 component, checked against the actual API (`checked`/
`onCheckedChange` are its documented params) rather than guessed, but —
like everything else in this list — not confirmed by an actual Gradle
sync. Everything else reuses patterns already verified working elsewhere
in this app: the DataStore shape is a direct copy of `AiModeStore`'s, and
`rememberVoiceInputLauncher`'s actual `RecognizerIntent` mechanics are
unchanged from the already-flagged "Add a todo by voice" pass above, just
relocated into a function instead of inlined in one composable.

**Spoken prompt before listening.** Every voice-input trigger — the mic
FAB on the Todos/Today tabs and the hands-free auto-listen-on-launch path
above — now speaks "What would you like to add?" out loud via
`android.speech.tts.TextToSpeech` before opening the speech recognizer.
This mattered most for auto-listen: with no screen interaction at all
(you just said "Ok Google, launch Structure"), there was previously no
cue that the app had actually started listening, only the recognizer's
on-screen prompt text, easy to miss if the phone isn't in view.

`ui/components/VoiceInputButton.kt` gained `rememberVoiceTts()` (owns one
`TextToSpeech` engine for the composition's lifetime, released in
`onDispose`) and `rememberVoiceInputLauncher` gained a required `tts:
TextToSpeech?` parameter: when non-null, it speaks the prompt and opens
the recognizer from `TextToSpeech`'s `onDone`/`onError` callback (posted
back to the main thread via a `Handler`, since those callbacks fire on
the TTS service's own thread — launching an `ActivityResultLauncher` from
there would crash); when null (engine still initializing, or failed to
initialize — logged, never thrown), it falls straight through to opening
the recognizer with no spoken prompt, so this degrades silently rather
than ever blocking voice-add. `VoiceInputButton` calls `rememberVoiceTts()`
internally, so its own external signature didn't change — no edits needed
in `TodoListScreen.kt`, which just calls `VoiceInputButton(...)` as before.

`PodScreen.kt` previously built two independent voice-input pipelines —
one `rememberVoiceInputLauncher` call feeding the auto-listen
`LaunchedEffect`, and a separate `VoiceInputButton` in the FAB column with
its own near-duplicate `onResult`/`onUnavailable` callbacks (and, after
this pass, would've meant two separate `TextToSpeech` engines). Collapsed
to one: `PodScreen` now calls `rememberVoiceTts()` once and passes it into
a single `rememberVoiceInputLauncher`, and the FAB is a plain
`SmallFloatingActionButton(onClick = startVoiceInput)` instead of its own
`VoiceInputButton`. Same spoken prompt, same recognizer flow, whichever
way it's triggered.

`AndroidManifest.xml` gained a `<queries>` block for
`android.intent.action.TTS_SERVICE` — Android 11+ package-visibility
rules mean `TextToSpeech`'s internal engine lookup (`PackageManager.
queryIntentServices`) can come back empty without it even when a TTS
engine is installed, which would silently degrade this feature to "never
speaks" on affected devices. No new runtime permission needed; TTS output
isn't gated like microphone input is.

**Update (spoken-prompt pass):** new, unverified piece — see above.
`TextToSpeech`'s three-argument `speak(text, queueMode, params, utteranceId)`
overload and `setOnUtteranceProgressListener`/`UtteranceProgressListener`
are checked against the actual Android API (not guessed), but — like
everything else in this list — not confirmed by an actual Gradle sync or
on-device test. One likely rough edge to watch for: `UtteranceProgressListener.onError(String)`
is deprecated in favor of `onError(String, Int)`, but the base class still
makes the deprecated one-arg overload abstract (the two-arg version has a
default implementation that just calls the one-arg one), so overriding
only the deprecated overload is correct and sufficient — expect a
deprecation warning at that line, not a compile error.

**Fix: spoken prompt never played on auto-listen.** Root cause: on the
very first composition pass, `rememberVoiceTts()`'s `TextToSpeech` engine
is still `null` — its init callback can't fire synchronously within the
same frame as the constructor call — so the `startVoiceInput` closure
built on that pass always has `tts = null` baked in. `LaunchedEffect(Unit)`
only relaunches when its key changes; since `Unit` never changes, Compose
keeps running the coroutine it launched on that first pass for the rest
of the process's life, regardless of how many times `PodScreen` recomposes
afterward with a fresher `startVoiceInput` (once `voiceTts` actually
finishes initializing). So by the time the effect calls `startVoiceInput()`
— after awaiting `shouldAutoListenOnLaunch()`'s DataStore read — it's
calling the stale, TTS-less version every single time, never the current
one. (The manual mic FAB never had this problem: its `onClick` always
reads whatever `startVoiceInput` the most recent composition produced,
not one captured once by a long-lived coroutine.)

Fix: `PodScreen.kt` now wraps `startVoiceInput` in `rememberUpdatedState`
(`currentStartVoiceInput`) and calls `currentStartVoiceInput()` from
inside the `LaunchedEffect` instead of the plain `startVoiceInput`
reference — this makes the effect always see whichever `startVoiceInput`
is current at the moment it actually runs, TTS included, rather than the
one frozen at launch.

**Fix #2: `rememberUpdatedState` didn't actually fix it.** It only
guaranteed the effect would call whichever `startVoiceInput` was *most
recently produced by a recomposition* — but nothing forces a recomposition
to happen between the TTS engine becoming ready and the effect's
`currentStartVoiceInput()` call. If the DataStore read in
`shouldAutoListenOnLaunch()` resolved before the engine's `onInit`
callback did (plausible — reading a small preferences file is often
faster than binding to the system TTS service), the effect would still
call a closure built while `tts` was null. Recomposition timing was never
something to lean on here.

The real fix: stop treating "is the TTS engine ready" as a value captured
once, and make it something a caller can actually *wait* for.
`voice/VoiceTtsHolder.kt` (new file) owns the single `TextToSpeech`
instance app-wide, constructed in `TodoAiApplication.onCreate()` — as
early in the process's life as it can possibly start, well before any
screen composes — and exposes `suspend fun awaitReady(timeoutMs = 2500):
TextToSpeech?`, backed by a `CompletableDeferred` completed from the
engine's `onInit` callback. `rememberVoiceInputLauncher` in
`ui/components/VoiceInputButton.kt` now takes `getTts: suspend () ->
TextToSpeech?` instead of a precomputed `tts: TextToSpeech?`, and calls it
fresh, inside its own `rememberCoroutineScope()`-launched coroutine, every
single time voice input is actually triggered — so it always actually
waits for readiness at the moment it's needed, rather than reading
whatever snapshot happened to exist earlier. Both `VoiceInputButton` and
`PodScreen`'s auto-listen path now pass the same `getTts = {
application.voiceTts?.awaitReady() }`. `TodoAiApplication.voiceTts` is
nullable (unlike `container`) — if `VoiceTtsHolder` construction itself
somehow throws, that's logged and left null rather than taking the app
down, and every caller already treats null the same as "not ready":
skip the prompt, open the recognizer anyway.

**Update (spoken-prompt fix #2):** new, unverified piece — see above.
`CompletableDeferred`/`withTimeoutOrNull` are both `kotlinx-coroutines-core`,
already on the classpath transitively (`viewModelScope.launch` is used
elsewhere in this app), so no new Gradle dependency should be needed, but
that's inferred, not confirmed by an actual sync.

**Settings icon on Today and Plan.** Mirrors the gear icon already on the
Todos tab (`TodoListScreen.kt`'s `onOpenSettings`): `PodScreen.kt` gained
an `onOpenSettings: () -> Unit` param and a matching `IconButton` next to
its existing Refresh action; `PlannerScreen.kt` gained the same param and
its first-ever `actions` block (it previously had a bare
`TopAppBar(title = ...)` with no actions at all). `NavGraph.kt` wires
both to `{ navController.navigate(Routes.SETTINGS) }`, same as the Todos
tab's own wiring — all three tabs now reach Settings the same way instead
of only one of them.

**Update:** new, unverified piece — see above. Straightforward
`IconButton`/`Icons.Filled.Settings` reuse of an existing, already-working
pattern; not confirmed by an actual Gradle sync.

## Voice-first

What used to be "add a todo by voice" is now a general voice-first
session: every voice trigger in the app (both mic FABs, and the Settings
"Listen for what to do when I open the app" auto-listen toggle) now asks
"What would you like to do?" instead of assuming you're adding something,
and after handling whatever you say, asks "What else?" and keeps
listening — repeating until you say something like "that's all" / "I'm
done" / "stop," or you back out of the mic dialog, or (a safety net, not
a real limit) 20 turns pass.

**Command routing — a hybrid, not "route everything to the AI."**
`voice/VoiceCommandRouter.kt` recognizes a small, fixed set of local
commands first, and falls through to the same general-purpose AI chat
endpoint `DialogScreen` already uses (`AiRepository.sendChatMessage`,
`ChatSubjectType.GENERAL`) for everything else:

- **Mark complete** ("complete the quarterly report," "mark done call
  the vet," "finish X," …) — the chat backend has no way to do this at
  all today (`aws-backend/shared/ai-schema.ts`'s `chatToolOutputSchema`
  only has `createTodos`/`suggestedDueDateChanges`, no
  `completeTodos`/`deleteTodos`), so this has to be local. Strips a known
  prefix phrase off the utterance, then matches the remainder against
  every OPEN todo's title by shared whole words (`bestTitleMatch` —
  "finish the quarterly report" matches a todo titled "Quarterly report"
  on the shared words "quarterly"/"report"), picks the best-scoring one,
  and calls `TodoRepository.completeTodo` directly.
- **"What's due today" / "show today" / similar** — answered entirely
  from data already cached in Room (the same OPEN-and-due-today-or-earlier
  filter `PodViewModel` already applies), with no AI round trip — there's
  no reason to pay network latency for an answer the local cache already
  has.
- **"Start planning" / "let's plan" / similar** — a navigation into the
  existing Planning conversation (`ChatSubjectType.PLANNING`,
  `PlannerScreen`'s own flow), which a chat *reply* has no way to trigger
  on its own — so this has to be a local command too. Ends the voice-first
  loop once triggered; PlannerScreen's own dialog takes over from there.
- **Stop phrases** ("nothing else," "that's all," "I'm done," "stop,"
  "cancel," …) — a local loop-control signal, not something any backend
  request could express.
- **Everything else — very much including "add a todo to ..."** — falls
  through to the AI. This is deliberate, not a gap: the chat backend
  already creates todos automatically from a plain-language message
  server-side (`aws-backend/shared/ai-finalize.ts`'s
  `createRequestedTodos` — "real DynamoDB writes, not a preview the app
  has to separately confirm") with far more flexible date/detail parsing
  ("remind me to call the dentist Friday afternoon") than a local keyword
  match could ever manage, so reimplementing "add" as a fixed local
  command would be a strict downgrade. `VoiceCommandRouter.handleGeneral`
  mirrors exactly what `DialogViewModel` already does with a chat
  response: upsert every `createdTodos` entry into Room via
  `TodoRepository.upsertFromServer` (so it shows up immediately, not on
  the next sync), and keep the returned `conversationId` for the rest of
  this voice session so later turns ("actually make that due Friday")
  have real multi-turn context — a fresh `VoiceCommandRouter` (and so a
  fresh conversation) is created each time a voice-first session starts.

**The loop mechanics — suspend, not nested callbacks.**
`ui/components/VoiceInputButton.kt` was rebuilt around two
`suspendCancellableCoroutine` bridges — the same technique
`TodoRepository.fetchFcmToken` already uses for a callback-based Android
API — instead of the old one-shot `onResult`/`onUnavailable` callback
shape, because a continuous "speak → listen → act → speak → listen
again…" loop reads far better as a straight-line suspend function than
as callbacks nested indefinitely deep:

- `rememberRecognizerCall` wraps one `RecognizerIntent` round trip
  (`ActivityResultLauncher`) as `suspend () -> String?`, resuming a
  pending continuation from the launcher's result callback. Only one call
  is ever in flight (the loop always awaits one before starting the
  next), so a single mutable slot (`PendingResult`) is enough.
- `speak(tts, text)` wraps one `TextToSpeech.speak` call as a plain
  `suspend fun`, resuming when `UtteranceProgressListener.onDone`/
  `onError` fires. Resuming a coroutine's continuation always hands
  control back through that coroutine's own dispatcher, so — unlike an
  earlier version of this feature, which called
  `ActivityResultLauncher.launch` directly from inside that listener (a
  background thread) and needed a manual `Handler.post` back to main to
  do it safely — nothing here needs that anymore: the code *after*
  `speak(...)` just resumes on Main automatically.
- `rememberVoiceCommandLauncher` is the actual loop: speak the prompt,
  `while` turns remain, `listenOnce()`, route it, speak the reply, decide
  whether to keep going. `VoiceInputButton` is now a thin FAB wrapper
  around it, used identically by both screens' mic buttons; PodScreen's
  auto-listen `LaunchedEffect` calls the same `rememberVoiceCommandLauncher`
  result directly, with no button to hang it off.

**`onSpoken` for on-screen echo.** Every line the loop speaks is also
handed to an `onSpoken: (String) -> Unit` callback, which both screens
wire to a Snackbar — so what's happening during a hands-free session is
still visible on-screen (useful with the volume down, or just as
confirmation), not purely audio.

**Threading `AiRepository`/`onStartPlanning` everywhere.** Both
`PodScreen` and `TodoListScreen` gained an `aiRepository: AiRepository`
param and an `onStartPlanning: () -> Unit` param (the latter is new to
`TodoListScreen` — it never had a planning entry point before);
`NavGraph.kt` wires both to `container.aiRepository` and
`{ navController.navigate(dialogRoute(ChatSubjectType.PLANNING, null,
"Planning")) }`, the exact same route `PlannerScreen`'s own "Start
planning" button already uses.

**Left unused, not deleted:** `TodoListViewModel.addTodoFromVoice` and
`PodViewModel.addTodoFromVoice` (the old single-shot "transcript becomes
a todo title" path) — `VoiceInputButton` no longer calls either one
directly; a bare "add ..." utterance now goes through
`VoiceCommandRouter`'s AI fallback instead. Same convention as
`PlannerViewModel`'s old scope/date/focus path mentioned above — kept in
case something still wants the simpler one-shot version later, annotated
in their own doc comments as unused so a future reader isn't confused
about why nothing calls them.

**Update (voice-first pass):** new, unverified piece — see above.
`suspendCancellableCoroutine` bridging two different Android callback
APIs (`ActivityResultLauncher`, `UtteranceProgressListener`) in the same
file is the biggest structural change in this pass; the pattern itself is
already proven elsewhere in this app (`TodoRepository.fetchFcmToken`),
but this is its first use for either of these two APIs specifically, so
it's worth confirming on-device that the loop actually advances turn to
turn (speaks → listens → speaks the reply → speaks "What else?" → listens
again) rather than just working for one turn. `VoiceCommandRouter`'s
local-command phrase matching is plain string `contains`/`startsWith`
checks, deliberately simple — expect some phrasings not to match a local
command and fall through to the AI instead (not a bug: that's the
designed fallback, just maybe a slower path than intended for a phrase
that feels like it should've been "mark complete").

## Goals

High-level goals the user can record and track alongside todos — "Add a
feature for recording high-level goals. When making a plan the AI
component should take into consideration progress toward these goals and
suggest tasks for making progress."

**Design decisions (both deliberate, both from the user directly):**

- **Progress tracking is loose, by AI judgment — not an explicit link
  field.** A `Goal` has no `goalId` reference on `Todo`, and a `Todo` has
  no `goalId` of its own either. Both are simply shown to the planning
  AI together (see the backend section below), and the model infers which
  open todos relate to which goal itself — the same way it already infers
  relationships *between* todos for `suggestedDueDateChanges`, rather than
  requiring the user to file every todo under a goal up front.
- **A dedicated bottom-nav tab, not a sub-screen of Plan or Settings.**
  "There should be a Goals screen with an icon in the navigation bar at
  the bottom between Today and Todos" — `Routes.GOALS` sits between
  `Routes.POD` and `Routes.TODO_LIST` in both the `NavigationBar`'s item
  order and `BOTTOM_NAV_ROUTES` (`ui/navigation/NavGraph.kt`), using
  `Icons.Filled.Flag`.

**Backend (`aws-backend/`):** a `Goal` (`id`, `title`, `notes?`,
`targetDate?`, `status: 'active' | 'archived'`, timestamps — see
`shared/types.ts`) gets the same single-table DynamoDB treatment as
`Todo` (`shared/dynamo.ts`'s `goalKey`, `shared/goal-schema.ts`'s zod
schemas, `shared/goal-item.ts`'s `buildGoalItem`), a full CRUD Lambda
(`lambdas/goal-api/`) wired to `/goals` routes in `infra/lib/api-stack.ts`
behind the same Cognito authorizer `/todos` uses. `ai-orchestrator`'s
`buildSubjectContext`'s `'planning'` case now also calls `queryGoals`,
filters to `status === 'active'`, and includes a compact `goals` array
(id/title/truncated notes/targetDate) in the JSON context handed to the
model; `buildChatSystemPrompt`'s `planningInstructions` string was
extended to tell the model to treat those goals as "the real reason
behind the agenda" and propose a new todo via `createTodos` (with a
rationale in its reply) when a goal looks stalled — without forcing a
suggestion for every goal on every turn.

**Android:** `GoalEntity`/`GoalDao`/`AppDatabase.MIGRATION_2_3` (a new
`goals` table — Room's additive-migration convention, same as
`MIGRATION_1_2`) are the local cache + offline outbox, exactly mirroring
`TodoEntity`/`TodoDao`'s combined design (see "Offline sync model" above)
just without priority/tags/project/recurrence/reminder. `GoalRepository`
mirrors `TodoRepository`'s push-then-pull `syncNow()` — it shares
`AppContainer`'s existing `AppDatabase` instance and `SyncScheduler`
rather than getting a second database or worker; `SyncWorker.doWork()`
now calls both `todoRepository.syncNow()` and `goalRepository.syncNow()`
in the same run. `GoalListScreen`/`GoalListViewModel` (`ui/goals/`) are a
single screen: list + a `showArchived` toggle (same pattern as
`TodoListViewModel.showCompleted`) + one `GoalEditDialog` used for both
add and edit, since a goal has only three editable fields and doesn't
need its own detail route the way a todo does. `DueDatePicker` (already
generic via its `label` param — see `ui/components/Pickers.kt`) is reused
unchanged for the target-date field.

**Unverified:** same caveat as the voice-first section above — no real
Gradle/Android build was run against this change from here (see "About
verification"); `Icons.Filled.Flag`/`Archive`/`Unarchive` are assumed
present in `material-icons-extended` (already a dependency) based on
standard Material icon naming, but haven't been confirmed to resolve.

## Post-splash voice prompt

"Add a popup that comes up right after the splash screen that asks if you
want to use voice. It should count down 5 seconds and then default to
whatever the current setting is. This selection should not change the
value in settings."

`ui/voiceprompt/VoiceLaunchPromptDialog.kt` is a plain `AlertDialog` shown
exactly once per process, inserted in `TodoAiNavGraph` (`ui/navigation/
NavGraph.kt`) right after the `showSplash` gate and before the sign-in
check — so it appears even before Login on a fresh install, not just
before PodScreen. It reads `VoiceLaunchPreferenceStore.currentlyEnabled()`
once (the persisted Settings value) as both its initial display default
and its countdown's fallback, counts down from 5 seconds, and resolves —
via a tap on Yes/No, a back-press (treated the same as the countdown
lapsing), or the countdown itself reaching zero — to a plain `Boolean`.

**Never written back to the setting.** The resolved value is stored only
on `TodoAiApplication.voiceLaunchPromptDecision` (an in-memory,
Application-scoped `Boolean?`, not DataStore) — `VoiceLaunchPreferenceStore.
setAutoListenOnLaunch` is never called from this path, so answering either
way here never changes SettingsScreen's "Listen for what to do when I open
the app" switch. It's a one-launch override of *whether the cold-start
voice session fires this time*, not a change to the persisted preference
itself.

**Application-scoped, like `hasAutoListenedThisLaunch`.** A plain
`remember`ed Compose state wouldn't survive the Activity being destroyed
and recreated by the same still-alive process (e.g. a rotation) — see
`hasAutoListenedThisLaunch`'s own doc comment in `TodoAiApplication.kt`
for why that distinction matters here specifically. `NavGraph.kt`'s local
`voicePromptDecision` state is seeded from the Application field, so a
decision already made before a rotation isn't asked again.

**PodScreen's auto-listen effect** now reads
`application.voiceLaunchPromptDecision` first, falling back to
`viewModel.shouldAutoListenOnLaunch()` (the direct persisted-setting read)
only defensively — in practice the prompt's gate in `NavGraph.kt` always
resolves before PodScreen can compose on a real cold start, so that
fallback should never actually get exercised.

**Unverified**, same caveat as the other sections above (see "About
verification") — no real Gradle/Android build was run against this
change.

## Routines

"Add Routines. This will be a place to register all things that I want to
do on a regular basis. I will create tasks for them from the Routines
screen. The AI feature should remind me of progress toward Goals and
Routines if I have not made any. It can also notice if I'm doing a good
job with any as well."

**Design decisions (both from the user directly):**

- **Explicit frequency target, with tasks linked back — not AI-inferred
  like Goals.** A Routine has a `targetCount` + `period` ("3x a week"),
  and unlike Goal (deliberately NOT linked to any Todo — see that
  section above), a Todo gets a `routineId` field. "I will create tasks
  for them from the Routines screen" needs exact progress ("2 of 3 this
  week"), which needs a real reference, not fuzzy title matching.
- **Combined into the Goals tab**, not a 5th bottom-nav icon or a
  Settings-only entry point. `ui/goals/GoalsAndRoutinesScreen.kt` is a
  single screen behind the "Goals" bottom-nav tab, with a `TabRow`
  ("Goals" / "Routines") under the top bar switching which list and FAB
  action are active. `ui/goals/GoalRow.kt` holds Goal's row/dialog
  (renamed from the old standalone `GoalListScreen.kt` once it stopped
  owning its own `Scaffold`); `ui/goals/RoutineRow.kt` holds Routine's.

**Backend (`aws-backend/`):** a `Routine` (`id`, `title`, `notes?`,
`targetCount`, `period: 'day'|'week'|'month'`, `status`, timestamps —
`shared/types.ts`) gets the same CRUD treatment as Goal (`routineKey` in
`shared/dynamo.ts`, `shared/routine-schema.ts`, `shared/routine-item.ts`,
`lambdas/routine-api/`, `/routines` routes in `infra/lib/api-stack.ts`).
`Todo` gained `routineId?: string | null` (`shared/types.ts`,
`shared/todo-schema.ts`'s `createTodoSchema`, threaded through
`shared/todo-item.ts`'s `buildTodoItem` and `lambdas/todo-api/index.ts`'s
`toInput`/`materializeNextOccurrence` so it survives an edit or a
recurring todo's next occurrence). `ai-orchestrator`'s
`buildSubjectContext` 'planning' case now also calls `queryRoutines`,
computes each active routine's `doneCount` for its current period
(`periodStartFor` + `routineProgress` — Mon-start ISO week for `'week'`,
counting every todo with a matching `routineId`, status `'done'`, and
`completedAt` on or after the period start, from `allTodos` — the
same full query already used for goals/open-todos, not a second one),
and includes a compact `routines` array (with `doneCount`/`targetCount`/
`period`/`periodStart`) in the JSON context. `planningInstructions` was
extended to compare `doneCount` against `targetCount` and how much of the
period has elapsed: call out a behind-pace routine as a genuine reminder
(optionally proposing a `createTodos` entry with that routine's id in its
new `routineId` field — see `shared/ai-schema.ts`'s `CHAT_OUTPUT_JSON_SCHEMA`
— so it counts toward the same tally once completed), and acknowledge an
on-pace or ahead-of-pace one too, not just the problems.

**Android:** `RoutineEntity`/`RoutineDao`/`AppDatabase.MIGRATION_3_4` (a
new `routines` table AND `todos.routineId` column added in the same
migration) mirror Goal's Room layer exactly; `RoutineRepository` mirrors
`GoalRepository`'s `syncNow()`, sharing `AppContainer`'s `AppDatabase`/
`SyncScheduler` the same way; `SyncWorker.doWork()` now syncs all three
repositories in one run. `TodoEntity.routineId` (and the matching field on
`TodoDto`/`CreateTodoRequest`/`UpdateTodoRequest`/`UpdateTodoResponse` and
`Mappers.kt`'s conversions) is the one explicit cross-feature link in this
app — `TodoRepository.createTodo` gained an optional `routineId` parameter
(defaulted to `null`, so every existing call site is unaffected) for
exactly this.
`RoutineListViewModel.doneCount` mirrors `routineProgress` server-side
field-for-field (same Mon-start ISO week math via `periodStartFor`), so
what the Routines tab shows always matches what the planning AI was told.
`RoutineListViewModel.createTaskForRoutine` is the Routines screen's
"Create task" action itself: one tap creates a todo titled after the
routine, due today, with `routineId` set — no form, since the user can
still open it from Today/Todos afterward to add detail.

**Unverified**, same caveat as the other sections above (see "About
verification") — no real Gradle/Android build was run against this
change, and `Icons.Filled.PlaylistAdd` is assumed present in
`material-icons-extended` based on standard Material icon naming but
hasn't been confirmed to resolve.
