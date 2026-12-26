import { z } from 'zod';

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'expected YYYY-MM-DD');

export const createGoalSchema = z.object({
  title: z.string().trim().min(1).max(200),
  notes: z.string().max(2000).nullable().optional(),
  /** Optional target/deadline date — a goal doesn't need one, unlike how a Todo's dueDate drives most of this app's scheduling. */
  targetDate: dateSchema.nullable().optional(),
  // Free-text label shown on the goal's tile (web-app's GoalRow.tsx) and
  // used as the Goals screen's filter dimension — e.g. "2027 Resolution".
  // Deliberately a single plain string, not a tag array like Todo.tags:
  // a goal only ever needs one grouping label, unlike a todo's several
  // independent tags.
  tag: z.string().max(60).nullable().optional(),
  // Manually set via the goal's edit dialog, not derived from anything —
  // unlike Routine's doneCount (computed from linked Todo.routineId +
  // completedAt), a Goal has no todo/subtask link to derive progress
  // from (see types.ts's comment above the Routine section on why that's
  // deliberate), so this is just whatever the user last set it to.
  progress: z.number().int().min(0).max(100).default(0),
});

export const updateGoalSchema = createGoalSchema.partial().extend({
  status: z.enum(['active', 'archived']).optional(),
});

export type CreateGoalInput = z.infer<typeof createGoalSchema>;
export type UpdateGoalInput = z.infer<typeof updateGoalSchema>;
