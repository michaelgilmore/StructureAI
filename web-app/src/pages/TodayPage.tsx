import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Header from '../components/Header';
import TodoRow from '../components/TodoRow';
import { useTodos } from '../data/TodosContext';
import type { Todo } from '../model/types';
import { isBeforeToday, isSameAsToday, parseDueDate, todayIso } from '../util/dateUtils';

/**
 * Orders by `sortIndex` first (ascending), same convention as
 * android-app's PodViewModel.kt comparator — see that file's doc comment
 * and model/types.ts's doc comment on Todo.sortIndex. A todo with no
 * `sortIndex` yet always sorts after every todo that has one; ties within
 * either group fall back to whatever `fallback` says, so a section nobody
 * has ever manually reordered looks exactly like it did before this
 * feature existed (Array.prototype.sort is a stable sort, so two `0`
 * returns here preserve the original array order).
 */
function compareBySortIndex(a: Todo, b: Todo): number {
  const ai = a.sortIndex ?? null;
  const bi = b.sortIndex ?? null;
  if (ai != null && bi != null) return ai - bi;
  if (ai != null) return -1;
  if (bi != null) return 1;
  return 0;
}

/**
 * "Today" tab — mirrors android-app's ui/pod/PodScreen.kt + PodViewModel.kt:
 * every OPEN todo due today or earlier, split into Overdue / Due today. A
 * todo with no due date never appears here, same as there.
 *
 * Each section's grip handle (⠿) supports drag-and-drop reordering, via
 * the browser's native HTML5 drag-and-drop API rather than an added
 * dependency — see dropOn's doc comment for how a drop is turned into a
 * persisted order. Reordering is scoped to whichever section the drag
 * started and ended in; dragging across sections is a no-op (dropOn
 * returns early when the dragged id isn't found in the target section).
 */
export default function TodayPage() {
  const navigate = useNavigate();
  const { todos, isRefreshing, refresh, completeTodo, deleteTodo, patchTodo } = useTodos();
  const [draggingId, setDraggingId] = useState<string | null>(null);

  const { overdue, dueToday } = useMemo(() => {
    const open = todos.filter((t) => t.status === 'open');
    const overdueList = open
      .filter((t) => {
        const d = parseDueDate(t.dueDate);
        return d != null && isBeforeToday(d);
      })
      .sort((a, b) => compareBySortIndex(a, b) || (a.dueDate ?? '').localeCompare(b.dueDate ?? ''));
    const dueTodayList = open
      .filter((t) => {
        const d = parseDueDate(t.dueDate);
        return d != null && isSameAsToday(d);
      })
      .sort(compareBySortIndex);
    return { overdue: overdueList, dueToday: dueTodayList };
  }, [todos]);

  const isEmpty = overdue.length === 0 && dueToday.length === 0;

  /**
   * Called on drop with the section the drop landed in and the id of the
   * tile dropped on. Recomputes that *entire* section's order (not just
   * the two swapped rows — simpler to reason about, and cheap for a
   * handful of rows) and PATCHes every todo in it with its new `sortIndex`
   * so the order persists and syncs to android-app too. A no-op if
   * nothing actually moved, or if the drag started in a different section.
   */
  function dropOn(section: Todo[], targetId: string) {
    const draggedId = draggingId;
    setDraggingId(null);
    if (!draggedId || draggedId === targetId) return;
    const ids = section.map((t) => t.id);
    const fromIndex = ids.indexOf(draggedId);
    const toIndex = ids.indexOf(targetId);
    if (fromIndex === -1 || toIndex === -1) return;
    const reordered = ids.slice();
    reordered.splice(fromIndex, 1);
    reordered.splice(toIndex, 0, draggedId);
    reordered.forEach((id, index) => {
      const current = section.find((t) => t.id === id);
      if (current && (current.sortIndex ?? null) !== index) {
        void patchTodo(id, { sortIndex: index });
      }
    });
  }

  function renderSection(section: Todo[]) {
    return section.map((todo) => (
      <div
        key={todo.id}
        style={{ display: 'flex', alignItems: 'center', gap: 4 }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={() => dropOn(section, todo.id)}
      >
        <span
          className="icon-button"
          aria-label="Drag to reorder"
          title="Drag to reorder"
          draggable
          onDragStart={() => setDraggingId(todo.id)}
          onDragEnd={() => setDraggingId(null)}
          style={{ cursor: 'grab', touchAction: 'none' }}
        >
          ⠿
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <TodoRow
            todo={todo}
            onToggleComplete={() => completeTodo(todo.id)}
            onDelete={() => deleteTodo(todo.id)}
            onClick={() => navigate(`/todos/${todo.id}`)}
            onPatch={(patch) => patchTodo(todo.id, patch)}
            showPriority
          />
        </div>
      </div>
    ));
  }

  return (
    <>
      <Header
        title="Today"
        actions={
          <>
            <button className="icon-button" onClick={() => refresh()} aria-label="Refresh" title="Refresh">
              {isRefreshing ? '…' : '⟳'}
            </button>
            <button className="icon-button" onClick={() => navigate('/settings')} aria-label="Settings" title="Settings">
              ⚙
            </button>
          </>
        }
      />
      <div className="main-content">
        {isEmpty ? (
          <div className="empty-state">Nothing due today or overdue — you're all caught up.</div>
        ) : (
          <>
            {overdue.length > 0 && (
              <>
                <div className="section-header error">Overdue ({overdue.length})</div>
                {renderSection(overdue)}
              </>
            )}
            {dueToday.length > 0 && (
              <>
                <div className="section-header">Due today ({dueToday.length})</div>
                {renderSection(dueToday)}
              </>
            )}
          </>
        )}
      </div>
      <button
        className="fab"
        aria-label="Add todo"
        onClick={() => navigate(`/todos/new?dueDate=${encodeURIComponent(todayIso())}`)}
      >
        +
      </button>
    </>
  );
}
