import type { APIGatewayProxyEventV2WithJWTAuthorizer, APIGatewayProxyResultV2 } from 'aws-lambda';
import { randomUUID } from 'node:crypto';
import { GetCommand, PutCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { ZodError } from 'zod';
import { ddb, TABLE_NAME, convoKey, goalKey, goalProgressKey, journalKey, todoKey, userKey } from '../../shared/dynamo';
import { createJournalEntrySchema } from '../../shared/journal-schema';
import { completeTodoItem } from '../../shared/todo-complete';
import type { AiMode, ConversationRecord, GoalProgressNoteItem, JournalEntryItem, TodoItem } from '../../shared/types';

/**
 * POST /journal — saves (or overwrites) one calendar date's JournalEntry
 * from a Day Review conversation, and applies whatever the person left
 * confirmed in the app: marking todos done (the same completing-now logic
 * lambdas/todo-api/index.ts's updateTodo applies when a todo transitions
 * to 'done', extracted to shared/todo-complete.ts so this lambda can reuse
 * it without touching todo-api/index.ts) and logging goal-progress notes.
 * See ../../docs/architecture.md §12.2 and
 * ../../docs/decisions/0005-day-review-reuses-chat-not-a-new-ai-kind.md.
 *
 * This endpoint only ever receives what the person actually confirmed —
 * the model's own journalDraft proposal (shared/ai-schema.ts) never
 * reaches here directly; the Android app shows that draft, the person
 * edits/unchecks what they want, and THAT becomes this request's body.
 * A confirmedTodoIds/confirmedGoalNotes entry referencing something that
 * no longer exists (deleted mid-conversation, already completed another
 * way) is silently skipped rather than rejected — it's a stale proposal,
 * not a client error.
 *
 * Deliberately a single Lambda with one route, unlike todo-api/goal-api's
 * full CRUD — there's no GET/PATCH/DELETE /journal yet (no screen reads a
 * past entry back today; Insights, ../stats/index.ts, reads JournalEntry
 * items directly rather than through this endpoint). Add those routes if
 * that changes rather than overloading this one.
 */
export const handler = async (
  event: APIGatewayProxyEventV2WithJWTAuthorizer,
): Promise<APIGatewayProxyResultV2> => {
  const userId = event.requestContext.authorizer.jwt.claims.sub as string;

  try {
    switch (event.routeKey) {
      case 'POST /journal':
        return await saveJournalEntry(userId, parseBody(event));
      default:
        return json(404, { error: `no route for ${event.routeKey}` });
    }
  } catch (err) {
    if (err instanceof ZodError) {
      return json(400, { error: 'validation failed', details: err.issues });
    }
    console.error('journal-api error', err);
    return json(500, { error: 'internal error' });
  }
};

async function saveJournalEntry(userId: string, body: unknown): Promise<APIGatewayProxyResultV2> {
  const input = createJournalEntrySchema.parse(body);

  // ---- 1. Apply confirmed todo completions (skip anything missing or already done). ----
  const completedTodos: TodoItem[] = [];
  for (const todoId of input.confirmedTodoIds ?? []) {
    const existingResult = await ddb.send(new GetCommand({ TableName: TABLE_NAME, Key: todoKey(userId, todoId) }));
    const existing = existingResult.Item as TodoItem | undefined;
    if (!existing || existing.status === 'done') continue;

    const { updated, materialized } = completeTodoItem(userId, existing);
    await ddb.send(new PutCommand({ TableName: TABLE_NAME, Item: updated }));
    if (materialized) {
      await ddb.send(new PutCommand({ TableName: TABLE_NAME, Item: materialized }));
    }
    completedTodos.push(updated);
  }

  // ---- 2. Log confirmed goal-progress notes (silently skip a goalId that no longer exists). ----
  for (const noteInput of input.confirmedGoalNotes ?? []) {
    const goalResult = await ddb.send(new GetCommand({ TableName: TABLE_NAME, Key: goalKey(userId, noteInput.goalId) }));
    if (!goalResult.Item) continue;

    const noteItem: GoalProgressNoteItem = {
      ...goalProgressKey(userId, noteInput.goalId, input.date),
      entityType: 'GOAL_PROGRESS_NOTE',
      id: randomUUID(),
      userId,
      goalId: noteInput.goalId,
      date: input.date,
      note: noteInput.note,
      conversationId: input.conversationId,
      createdAt: new Date().toISOString(),
    };
    await ddb.send(new PutCommand({ TableName: TABLE_NAME, Item: noteItem }));
  }

  // ---- 3. Snapshot stats AFTER applying the completions above, so the numbers reflect what was actually confirmed — see JournalEntry.stats's doc comment in shared/types.ts. ----
  const allTodos = await queryTodos(userId);
  const relevantToday = allTodos.filter(
    (t) => t.dueDate === input.date || (!!t.completedAt && t.completedAt.slice(0, 10) === input.date),
  );
  const todosPlanned = allTodos.filter((t) => t.dueDate === input.date).length;
  const todosCompleted = relevantToday.filter((t) => t.status === 'done').length;
  const todosCarriedOver = allTodos.filter((t) => t.dueDate === input.date && t.status !== 'done').length;

  // ---- 4. Resolve planRef + engine (both best-effort — optional on JournalEntry). ----
  const planResult = await ddb.send(
    new GetCommand({ TableName: TABLE_NAME, Key: { PK: userKey(userId), SK: `PLAN#day#${input.date}` } }),
  );
  const planRef = planResult.Item ? `PLAN#day#${input.date}` : undefined;

  let engine: AiMode | undefined;
  if (input.conversationId) {
    const convoResult = await ddb.send(new GetCommand({ TableName: TABLE_NAME, Key: convoKey(userId, input.conversationId) }));
    const convo = convoResult.Item as ConversationRecord | undefined;
    const lastAssistant = [...(convo?.messages ?? [])].reverse().find((m) => m.role === 'assistant');
    engine = lastAssistant?.engine;
  }

  // ---- 5. Write the JournalEntry itself — one per date, overwriting a prior save for the same date (see JournalEntryItem's doc comment). ----
  const now = new Date().toISOString();
  const existingEntryResult = await ddb.send(new GetCommand({ TableName: TABLE_NAME, Key: journalKey(userId, input.date) }));
  const existingEntry = existingEntryResult.Item as JournalEntryItem | undefined;

  const entry: JournalEntryItem = {
    ...journalKey(userId, input.date),
    entityType: 'JOURNAL',
    id: input.date,
    userId,
    date: input.date,
    narrative: input.narrative,
    conversationId: input.conversationId,
    planRef,
    engine,
    stats: { todosPlanned, todosCompleted, todosCarriedOver },
    createdAt: existingEntry?.createdAt ?? now,
    updatedAt: now,
  };
  await ddb.send(new PutCommand({ TableName: TABLE_NAME, Item: entry }));

  return json(200, {
    journalEntry: stripKeys(entry),
    completedTodos: completedTodos.map(stripKeys),
  });
}

// ---------- helpers ----------

async function queryTodos(userId: string): Promise<TodoItem[]> {
  const result = await ddb.send(
    new QueryCommand({
      TableName: TABLE_NAME,
      KeyConditionExpression: 'PK = :pk AND begins_with(SK, :prefix)',
      ExpressionAttributeValues: { ':pk': userKey(userId), ':prefix': 'TODO#' },
    }),
  );
  return (result.Items ?? []) as TodoItem[];
}

function parseBody(event: APIGatewayProxyEventV2WithJWTAuthorizer): unknown {
  const raw = event.body ?? '{}';
  const text = event.isBase64Encoded ? Buffer.from(raw, 'base64').toString('utf8') : raw;
  return text.trim().length ? JSON.parse(text) : {};
}

function stripKeys(item: object): Record<string, unknown> {
  const rest: Record<string, unknown> = { ...(item as Record<string, unknown>) };
  delete rest.PK;
  delete rest.SK;
  delete rest.entityType;
  delete rest.GSI1PK;
  delete rest.GSI1SK;
  return rest;
}

function json(statusCode: number, body: unknown): APIGatewayProxyResultV2 {
  return { statusCode, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) };
}
