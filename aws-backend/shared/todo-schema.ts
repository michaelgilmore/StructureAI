import { z } from 'zod';
import { RECURRENCE_RULE_PATTERN } from './recurrence';

const dueDatePattern = /^\d{4}-\d{2}-\d{2}$/;

export const createTodoSchema = z.object({
  title: z.string().trim().min(1).max(200),
  notes: z.string().max(4000).nullable().optional(),
  priority: z.enum(['low', 'medium', 'high']).default('medium'),
  dueDate: z.string().regex(dueDatePattern, 'expected YYYY-MM-DD').nullable().optional(),
  reminderAt: z.string().datetime().nullable().optional(),
  recurrenceRule: z.string().regex(RECURRENCE_RULE_PATTERN, 'expected FREQ=DAILY|WEEKLY|MONTHLY|YEARLY[;INTERVAL=n]').nullable().optional(),
  project: z.string().max(100).nullable().optional(),
  tags: z.array(z.string().max(40)).max(20).default([]),
  source: z.enum(['app', 'telegram', 'ai']).default('app'),
  // Set by the Routines screen's "Create task" action — see shared/types.ts's
  // doc comment on Todo.routineId. Not settable via the AI's createTodos
  // tool (ai-finalize.ts never passes it through), only this direct path.
  routineId: z.string().nullable().optional(),
  // Manual drag-to-reorder position within the Today screen's Overdue/Due
  // today sections (see web-app's TodayPage.tsx and android-app's
  // PodScreen.kt) — null/absent means "no manual position yet", in which
  // case both clients fall back to their existing date-based ordering.
  // Never set on create; only ever written via PATCH, one section's worth
  // of todos at a time, as consecutive integers starting at 0.
  sortIndex: z.number().nullable().optional(),
});

export const updateTodoSchema = createTodoSchema.partial().extend({
  status: z.enum(['open', 'done', 'archived']).optional(),
});

export type CreateTodoInput = z.infer<typeof createTodoSchema>;
export type UpdateTodoInput = z.infer<typeof updateTodoSchema>;
