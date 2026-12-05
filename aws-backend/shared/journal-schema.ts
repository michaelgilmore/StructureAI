import { z } from 'zod';

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'expected YYYY-MM-DD');

/**
 * Validates the body of `POST /journal` — see ../docs/api/README.md and
 * ../docs/architecture.md §12.2. This is the (possibly user-edited) draft
 * the app already showed the person, not raw model output — so unlike
 * ai-schema.ts's journalDraftSchema, there's no separate server-side
 * gating step here beyond the existence checks lambdas/journal-api/index.ts
 * itself does (a confirmedTodoIds/confirmedGoalNotes entry referencing
 * something that no longer exists is silently skipped, not rejected — see
 * that file's doc comments).
 */
export const createJournalEntrySchema = z.object({
  /** The day this entry is ABOUT, not when it's being saved. */
  date: dateSchema,
  narrative: z.string().trim().min(1).max(4000),
  /** Which Day Review conversation this was drafted from, if any — purely informational (see JournalEntry.conversationId's doc comment in shared/types.ts). */
  conversationId: z.string().uuid().optional(),
  /** Only the todo ids the person left checked in the app — see docs/architecture.md §12.2. */
  confirmedTodoIds: z.array(z.string().min(1)).max(50).optional(),
  confirmedGoalNotes: z.array(z.object({
    goalId: z.string().min(1),
    note: z.string().trim().min(1).max(500),
  })).max(20).optional(),
});

export type CreateJournalEntryInput = z.infer<typeof createJournalEntrySchema>;
