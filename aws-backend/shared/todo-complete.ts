import { randomUUID } from 'node:crypto';
import { nextOccurrenceDueDate, shiftReminder } from './recurrence';
import { buildTodoItem } from './todo-item';
import type { TodoItem } from './types';

export interface CompleteTodoResult {
  updated: TodoItem;
  /** Set only when `existing` was a recurring todo and a next occurrence could be computed — same condition lambdas/todo-api/index.ts's materializeNextOccurrence already applies. */
  materialized?: TodoItem;
}

/**
 * Marks an already-open Todo item done — completedAt stamped, recurrence
 * materialized if applicable. This is the exact completing-now logic
 * lambdas/todo-api/index.ts's updateTodo already applies when a PATCH flips
 * status to 'done' (see that function's materializeNextOccurrence), pulled
 * out here as its own small function so lambdas/journal-api can apply the
 * same confirmed-done transition from a Day Review without a second,
 * independently-maintained copy of it — see docs/architecture.md §12.2's
 * "same update path ... already uses".
 *
 * Deliberately NOT a generalized "apply any patch" function the way
 * updateTodo is — journal-api only ever needs this one transition (an
 * already-open todo the user confirmed is done), so this doesn't take on
 * reopening/other-field-edit cases that would just be dead code here.
 * Caller is responsible for the actual PutCommand(s); this only computes
 * the item(s) to write, mirroring buildTodoItem's "build, don't persist"
 * split. Caller must also have already checked `existing.status !== 'done'`
 * — calling this on an already-done todo would stamp a new completedAt,
 * which is why journal-api filters those out before calling this (see its
 * doc comment).
 */
export function completeTodoItem(userId: string, existing: TodoItem): CompleteTodoResult {
  const now = new Date().toISOString();
  const updated: TodoItem = { ...existing, status: 'done', updatedAt: now, completedAt: now };

  let materialized: TodoItem | undefined;
  if (existing.recurrenceRule && existing.dueDate) {
    const nextDue = nextOccurrenceDueDate(existing.dueDate, existing.recurrenceRule);
    if (nextDue) {
      materialized = buildTodoItem(userId, randomUUID(), {
        title: existing.title,
        notes: existing.notes,
        priority: existing.priority,
        dueDate: nextDue,
        reminderAt: shiftReminder(existing.dueDate, existing.reminderAt, nextDue),
        recurrenceRule: existing.recurrenceRule,
        project: existing.project,
        tags: existing.tags,
        source: existing.source,
        routineId: existing.routineId,
        status: 'open',
      });
    }
  }

  return { updated, materialized };
}
