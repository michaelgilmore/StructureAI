import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { routinesApi } from '../api/routines';
import type { CreateRoutineRequest, Routine, UpdateRoutineRequest } from '../model/types';

/** Same role as TodosContext, for Routines — see that file's doc comment. */
interface RoutinesContextValue {
  routines: Routine[];
  isLoading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  createRoutine: (input: CreateRoutineRequest) => Promise<void>;
  updateRoutine: (id: string, patch: UpdateRoutineRequest) => Promise<void>;
  setArchived: (id: string, archived: boolean) => Promise<void>;
  deleteRoutine: (id: string) => Promise<void>;
}

const RoutinesContext = createContext<RoutinesContextValue | null>(null);

export function RoutinesProvider({ children }: { children: ReactNode }) {
  const [routines, setRoutines] = useState<Routine[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const { items } = await routinesApi.list();
      setRoutines(items);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load routines');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const createRoutine = useCallback(async (input: CreateRoutineRequest) => {
    const routine = await routinesApi.create(input);
    setRoutines((prev) => [routine, ...prev]);
  }, []);

  const updateRoutine = useCallback(async (id: string, patch: UpdateRoutineRequest) => {
    const routine = await routinesApi.update(id, patch);
    setRoutines((prev) => prev.map((r) => (r.id === id ? routine : r)));
  }, []);

  const setArchived = useCallback(
    (id: string, archived: boolean) => updateRoutine(id, { status: archived ? 'archived' : 'active' }),
    [updateRoutine],
  );

  const deleteRoutine = useCallback(async (id: string) => {
    await routinesApi.remove(id);
    setRoutines((prev) => prev.filter((r) => r.id !== id));
  }, []);

  const value = useMemo<RoutinesContextValue>(
    () => ({ routines, isLoading, error, refresh, createRoutine, updateRoutine, setArchived, deleteRoutine }),
    [routines, isLoading, error, refresh, createRoutine, updateRoutine, setArchived, deleteRoutine],
  );

  return <RoutinesContext.Provider value={value}>{children}</RoutinesContext.Provider>;
}

export function useRoutines(): RoutinesContextValue {
  const ctx = useContext(RoutinesContext);
  if (!ctx) throw new Error('useRoutines must be used within RoutinesProvider');
  return ctx;
}
