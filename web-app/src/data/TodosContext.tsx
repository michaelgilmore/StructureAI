import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { todosApi } from '../api/todos';
import type { CreateTodoRequest, Todo, UpdateTodoRequest } from '../model/types';

/**
 * Single source of truth for todos within this tab session — mirrors the
 * *role* of android-app's TodoRepository (every screen reads the same
 * list, every mutation updates it once), but NOT its mechanism: there is
 * deliberately no local persistence/offline queue here (see
 * web-app/README.md's "What this app deliberately leaves out" — a browser
 * tab calls the API directly, same simplification AiRepository already
 * uses for AI screens on Android). A network failure here surfaces as an
 * error to show, not something to retry silently later.
 */
interface TodosContextValue {
  todos: Todo[];
  isLoading: boolean;
  isRefreshing: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  getTodo: (id: string) => Todo | undefined;
  createTodo: (input: CreateTodoRequest) => Promise<Todo>;
  patchTodo: (id: string, patch: UpdateTodoRequest) => Promise<void>;
  completeTodo: (id: string) => Promise<void>;
  reopenTodo: (id: string) => Promise<void>;
  deleteTodo: (id: string) => Promise<void>;
  /** Folds in a todo the AI created/returned outside the normal list fetch — mirrors TodoRepository.upsertFromServer. */
  upsertLocal: (todo: Todo) => void;
}

const TodosContext = createContext<TodosContextValue | null>(null);

export function TodosProvider({ children }: { children: ReactNode }) {
  const [todos, setTodos] = useState<Todo[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const { items } = await todosApi.list();
      setTodos(items);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load todos');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const getTodo = useCallback((id: string) => todos.find((t) => t.id === id), [todos]);

  const upsertLocal = useCallback((todo: Todo) => {
    setTodos((prev) => {
      const idx = prev.findIndex((t) => t.id === todo.id);
      if (idx === -1) return [todo, ...prev];
      const copy = prev.slice();
      copy[idx] = todo;
      return copy;
    });
  }, []);

  const createTodo = useCallback(
    async (input: CreateTodoRequest) => {
      const created = await todosApi.create(input);
      upsertLocal(created);
      return created;
    },
    [upsertLocal],
  );

  const patchTodo = useCallback(
    async (id: string, patch: UpdateTodoRequest) => {
      const response = await todosApi.update(id, patch);
      const { nextOccurrence, ...todo } = response;
      upsertLocal(todo as Todo);
      if (nextOccurrence) upsertLocal(nextOccurrence);
    },
    [upsertLocal],
  );

  const completeTodo = useCallback((id: string) => patchTodo(id, { status: 'done' }), [patchTodo]);
  const reopenTodo = useCallback((id: string) => patchTodo(id, { status: 'open' }), [patchTodo]);

  const deleteTodo = useCallback(async (id: string) => {
    await todosApi.remove(id);
    setTodos((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const value = useMemo<TodosContextValue>(
    () => ({ todos, isLoading, isRefreshing, error, refresh, getTodo, createTodo, patchTodo, completeTodo, reopenTodo, deleteTodo, upsertLocal }),
    [todos, isLoading, isRefreshing, error, refresh, getTodo, createTodo, patchTodo, completeTodo, reopenTodo, deleteTodo, upsertLocal],
  );

  return <TodosContext.Provider value={value}>{children}</TodosContext.Provider>;
}

export function useTodos(): TodosContextValue {
  const ctx = useContext(TodosContext);
  if (!ctx) throw new Error('useTodos must be used within TodosProvider');
  return ctx;
}
