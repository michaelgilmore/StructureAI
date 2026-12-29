import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { GetCommand, PutCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { randomUUID } from 'node:crypto';
import { ZodError } from 'zod';
import { ddb, TABLE_NAME, todoKey, userKey } from '../../shared/dynamo';
import { createTodoSchema, updateTodoSchema, type CreateTodoInput } from '../../shared/todo-schema';
import { buildTodoItem } from '../../shared/todo-item';
import { resolveUserIdForToken } from '../../shared/mcp-credential';
import type { TodoItem } from '../../shared/types';

/**
 * A remote MCP (Model Context Protocol) server so Claude — or any other
 * MCP-aware chat app — can list, add, update, and complete todos directly,
 * the same todos the Android/web apps show. One route, `POST /mcp` (plus
 * `GET`/`DELETE /mcp`, which just answer 405 — see below), added onto the
 * same HttpApi as everything else in ../../infra/lib/api-stack.ts, but
 * deliberately with NO Cognito authorizer on it: unlike every other route
 * here, the caller isn't a signed-in app session, it's Claude's servers
 * relaying one of this backend's own long-lived personal access tokens
 * (see ../../shared/mcp-credential.ts) — Cognito's short-lived app-user
 * JWTs aren't the right fit for that, and a human has to copy/paste the
 * token into Claude's connector UI once rather than ever logging in.
 *
 * This implements the small subset of the MCP spec a tool-calling client
 * actually needs (initialize, notifications/initialized, tools/list,
 * tools/call) by hand, as plain JSON-RPC-in/JSON-RPC-out over a single
 * POST — no @modelcontextprotocol/sdk dependency. That SDK's Streamable
 * HTTP transport assumes a real Node http.IncomingMessage/ServerResponse
 * pair, which a buffered API Gateway Lambda proxy integration doesn't
 * give you, so using it here would mean hand-shimming those objects
 * anyway; skipping it avoids an un-verifiable new dependency (this
 * container's and the dev machine's sandboxes both block npm's registry
 * right now — see the chat for the exact errors) while still being
 * spec-legal: the MCP spec explicitly allows a server to answer a request
 * with one plain `application/json` body instead of an SSE stream, and to
 * never assign a session ID at all (i.e. operate fully statelessly, which
 * is all this server ever needs — no tool here pushes a second message
 * after its one reply). If this ever outgrows that subset (resources,
 * prompts, server-initiated messages), revisit using the real SDK then,
 * once its package can actually be installed and its exact API checked
 * against real types instead of memory.
 *
 * Deliberately NOT shared with lambdas/todo-api/index.ts's create/update
 * logic beyond buildTodoItem/the schemas — this file skips recurrence
 * materialization (see todo-api's materializeNextOccurrence) on purpose:
 * completing a recurring todo through Claude won't yet spawn its next
 * occurrence the way completing it in the app does. Worth fixing by
 * sharing that logic properly if it turns out to matter in practice.
 */

const PROTOCOL_VERSION = '2025-06-18';

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method: string;
  params?: unknown;
}

interface ToolResult {
  content: { type: 'text'; text: string }[];
  isError?: boolean;
}

interface ToolDef {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: { readOnlyHint: boolean; destructiveHint: boolean };
  run: (args: Record<string, unknown>, userId: string) => Promise<ToolResult>;
}

export const handler = async (event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> => {
  if (event.routeKey !== 'POST /mcp') {
    return httpJson(405, { error: 'method not allowed' }, { Allow: 'POST' });
  }

  const token = bearerToken(event.headers);
  const userId = token ? await resolveUserIdForToken(token) : null;
  if (!userId) {
    return httpJson(401, { error: 'unauthorized' });
  }

  let message: JsonRpcRequest;
  try {
    const raw = event.body ?? '{}';
    const text = event.isBase64Encoded ? Buffer.from(raw, 'base64').toString('utf8') : raw;
    const parsed = JSON.parse(text.trim().length ? text : '{}');
    if (Array.isArray(parsed)) {
      return jsonRpcError(null, -32600, 'batched requests are not supported');
    }
    message = parsed as JsonRpcRequest;
  } catch {
    return jsonRpcError(null, -32700, 'parse error');
  }

  const { id, method, params } = message;
  const isNotification = id === undefined || id === null;

  try {
    const result = await dispatch(method, params, userId);
    return isNotification ? { statusCode: 202, body: '' } : jsonRpcSuccess(id as string | number, result);
  } catch (err) {
    if (isNotification) return { statusCode: 202, body: '' };
    if (err instanceof UnknownMethod) return jsonRpcError(id as string | number, -32601, err.message);
    console.error('mcp-server error', err);
    return jsonRpcError(id as string | number, -32603, 'internal error');
  }
};

class UnknownMethod extends Error {}

async function dispatch(method: string, params: unknown, userId: string): Promise<unknown> {
  if (method.startsWith('notifications/')) return {};

  switch (method) {
    case 'initialize': {
      const requested = (params as { protocolVersion?: string } | undefined)?.protocolVersion;
      return {
        protocolVersion: requested ?? PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: { name: 'structure-todos', version: '1.0.0' },
      };
    }
    case 'ping':
      return {};
    case 'tools/list':
      return {
        tools: TOOLS.map(({ name, description, inputSchema, annotations }) => ({
          name,
          description,
          inputSchema,
          annotations,
        })),
      };
    case 'tools/call':
      return await callTool(params as { name?: string; arguments?: unknown }, userId);
    default:
      throw new UnknownMethod(`unknown method ${method}`);
  }
}

async function callTool(
  params: { name?: string; arguments?: unknown } | undefined,
  userId: string,
): Promise<ToolResult> {
  const tool = TOOLS.find((t) => t.name === params?.name);
  if (!tool) {
    return errorResult(`unknown tool "${params?.name}"`);
  }
  const args = (params?.arguments ?? {}) as Record<string, unknown>;
  try {
    return await tool.run(args, userId);
  } catch (err) {
    if (err instanceof ZodError) {
      return errorResult(`invalid arguments: ${err.issues.map((i) => i.message).join('; ')}`);
    }
    console.error(`mcp tool "${tool.name}" error`, err);
    return errorResult('internal error running this tool');
  }
}

// ---------- tools ----------

const TOOLS: ToolDef[] = [
  {
    name: 'list_todos',
    description: "List the user's todos, optionally filtered by status (defaults to open todos only).",
    inputSchema: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: ['open', 'done', 'archived'], description: 'Defaults to "open" if omitted' },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false },
    run: async (args, userId) => {
      const status = typeof args.status === 'string' ? args.status : 'open';
      const result = await ddb.send(
        new QueryCommand({
          TableName: TABLE_NAME,
          KeyConditionExpression: 'PK = :pk AND begins_with(SK, :prefix)',
          ExpressionAttributeValues: { ':pk': userKey(userId), ':prefix': 'TODO#' },
        }),
      );
      const items = ((result.Items ?? []) as TodoItem[]).filter((t) => t.status === status);
      return textResult(items.map(stripTodoKeys));
    },
  },
  {
    name: 'create_todo',
    description: 'Create a new todo.',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Short title of the todo' },
        notes: { type: 'string', description: 'Optional longer notes' },
        priority: { type: 'string', enum: ['low', 'medium', 'high'], description: 'Defaults to medium' },
        dueDate: { type: 'string', description: 'YYYY-MM-DD, optional' },
      },
      required: ['title'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
    run: async (args, userId) => {
      const input = createTodoSchema.parse({
        title: args.title,
        notes: args.notes ?? null,
        priority: args.priority,
        dueDate: args.dueDate ?? null,
      });
      const id = randomUUID();
      const item = buildTodoItem(userId, id, input);
      await ddb.send(new PutCommand({ TableName: TABLE_NAME, Item: item }));
      return textResult(stripTodoKeys(item));
    },
  },
  {
    name: 'update_todo',
    description: "Update an existing todo's title, notes, priority, due date, or status.",
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'The todo id, from list_todos or create_todo' },
        title: { type: 'string' },
        notes: { type: 'string' },
        priority: { type: 'string', enum: ['low', 'medium', 'high'] },
        dueDate: { type: 'string', description: 'YYYY-MM-DD' },
        status: { type: 'string', enum: ['open', 'done', 'archived'] },
      },
      required: ['id'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
    run: async (args, userId) => {
      const id = String(args.id ?? '');
      const updated = await patchTodo(userId, id, {
        title: args.title as string | undefined,
        notes: args.notes as string | undefined,
        priority: args.priority as CreateTodoInput['priority'] | undefined,
        dueDate: args.dueDate as string | undefined,
        status: args.status as 'open' | 'done' | 'archived' | undefined,
      });
      if (!updated) return errorResult(`no todo with id "${id}"`);
      return textResult(stripTodoKeys(updated));
    },
  },
  {
    name: 'complete_todo',
    description: 'Mark a todo as done.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'The todo id, from list_todos or create_todo' } },
      required: ['id'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
    run: async (args, userId) => {
      const id = String(args.id ?? '');
      const updated = await patchTodo(userId, id, { status: 'done' });
      if (!updated) return errorResult(`no todo with id "${id}"`);
      return textResult(stripTodoKeys(updated));
    },
  },
];

/**
 * Shared by update_todo and complete_todo. Mirrors
 * ../todo-api/index.ts's updateTodo (same completedAt stamping on a
 * status transition) but deliberately doesn't materialize the next
 * occurrence of a recurring todo — see this file's top doc comment.
 */
async function patchTodo(
  userId: string,
  todoId: string,
  rawPatch: {
    title?: string;
    notes?: string;
    priority?: CreateTodoInput['priority'];
    dueDate?: string;
    status?: 'open' | 'done' | 'archived';
  },
): Promise<TodoItem | null> {
  const existingResult = await ddb.send(new GetCommand({ TableName: TABLE_NAME, Key: todoKey(userId, todoId) }));
  if (!existingResult.Item) return null;
  const existing = existingResult.Item as TodoItem;

  const patch = updateTodoSchema.parse({
    ...(rawPatch.title !== undefined ? { title: rawPatch.title } : {}),
    ...(rawPatch.notes !== undefined ? { notes: rawPatch.notes } : {}),
    ...(rawPatch.priority !== undefined ? { priority: rawPatch.priority } : {}),
    ...(rawPatch.dueDate !== undefined ? { dueDate: rawPatch.dueDate } : {}),
    ...(rawPatch.status !== undefined ? { status: rawPatch.status } : {}),
  });

  const updated = buildTodoItem(userId, todoId, { ...toInput(existing), ...patch }, existing.createdAt);

  const completingNow = existing.status !== 'done' && updated.status === 'done';
  const reopening = existing.status === 'done' && updated.status !== 'done';
  updated.completedAt = completingNow ? updated.updatedAt : reopening ? null : (existing.completedAt ?? null);

  await ddb.send(new PutCommand({ TableName: TABLE_NAME, Item: updated }));
  return updated;
}

/** Same mapping as ../todo-api/index.ts's own toInput — kept as a separate copy rather than a shared import; see this file's top doc comment on why this file doesn't share logic with todo-api beyond buildTodoItem/the schemas. */
function toInput(item: TodoItem): CreateTodoInput {
  return {
    title: item.title,
    notes: item.notes,
    priority: item.priority,
    dueDate: item.dueDate,
    reminderAt: item.reminderAt,
    recurrenceRule: item.recurrenceRule,
    project: item.project,
    tags: item.tags,
    source: item.source,
    routineId: item.routineId,
    sortIndex: item.sortIndex,
  };
}

/** Never expose the raw table keys (PK/SK/GSI1*) or entityType over MCP either — same rule as todo-api's stripKeys. */
function stripTodoKeys(item: TodoItem): Record<string, unknown> {
  const { PK, SK, GSI1PK, GSI1SK, entityType, ...rest } = item;
  void PK; void SK; void GSI1PK; void GSI1SK; void entityType;
  return rest;
}

// ---------- small helpers ----------

function bearerToken(headers: APIGatewayProxyEventV2['headers']): string | undefined {
  const raw = Object.entries(headers ?? {}).find(([k]) => k.toLowerCase() === 'authorization')?.[1];
  return raw?.match(/^Bearer\s+(.+)$/i)?.[1];
}

function textResult(value: unknown): ToolResult {
  return { content: [{ type: 'text', text: JSON.stringify(value, null, 2) }] };
}

function errorResult(message: string): ToolResult {
  return { content: [{ type: 'text', text: message }], isError: true };
}

function httpJson(statusCode: number, body: unknown, extraHeaders?: Record<string, string>): APIGatewayProxyResultV2 {
  return {
    statusCode,
    headers: { 'content-type': 'application/json', ...extraHeaders },
    body: JSON.stringify(body),
  };
}

function jsonRpcSuccess(id: string | number, result: unknown): APIGatewayProxyResultV2 {
  return httpJson(200, { jsonrpc: '2.0', id, result });
}

function jsonRpcError(id: string | number | null, code: number, message: string): APIGatewayProxyResultV2 {
  return httpJson(200, { jsonrpc: '2.0', id, error: { code, message } });
}
