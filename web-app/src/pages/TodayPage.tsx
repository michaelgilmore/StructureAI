import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import Header from '../components/Header';
import TodoRow from '../components/TodoRow';
import { useTodos } from '../data/TodosContext';
import { isBeforeToday, isSameAsToday, parseDueDate, todayIso } from '../util/dateUtils';

/**
 * "Today" tab — mirrors android-app's ui/pod/PodScreen.kt + PodViewModel.kt:
 * every OPEN todo due today or earlier, split into Overdue / Due today. A
 * todo with no due date never appears here, same as there.
 */
export default function TodayPage() {
  const navigate = useNavigate();
  const { todos, isRefreshing, refresh, completeTodo, deleteTodo } = useTodos();

  const { overdue, dueToday } = useMemo(() => {
    const open = todos.filter((t) => t.status === 'open');
    const overdueList = open
      .filter((t) => {
        const d = parseDueDate(t.dueDate);
        return d != null && isBeforeToday(d);
      })
      .sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? ''));
    const dueTodayList = open.filter((t) => {
      const d = parseDueDate(t.dueDate);
      return d != null && isSameAsToday(d);
    });
    return { overdue: overdueList, dueToday: dueTodayList };
  }, [todos]);

  const isEmpty = overdue.length === 0 && dueToday.length === 0;

  return (
    <>
      <Header
        title="Today"
        actions={
          <>
            <button className="icon-button" onClick={() => refresh()} aria-label="Refresh">
              {isRefreshing ? '…' : '⟳'}
            </button>
            <button className="icon-button" onClick={() => navigate('/settings')} aria-label="Settings">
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
                {overdue.map((todo) => (
                  <TodoRow
                    key={todo.id}
                    todo={todo}
                    onToggleComplete={() => completeTodo(todo.id)}
                    onDelete={() => deleteTodo(todo.id)}
                    onClick={() => navigate(`/todos/${todo.id}`)}
                    showPriority
                  />
                ))}
              </>
            )}
            {dueToday.length > 0 && (
              <>
                <div className="section-header">Due today ({dueToday.length})</div>
                {dueToday.map((todo) => (
                  <TodoRow
                    key={todo.id}
                    todo={todo}
                    onToggleComplete={() => completeTodo(todo.id)}
                    onDelete={() => deleteTodo(todo.id)}
                    onClick={() => navigate(`/todos/${todo.id}`)}
                    showPriority
                  />
                ))}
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

