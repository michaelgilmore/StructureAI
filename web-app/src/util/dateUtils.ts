/**
 * Mirrors android-app/.../util/DateUtils.kt — the API works in plain
 * strings (`dueDate` as YYYY-MM-DD, `reminderAt`/`completedAt` as ISO-8601
 * UTC instants; see aws-backend/shared/types.ts), these convert between
 * that wire format and display/input strings.
 */

export function todayIso(): string {
  return formatDueDate(new Date());
}

export function formatDueDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Parses a YYYY-MM-DD wire string into a local-midnight Date, or null. */
export function parseDueDate(value?: string | null): Date | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const [, y, m, d] = match;
  const date = new Date(Number(y), Number(m) - 1, Number(d));
  return Number.isNaN(date.getTime()) ? null : date;
}

export function displayDueDate(value?: string | null): string {
  const date = parseDueDate(value);
  if (!date) return 'No due date';
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export function isBeforeToday(date: Date): boolean {
  const today = parseDueDate(todayIso())!;
  return date.getTime() < today.getTime();
}

export function isSameAsToday(date: Date): boolean {
  return formatDueDate(date) === todayIso();
}

/** reminderAt is stored/sent as a UTC instant; the <input type="datetime-local"> element works in local time. */
export function parseReminderAtToLocalInput(value?: string | null): string {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatLocalInputToReminderAt(localValue: string): string | null {
  if (!localValue) return null;
  const d = new Date(localValue);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function displayReminderAt(value?: string | null): string {
  if (!value) return 'No reminder';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return 'No reminder';
  return d.toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

/** Routine.timeOfDay is a bare 24-hour "HH:MM" wall-clock time, not an instant — no Date/timezone math, just reformat to e.g. "7:00 AM" for display. */
export function displayTimeOfDay(value?: string | null): string {
  const match = value ? /^(\d{2}):(\d{2})$/.exec(value) : null;
  if (!match) return '';
  const hour24 = Number(match[1]);
  const minute = match[2];
  const period = hour24 < 12 ? 'AM' : 'PM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${hour12}:${minute} ${period}`;
}

/** completedAt is a UTC instant — converted to a local calendar date for display and the report's date-range filter. */
export function parseCompletedAtToLocalDate(value?: string | null): Date | null {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function displayCompletedAt(value?: string | null): string {
  const date = parseCompletedAtToLocalDate(value);
  if (!date) return 'Completed';
  return 'Completed ' + date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}
