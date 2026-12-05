# 0006 — Goal progress is a logged timeline, not a counter

## Context

Insights (`docs/architecture.md` §12.4) needs to show goal progress over
time. Routines already have an exact numeric tally (`doneCount`/
`targetCount`) because they're linked to `Todo` via `routineId` — see
`shared/types.ts`'s comment on why Routine is linked to Todo and Goal
deliberately isn't: a goal's progress is judged qualitatively by the
planning AI reading goals and todos side by side, never counted by an
explicit reference.

## Decision

Don't invent a numeric "percent complete" for Goals to make Insights
symmetrical with Routines. Instead, when a Day Review conversation touches
on a goal, the model may propose a short progress note
(`journalDraft.goalNotes`); once the user confirms it, it's stored as its
own item — `GoalProgressNote` (goalId, date, note) — a dated log per goal,
not a field on the Goal record itself. Insights renders each goal's notes
as a timeline, not a chart.

## Consequences

- Consistent with the existing Goal/Routine split — doesn't quietly
  reintroduce the exact numeric tracking Goals were deliberately designed
  without.
- A goal nobody's discussed in a Day Review simply has an empty timeline —
  there's no synthetic "0%" sitting there being wrong.
- If a real desire for numeric goal tracking shows up later, that's a sign
  the thing being tracked should have been modeled as a Routine (or a set
  of todos with a shared tag/project), not a reason to add a counter to
  Goal after all.
