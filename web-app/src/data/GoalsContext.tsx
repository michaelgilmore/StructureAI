import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { goalsApi } from '../api/goals';
import type { CreateGoalRequest, Goal, UpdateGoalRequest } from '../model/types';

/** Same role as TodosContext, for Goals — see that file's doc comment. */
interface GoalsContextValue {
  goals: Goal[];
  isLoading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  createGoal: (input: CreateGoalRequest) => Promise<void>;
  updateGoal: (id: string, patch: UpdateGoalRequest) => Promise<void>;
  setArchived: (id: string, archived: boolean) => Promise<void>;
  deleteGoal: (id: string) => Promise<void>;
}

const GoalsContext = createContext<GoalsContextValue | null>(null);

export function GoalsProvider({ children }: { children: ReactNode }) {
  const [goals, setGoals] = useState<Goal[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const { items } = await goalsApi.list();
      setGoals(items);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load goals');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const createGoal = useCallback(async (input: CreateGoalRequest) => {
    const goal = await goalsApi.create(input);
    setGoals((prev) => [goal, ...prev]);
  }, []);

  const updateGoal = useCallback(async (id: string, patch: UpdateGoalRequest) => {
    const goal = await goalsApi.update(id, patch);
    setGoals((prev) => prev.map((g) => (g.id === id ? goal : g)));
  }, []);

  const setArchived = useCallback(
    (id: string, archived: boolean) => updateGoal(id, { status: archived ? 'archived' : 'active' }),
    [updateGoal],
  );

  const deleteGoal = useCallback(async (id: string) => {
    await goalsApi.remove(id);
    setGoals((prev) => prev.filter((g) => g.id !== id));
  }, []);

  const value = useMemo<GoalsContextValue>(
    () => ({ goals, isLoading, error, refresh, createGoal, updateGoal, setArchived, deleteGoal }),
    [goals, isLoading, error, refresh, createGoal, updateGoal, setArchived, deleteGoal],
  );

  return <GoalsContext.Provider value={value}>{children}</GoalsContext.Provider>;
}

export function useGoals(): GoalsContextValue {
  const ctx = useContext(GoalsContext);
  if (!ctx) throw new Error('useGoals must be used within GoalsProvider');
  return ctx;
}
