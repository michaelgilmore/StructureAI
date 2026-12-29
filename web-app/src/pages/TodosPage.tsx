import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Header from '../components/Header';
import TodoRow from '../components/TodoRow';
import { useTodos } from '../data/TodosContext';
import { useAuth } from '../auth/AuthContext';
import type { Todo } from '../model/types';
import { formatDueDate, parseDueDate, todayIso } from '../util/dateUtils';

interface TodoSection {
  key: string;
  label: string;
  todos: Todo[];
  isError?: boolean;
}

const DAY_WINDOW = 7; // "the coming week" — today plus the next 6 days get their own header each.

/**
 * Buckets [todos] into: an Overdue section (dueDate before today, if any —
 * same red "needs attention" styling TodayPage.tsx uses for its own
 * Overdue section); one section per calendar day for today through
 * today+6 ("the coming week"); one section per calendar month for
 * anything due after that, earliest month first; and a trailing "No due
 * date" section for todos with no dueDate at all. Empty day/month buckets
 * are simply skipped — this never renders a header for a day or month
 * with nothing in it.
 */
function buildSections(todos: Todo[]): TodoSection[] {
  const today = parseDueDate(todayIso())!;
  const weekEnd = new Date(today);
  weekEnd.setDate(weekEnd.getDate() + DAY_WINDOW); // first day NOT in the "coming week" window

  const overdue: Todo[] = [];
  const noDueDate: Todo[] = [];
  const dayBuckets = new Map<string, Todo[]>(); // YYYY-MM-DD -> todos, only for today..today+6
  const monthBuckets = new Map<string, Todo[]>(); // YYYY-MM -> todos, for weekEnd onward

  for (const todo of todos) {
    const due = parseDueDate(todo.dueDate);
    if (!due) {
      noDueDate.push(todo);
    } else if (due.getTime() < today.getTime()) {
      overdue.push(todo);
    } else if (due.getTime() < weekEnd.getTime()) {
      const key = formatDueDate(due);
      const bucket = dayBuckets.get(key);
      if (bucket) bucket.push(todo);
      else dayBuckets.set(key, [todo]);
    } else {
      const key = `${due.getFullYear()}-${String(due.getMonth() + 1).padStart(2, '0')}`;
      const bucket = monthBuckets.get(key);
      if (bucket) bucket.push(todo);
      else monthBuckets.set(key, [todo]);
    }
  }

  const byDueDateAsc = (a: Todo, b: Todo) => (a.dueDate ?? '').localeCompare(b.dueDate ?? '');
  const sections: TodoSection[] = [];

  if (overdue.length > 0) {
    sections.push({ key: 'overdue', label: `Overdue (${overdue.length})`, todos: overdue.sort(byDueDateAsc), isError: true });
  }

  for (let offset = 0; offset < DAY_WINDOW; offset++) {
    const date = new Date(today);
    date.setDate(date.getDate() + offset);
    const key = formatDueDate(date);
    const bucket = dayBuckets.get(key);
    if (bucket && bucket.length > 0) {
      sections.push({ key, label: dayLabel(date, offset), todos: bucket });
    }
  }

  for (const key of Array.from(monthBuckets.keys()).sort()) {
    const [year, month] = key.split('-').map(Number);
    const label = new Date(year, month - 1, 1).toLocaleDateString(undefined, { year: 'numeric', month: 'long' });
    sections.push({ key, label, todos: monthBuckets.get(key)!.sort(byDueDateAsc) });
  }

  if (noDueDate.length > 0) {
    sections.push({ key: 'no-due-date', label: `No due date (${noDueDate.length})`, todos: noDueDate });
  }

  return sections;
}

/** "Today — Monday, Jan 5" / "Tomorrow — Tuesday, Jan 6" / "Wednesday, Jan 7", … — same weekday+date format throughout so only the first two days read differently. */
function dayLabel(date: Date, offsetFromToday: number): string {
  const weekdayDate = date.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
  if (offsetFromToday === 0) return `Today — ${weekdayDate}`;
  if (offsetFromToday === 1) return `Tomorrow — ${weekdayDate}`;
  return weekdayDate;
}

/** Mirrors android-app's ui/todolist/TodoListScreen.kt + TodoListViewModel.kt. */
export default function TodosPage() {
  const navigate = useNavigate();
  const { signOut } = useAuth();
  const { todos, isRefreshing, error, refresh, completeTodo, deleteTodo, patchTodo } = useTodos();
  const [showCompleted, setShowCompleted] = useState(false);

  const visible = useMemo(
    () => (showCompleted ? todos : todos.filter((t) => t.status !== 'done')),
    [todos, showCompleted],
  );

  const sections = useMemo(() => buildSections(visible), [visible]);

  return (
    <>
      <Header
        title="Structure"
        actions={
          <>
            <button className="icon-button" onClick={() => navigate('/dialog')} aria-label="Ask AI" title="Ask AI">
              💬
            </button>
            <button
              className="icon-button"
              onClick={() => setShowCompleted((v) => !v)}
              aria-label="Toggle completed todos"
              title="Toggle completed todos"
            >
              {showCompleted ? '🙈' : '👁'}
            </button>
            <button className="icon-button" onClick={() => navigate('/report')} aria-label="Completed todos report" title="Completed todos report">
              📄
            </button>
            <button className="icon-button" onClick={() => refresh()} aria-label="Refresh" title="Refresh">
              {isRefreshing ? '…' : '⟳'}
            </button>
            <button className="icon-button" onClick={signOut} aria-label="Sign out" title="Sign out">
              ⎋
            </button>
            <button className="icon-button" onClick={() => navigate('/settings')} aria-label="Settings" title="Settings">
              ⚙
            </button>
          </>
        }
      />
      <div className="main-content">
        {error && <div className="error-banner">{error}</div>}
        {visible.length === 0 ? (
          <div className="empty-state">No todos yet — tap + to add one</div>
        ) : (
          sections.map((section) => (
            <div key={section.key}>
              <div className={`section-header${section.isError ? ' error' : ''}`}>{section.label}</div>
              {section.todos.map((todo) => (
                <TodoRow
                  key={todo.id}
                  todo={todo}
                  onToggleComplete={() => completeTodo(todo.id)}
                  onDelete={() => deleteTodo(todo.id)}
                  onClick={() => navigate(`/todos/${todo.id}`)}
                  onPatch={(patch) => patchTodo(todo.id, patch)}
                />
              ))}
            </div>
          ))
        )}
      </div>
      <button className="fab" aria-label="Add todo" onClick={() => navigate('/todos/new')}>
        +
      </button>
    </>
  );
}
