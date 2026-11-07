import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Header from '../components/Header';
import TodoRow from '../components/TodoRow';
import { useTodos } from '../data/TodosContext';
import { useAuth } from '../auth/AuthContext';

/** Mirrors android-app's ui/todolist/TodoListScreen.kt + TodoListViewModel.kt. */
export default function TodosPage() {
  const navigate = useNavigate();
  const { signOut } = useAuth();
  const { todos, isRefreshing, error, refresh, completeTodo, deleteTodo } = useTodos();
  const [showCompleted, setShowCompleted] = useState(false);

  const visible = useMemo(
    () => (showCompleted ? todos : todos.filter((t) => t.status !== 'done')),
    [todos, showCompleted],
  );

  return (
    <>
      <Header
        title="Structure"
        actions={
          <>
            <button className="icon-button" onClick={() => navigate('/dialog')} aria-label="Ask AI">
              💬
            </button>
            <button className="icon-button" onClick={() => setShowCompleted((v) => !v)} aria-label="Toggle completed todos">
              {showCompleted ? '🙈' : '👁'}
            </button>
            <button className="icon-button" onClick={() => navigate('/report')} aria-label="Completed todos report">
              📄
            </button>
            <button className="icon-button" onClick={() => refresh()} aria-label="Refresh">
              {isRefreshing ? '…' : '⟳'}
            </button>
            <button className="icon-button" onClick={signOut} aria-label="Sign out">
              ⎋
            </button>
            <button className="icon-button" onClick={() => navigate('/settings')} aria-label="Settings">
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
          visible.map((todo) => (
            <TodoRow
              key={todo.id}
              todo={todo}
              onToggleComplete={() => completeTodo(todo.id)}
              onDelete={() => deleteTodo(todo.id)}
              onClick={() => navigate(`/todos/${todo.id}`)}
            />
          ))
        )}
      </div>
      <button className="fab" aria-label="Add todo" onClick={() => navigate('/todos/new')}>
        +
      </button>
    </>
  );
}
