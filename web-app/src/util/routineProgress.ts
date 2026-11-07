import type { Routine, RoutinePeriod, Todo } from '../model/types';
import { parseCompletedAtToLocalDate, todayIso } from './dateUtils';

/**
 * Mirrors aws-backend/lambdas/ai-orchestrator/index.ts's periodStartFor/
 * routineProgress and android-app's RoutineListViewModel's private
 * copies of the same math — see those files' doc comments. Keeping this
 * identical across all three is what makes the "3 of 3 this week" number
 * the person sees match what the planning AI was told.
 */
export function periodStartFor(period: RoutinePeriod, today: Date): Date {
  switch (period) {
    case 'day':
      return today;
    case 'week': {
      // Monday on/before today — ISO week, not Sunday-start.
      const day = today.getDay(); // 0=Sun..6=Sat
      const offset = (day + 6) % 7; // days since Monday
      const d = new Date(today);
      d.setDate(d.getDate() - offset);
      return d;
    }
    case 'month':
      return new Date(today.getFullYear(), today.getMonth(), 1);
  }
}

export function routineDoneCount(routine: Routine, allTodos: Todo[]): number {
  const today = new Date();
  const periodStart = periodStartFor(routine.period, today);
  return allTodos.filter((todo) => {
    if (todo.routineId !== routine.id || todo.status !== 'done' || !todo.completedAt) return false;
    const completedDate = parseCompletedAtToLocalDate(todo.completedAt);
    return completedDate != null && completedDate.getTime() >= periodStart.getTime();
  }).length;
}

export function periodLabel(period: RoutinePeriod): string {
  switch (period) {
    case 'day':
      return 'today';
    case 'week':
      return 'this week';
    case 'month':
      return 'this month';
  }
}

export { todayIso };
