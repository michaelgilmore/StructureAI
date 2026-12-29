import { useState } from 'react';
import type { Todo } from '../model/types';
import { displayCompletedAt, displayDueDate } from '../util/dateUtils';

const PRIORITIES: Todo['priority'][] = ['low', 'medium', 'high'];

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

type EditingField = 'priority' | 'dueDate' | null;

/**
 * Mirrors android-app's ui/components/TodoRow.kt — checkbox, title
 * (strikethrough when done), completed/due-date line, delete. No
 * sync-state indicator here (this app has no offline cache — see
 * web-app/README.md).
 *
 * The priority label (when [showPriority]) and the due-date text (when
 * the todo isn't done — a done todo shows its completedAt instead, which
 * isn't editable here) are each clickable in place: clicking swaps that
 * one piece of text for a native `<select>`/`<input type="date">`, and
 * choosing a value calls [onPatch] immediately and collapses back to
 * text — no separate save step, no dialog. Both TodayPage.tsx and
 * TodosPage.tsx read from the same reactive `todos` array (TodosContext),
 * so a due-date change here re-sorts/re-buckets the todo into the right
 * section the moment [onPatch] resolves — nothing extra is needed to
 * make it "move".
 */
export default function TodoRow({
  todo,
  onToggleComplete,
  onDelete,
  onClick,
  onPatch,
  showPriority = false,
}: {
  todo: Todo;
  onToggleComplete: () => void;
  onDelete: () => void;
  onClick: () => void;
  /** Applies an inline edit from the priority or due-date mini-editors below. */
  onPatch: (patch: { priority?: Todo['priority']; dueDate?: string | null }) => void;
  showPriority?: boolean;
}) {
  const [editingField, setEditingField] = useState<EditingField>(null);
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
          {showPriority &&
            (editingField === 'priority' ? (
              <select
                autoFocus
                value={todo.priority}
                style={{ fontSize: '0.8rem' }}
                onClick={(e) => e.stopPropagation()}
                onBlur={() => setEditingField(null)}
                onChange={(e) => {
                  onPatch({ priority: e.target.value as Todo['priority'] });
                  setEditingField(null);
                }}
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {priorityLabel(p)}
                  </option>
                ))}
              </select>
            ) : (
              <span
                style={{ color: priorityColor(todo.priority), cursor: 'pointer' }}
                title="Click to change priority"
                onClick={(e) => {
                  e.stopPropagation();
                  setEditingField('priority');
                }}
              >
                {priorityLabel(todo.priority)}
              </span>
            ))}
          {isDone ? (
            <span>{todo.completedAt ? displayCompletedAt(todo.completedAt) : ''}</span>
          ) : editingField === 'dueDate' ? (
            <input
              type="date"
              autoFocus
              value={todo.dueDate ?? ''}
              style={{ fontSize: '0.8rem' }}
              onClick={(e) => e.stopPropagation()}
              onBlur={() => setEditingField(null)}
              onChange={(e) => {
                onPatch({ dueDate: e.target.value || null });
                setEditingField(null);
              }}
            />
          ) : (
            <span
              style={{ cursor: 'pointer' }}
              title="Click to change due date"
              onClick={(e) => {
                e.stopPropagation();
                setEditingField('dueDate');
              }}
            >
              {displayDueDate(todo.dueDate)}
            </span>
          )}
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
