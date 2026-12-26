import type { Todo } from '../model/types';
import { displayCompletedAt, displayDueDate } from '../util/dateUtils';

/** "High"/"Medium"/"Low" — same capitalization convention as TodoDetailPage.tsx's priority chips. */
function priorityLabel(priority: Todo['priority']): string {
  return priority[0].toUpperCase() + priority.slice(1);
}

/**
 * High stands out the same way TodayPage's "Overdue" section header
 * already does (both "needs attention" signals); Low isn't set at all
 * here, so it just inherits .row-sub's own muted color — Medium gets the
 * normal text color so it doesn't read as de-emphasized the way the
 * default due-date text would. Mirrors android-app's TodoRow.kt mapping
 * (error/onSurface/onSurfaceVariant).
 */
function priorityColor(priority: Todo['priority']): string | undefined {
  if (priority === 'high') return 'var(--color-error)';
  if (priority === 'medium') return 'var(--color-text)';
  return undefined;
}

/** Mirrors android-app's ui/components/TodoRow.kt — checkbox, title (strikethrough when done), completed/due-date line, delete. No sync-state indicator here (this app has no offline cache — see web-app/README.md). */
export default function TodoRow({
  todo,
  onToggleComplete,
  onDelete,
  onClick,
  showPriority = false,
}: {
  todo: Todo;
  onToggleComplete: () => void;
  onDelete: () => void;
  onClick: () => void;
  /** Defaults to false (TodosPage's plain list doesn't show it) — TodayPage passes true, same reasoning as TodoRow.kt's showPriority doc comment. */
  showPriority?: boolean;
}) {
  const isDone = todo.status === 'done';
  return (
    <div className="card row" style={{ cursor: 'pointer' }}>
      <input
        type="checkbox"
        checked={isDone}
        onChange={(e) => {
          e.stopPropagation();
          onToggleComplete();
        }}
        onClick={(e) => e.stopPropagation()}
      />
      <div style={{ flex: 1, minWidth: 0 }} onClick={onClick}>
        <div className={`row-title ${isDone ? 'done' : ''}`}>{todo.title}</div>
        <div className="row-sub" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          {showPriority && <span style={{ color: priorityColor(todo.priority) }}>{priorityLabel(todo.priority)}</span>}
          <span>
            {isDone && todo.completedAt ? displayCompletedAt(todo.completedAt) : todo.dueDate ? displayDueDate(todo.dueDate) : ''}
          </span>
        </div>
      </div>
      <button
        className="icon-button"
        aria-label="Delete"
        title="Delete"
        onClick={(e) => {
          e.stopPropagation();
          onDelete();
        }}
      >
        🗑
      </button>
    </div>
  );
}
