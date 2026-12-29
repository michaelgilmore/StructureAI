import { z } from 'zod';

export const createRoutineSchema = z.object({
  title: z.string().trim().min(1).max(200),
  notes: z.string().max(2000).nullable().optional(),
  targetCount: z.number().int().min(1).max(365),
  period: z.enum(['day', 'week', 'month']),
  // Only meaningful for period='day' — web-app's RoutineEditDialog only
  // shows the time picker then, and clears this back to null whenever
  // the user switches a routine's period away from 'day', so it never
  // lingers as a stale, invisible value on a weekly/monthly routine.
  // 24-hour "HH:MM", no time zone (same no-timezone convention as
  // Todo.dueDate) — this is a daily wall-clock time, not an instant.
  timeOfDay: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'expected HH:MM').nullable().optional(),
});

export const updateRoutineSchema = createRoutineSchema.partial().extend({
  status: z.enum(['active', 'archived']).optional(),
});

export type CreateRoutineInput = z.infer<typeof createRoutineSchema>;
export type UpdateRoutineInput = z.infer<typeof updateRoutineSchema>;
