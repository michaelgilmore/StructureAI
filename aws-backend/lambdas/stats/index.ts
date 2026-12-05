import type { APIGatewayProxyEventV2WithJWTAuthorizer, APIGatewayProxyResultV2 } from 'aws-lambda';
import { QueryCommand } from '@aws-sdk/lib-dynamodb';
import { ddb, TABLE_NAME, userKey } from '../../shared/dynamo';
import type { GoalItem, GoalProgressNoteItem, JournalEntryItem, RoutineItem, RoutinePeriod, TodoItem } from '../../shared/types';

const HISTORY_PERIODS = 8;
const JOURNALING_TREND_WEEKS = 8;

/**
 * GET /stats — routine adherence, goal timelines, and journaling
 * consistency for the Insights screen. See ../../docs/architecture.md §12.4.
 *
 * Computed fresh on every call rather than precomputed/cached — one query
 * per entity type (TODO#, ROUTINE#, GOAL#, JOURNAL#, GOALNOTE#), all
 * aggregated here in memory. No new GSI: at this app's single-user scale
 * a handful of full per-type Query calls is cheap, and a precomputed
 * rollup would just be one more place for these numbers to drift out of
 * sync with the source items. Revisit if/when this app ever has more than
 * one user per table partition.
 */
export const handler = async (
  event: APIGatewayProxyEventV2WithJWTAuthorizer,
): Promise<APIGatewayProxyResultV2> => {
  const userId = event.requestContext.authorizer.jwt.claims.sub as string;

  try {
    switch (event.routeKey) {
      case 'GET /stats':
        return await getStats(userId);
      default:
        return json(404, { error: `no route for ${event.routeKey}` });
    }
  } catch (err) {
    console.error('stats error', err);
    return json(500, { error: 'internal error' });
  }
};

async function getStats(userId: string): Promise<APIGatewayProxyResultV2> {
  const today = new Date().toISOString().slice(0, 10);

  const [todos, routines, goals, journalEntries, goalNotes] = await Promise.all([
    queryByPrefix<TodoItem>(userId, 'TODO#'),
    queryByPrefix<RoutineItem>(userId, 'ROUTINE#'),
    queryByPrefix<GoalItem>(userId, 'GOAL#'),
    queryByPrefix<JournalEntryItem>(userId, 'JOURNAL#'),
    queryByPrefix<GoalProgressNoteItem>(userId, 'GOALNOTE#'),
  ]);

  return json(200, {
    routines: routineAdherence(routines, todos, today),
    goals: goalTimelines(goals, goalNotes),
    journaling: journalingStats(journalEntries, today),
  });
}

// ---------- routine adherence ----------

function routineAdherence(routines: RoutineItem[], todos: TodoItem[], today: string) {
  return routines
    .filter((r) => r.status === 'active')
    .map((r) => {
      // Oldest to newest, 8 periods including the current one.
      const history = Array.from({ length: HISTORY_PERIODS }, (_, i) => HISTORY_PERIODS - 1 - i).map((offset) => {
        const periodStart = periodStartNPeriodsAgo(r.period, today, offset);
        const periodEnd = periodEndFor(r.period, periodStart);
        return { periodStart, doneCount: countCompletedInPeriod(r.id, todos, periodStart, periodEnd) };
      });
      const current = history[history.length - 1];
      return {
        routineId: r.id,
        title: r.title,
        targetCount: r.targetCount,
        period: r.period,
        currentPeriod: { doneCount: current.doneCount, periodStart: current.periodStart },
        history,
      };
    });
}

/** Start date (YYYY-MM-DD) of the period N periods before the current one (0 = current). */
function periodStartNPeriodsAgo(period: RoutinePeriod, today: string, periodsAgo: number): string {
  const date = new Date(`${today}T00:00:00.000Z`);
  if (period === 'day') {
    date.setUTCDate(date.getUTCDate() - periodsAgo);
    return date.toISOString().slice(0, 10);
  }
  if (period === 'week') {
    const isoDayOfWeek = (date.getUTCDay() + 6) % 7; // Mon=0 .. Sun=6
    date.setUTCDate(date.getUTCDate() - isoDayOfWeek - periodsAgo * 7);
    return date.toISOString().slice(0, 10);
  }
  // 'month'
  const shifted = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - periodsAgo, 1));
  return shifted.toISOString().slice(0, 10);
}

function periodEndFor(period: RoutinePeriod, periodStart: string): string {
  const date = new Date(`${periodStart}T00:00:00.000Z`);
  if (period === 'day') return periodStart;
  if (period === 'week') {
    date.setUTCDate(date.getUTCDate() + 6);
    return date.toISOString().slice(0, 10);
  }
  const end = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0));
  return end.toISOString().slice(0, 10);
}

function countCompletedInPeriod(routineId: string, todos: TodoItem[], periodStart: string, periodEnd: string): number {
  return todos.filter((t) => {
    if (t.routineId !== routineId || t.status !== 'done' || !t.completedAt) return false;
    const completedDate = t.completedAt.slice(0, 10);
    return completedDate >= periodStart && completedDate <= periodEnd;
  }).length;
}

// ---------- goal timelines ----------

function goalTimelines(goals: GoalItem[], goalNotes: GoalProgressNoteItem[]) {
  return goals
    .filter((g) => g.status === 'active')
    .map((g) => ({
      goalId: g.id,
      title: g.title,
      notes: goalNotes
        .filter((n) => n.goalId === g.id)
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((n) => ({ date: n.date, note: n.note })),
    }));
}

// ---------- journaling consistency ----------

function journalingStats(entries: JournalEntryItem[], today: string) {
  const dates = new Set(entries.map((e) => e.date));
  const sortedDates = [...dates].sort();

  return {
    totalEntries: entries.length,
    last7Days: entries.filter((e) => e.date >= addDays(today, -6)).length,
    last30Days: entries.filter((e) => e.date >= addDays(today, -29)).length,
    currentStreak: currentStreak(dates, today),
    longestStreak: longestStreak(sortedDates),
    weeklyWordCounts: weeklyWordCounts(entries, today),
  };
}

/** Consecutive calendar days with an entry, counting backward from today — but if today has no
 *  entry yet, counts backward from yesterday instead, so an ongoing streak isn't zeroed out while
 *  the person just hasn't done tonight's review yet. */
function currentStreak(dates: Set<string>, today: string): number {
  let streak = 0;
  let cursor = dates.has(today) ? today : addDays(today, -1);
  while (dates.has(cursor)) {
    streak++;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

function longestStreak(sortedDates: string[]): number {
  let longest = 0;
  let current = 0;
  let previous: string | undefined;
  for (const date of sortedDates) {
    current = previous && addDays(previous, 1) === date ? current + 1 : 1;
    longest = Math.max(longest, current);
    previous = date;
  }
  return longest;
}

function weeklyWordCounts(entries: JournalEntryItem[], today: string) {
  const buckets: { weekStart: string; words: number[] }[] = Array.from({ length: JOURNALING_TREND_WEEKS }, (_, i) => ({
    weekStart: weekStartNWeeksAgo(today, JOURNALING_TREND_WEEKS - 1 - i),
    words: [],
  }));

  for (const entry of entries) {
    const bucket = buckets.find((b, i) => {
      const nextWeekStart = i + 1 < buckets.length ? buckets[i + 1].weekStart : addDays(buckets[buckets.length - 1].weekStart, 7);
      return entry.date >= b.weekStart && entry.date < nextWeekStart;
    });
    if (bucket) bucket.words.push(wordCount(entry.narrative));
  }

  return buckets.map((b) => ({
    weekStart: b.weekStart,
    avgWords: b.words.length ? Math.round(b.words.reduce((sum, n) => sum + n, 0) / b.words.length) : 0,
  }));
}

function weekStartNWeeksAgo(today: string, weeksAgo: number): string {
  const date = new Date(`${today}T00:00:00.000Z`);
  const isoDayOfWeek = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - isoDayOfWeek - weeksAgo * 7);
  return date.toISOString().slice(0, 10);
}

function wordCount(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

function addDays(dateStr: string, delta: number): string {
  const d = new Date(`${dateStr}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

// ---------- shared helpers ----------

async function queryByPrefix<T>(userId: string, prefix: string): Promise<T[]> {
  const result = await ddb.send(
    new QueryCommand({
      TableName: TABLE_NAME,
      KeyConditionExpression: 'PK = :pk AND begins_with(SK, :prefix)',
      ExpressionAttributeValues: { ':pk': userKey(userId), ':prefix': prefix },
    }),
  );
  return (result.Items ?? []) as T[];
}

function json(statusCode: number, body: unknown): APIGatewayProxyResultV2 {
  return { statusCode, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) };
}
