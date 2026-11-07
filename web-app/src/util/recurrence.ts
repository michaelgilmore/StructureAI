/**
 * Mirrors android-app's ui/components/RecurrenceRule.kt (Kotlin side of
 * the RRULE subset in aws-backend/shared/recurrence.ts) —
 * FREQ=DAILY|WEEKLY|MONTHLY|YEARLY with an optional ;INTERVAL=n.
 */
export type Freq = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';

export const FREQ_LABELS: Record<Freq, string> = {
  DAILY: 'Day',
  WEEKLY: 'Week',
  MONTHLY: 'Month',
  YEARLY: 'Year',
};

export interface RecurrenceRule {
  freq: Freq;
  interval: number;
}

export function toWireString(rule: RecurrenceRule): string {
  return rule.interval <= 1 ? `FREQ=${rule.freq}` : `FREQ=${rule.freq};INTERVAL=${rule.interval}`;
}

export function fromWireString(value?: string | null): RecurrenceRule | null {
  if (!value) return null;
  const parts: Record<string, string> = {};
  for (const part of value.split(';')) {
    const [key, v] = part.split('=');
    if (key) parts[key] = v ?? '';
  }
  const freq = (['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'] as Freq[]).find((f) => f === parts.FREQ);
  if (!freq) return null;
  const interval = Math.max(1, Number(parts.INTERVAL) || 1);
  return { freq, interval };
}
