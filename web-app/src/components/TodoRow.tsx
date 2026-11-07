import type { Todo } from '../model/types';
import { displayCompletedAt, displayDueDate } from '../util/dateUtils';

/** Mirrors android-app's ui/components/TodoRow.kt — checkbox, title (strikethrough when done), completed/due-date line, delete. No sync-state indicator here (this app has no offline cache — see web-app/README.md). */
export default function TodoRow({
  todo,
  onToggleComplete,
  onDelete,
  onClick,
}: {
  todo: Todo;
  onToggleComplete: () => void;
  onDelete: () => void;
  onClick: () => void;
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
        <div className="row-sub">
          {isDone && todo.completedAt ? displayCompletedAt(todo.completedAt) : todo.dueDate ? displayDueDate(todo.dueDate) : ''}
        </div>
      </div>
      <button
        className="icon-button"
        aria-label="Delete"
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
