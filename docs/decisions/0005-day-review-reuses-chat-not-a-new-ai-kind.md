# 0005 — Day Review reuses `chat`, not a new `AiRequestKind`

## Context

The evening review (`docs/architecture.md` §12) needs a conversation that
can end in two things a plain chat reply doesn't produce today: a saved
prose journal entry, and a batch of todo completions / goal notes the user
confirms. The existing `kind: "plan"` / `kind: "chat"` split in
`shared/ai-schema.ts` already treats these as genuinely different request
shapes with their own finalize/persist logic — a day review could have
been treated as a third kind the same way.

## Decision

It isn't. Day Review is a fifth `ChatSubjectType` (`"day-review"`) riding
the existing `kind: "chat"` request, response, and persistence path
unchanged. The only new surface is one optional field on
`chatToolOutputSchema` — `journalDraft` — gated and surfaced the same way
`suggestedDueDateChanges` already is: a proposal, written only once the
user confirms it, through existing or narrowly-scoped new endpoints
(`PATCH /todos/{id}`, a new `POST /journal`), never directly by the model.

## Consequences

- No new `PendingAiRequest.kind`, no new Home-mode wire format in
  `shared/telegram.ts`, no new branch in `telegram-webhook`'s retry/fallback
  logic (§07) — Day Review gets Phase 3's Telegram bridge for free, the
  same moment every other chat subject does, instead of needing its own
  pass through that bridge later.
- A Day Review conversation is, in storage, an ordinary `Conversation`
  record distinguished only by `subjectType` — there's no separate
  "review" record to query on its own. This doesn't end up mattering:
  anything that needs to be queried later (Insights, §12.4) reads the
  `JournalEntry` written on save, not the `Conversation` underneath it.
- If a future feature genuinely needs a different request *lifecycle*
  (not just a different reply shape) — a multi-step wizard, say, rather
  than a back-and-forth — that would still justify a real new
  `AiRequestKind`. This decision only says a day review isn't that.
