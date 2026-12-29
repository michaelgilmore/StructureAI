import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Header from '../components/Header';
import GoalRow, { GoalEditDialog } from '../components/GoalRow';
import RoutineRow, { RoutineEditDialog } from '../components/RoutineRow';
import Toast from '../components/Toast';
import { useGoals } from '../data/GoalsContext';
import { useRoutines } from '../data/RoutinesContext';
import { useTodos } from '../data/TodosContext';
import { routineDoneCount } from '../util/routineProgress';
import { todayIso } from '../util/dateUtils';
import type { RoutinePeriod } from '../model/types';

type Tab = 'goals' | 'routines';

const PERIODS: RoutinePeriod[] = ['day', 'week', 'month'];
const PERIOD_FILTER_LABELS: Record<RoutinePeriod, string> = { day: 'Daily', week: 'Weekly', month: 'Monthly' };

/** Mirrors android-app's ui/goals/GoalsAndRoutinesScreen.kt — segmented Goals/Routines tabs in one screen. */
export default function GoalsRoutinesPage() {
  const navigate = useNavigate();
  const { goals, refresh: refreshGoals, createGoal, updateGoal, setArchived: setGoalArchived, deleteGoal } = useGoals();
  const {
    routines,
    refresh: refreshRoutines,
    createRoutine,
    updateRoutine,
    setArchived: setRoutineArchived,
    deleteRoutine,
  } = useRoutines();
  const { todos, createTodo } = useTodos();

  const [tab, setTab] = useState<Tab>('goals');
  const [showArchived, setShowArchived] = useState(false);
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [selectedPeriod, setSelectedPeriod] = useState<RoutinePeriod | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const visibleGoals = useMemo(() => (showArchived ? goals : goals.filter((g) => g.status !== 'archived')), [goals, showArchived]);
  const visibleRoutines = useMemo(
    () => (showArchived ? routines : routines.filter((r) => r.status !== 'archived')),
    [routines, showArchived],
  );
  const routinesToShow = useMemo(
    () => (selectedPeriod ? visibleRoutines.filter((r) => r.period === selectedPeriod) : visibleRoutines),
    [visibleRoutines, selectedPeriod],
  );

  // Distinct tags among what's already visible (respects the archived
  // toggle) — only tags actually in use show up as filter chips, and the
  // filter never hides a tag the current goal list doesn't have anyway.
  const availableTags = useMemo(
    () => Array.from(new Set(visibleGoals.map((g) => g.tag).filter((t): t is string => !!t))).sort(),
    [visibleGoals],
  );
  const goalsToShow = useMemo(
    () => (selectedTag ? visibleGoals.filter((g) => g.tag === selectedTag) : visibleGoals),
    [visibleGoals, selectedTag],
  );

  async function handleCreateTaskForRoutine(routineId: string, title: string) {
    try {
      await createTodo({ title, dueDate: todayIso(), routineId });
      setToast('Task created');
    } catch {
      setToast("Couldn't create task");
    }
  }

  return (
    <>
      <Header
        title="Goals & Routines"
        actions={
          <>
            <button className="icon-button" onClick={() => setShowArchived((v) => !v)} aria-label="Toggle archived" title="Toggle archived">
              {showArchived ? '🙈' : '👁'}
            </button>
            <button
              className="icon-button"
              onClick={() => (tab === 'goals' ? refreshGoals() : refreshRoutines())}
              aria-label="Refresh"
              title="Refresh"
            >
              ⟳
            </button>
            <button className="icon-button" onClick={() => navigate('/settings')} aria-label="Settings" title="Settings">
              ⚙
            </button>
          </>
        }
      />
      <div className="main-content">
        <div className="tab-row">
          <button className={tab === 'goals' ? 'active' : ''} onClick={() => setTab('goals')}>
            Goals
          </button>
          <button className={tab === 'routines' ? 'active' : ''} onClick={() => setTab('routines')}>
            Routines
          </button>
        </div>

        {tab === 'goals' ? (
          <>
            {availableTags.length > 0 && (
              <div className="chip-row" style={{ marginBottom: 12 }}>
                <button type="button" className={`chip ${selectedTag === null ? 'selected' : ''}`} onClick={() => setSelectedTag(null)}>
                  All
                </button>
                {availableTags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    className={`chip ${selectedTag === tag ? 'selected' : ''}`}
                    onClick={() => setSelectedTag(tag)}
                  >
                    {tag}
                  </button>
                ))}
              </div>
            )}
            {goalsToShow.length === 0 ? (
              <div className="empty-state">
                {visibleGoals.length === 0 ? 'No goals yet — tap + to add one' : 'No goals with this tag'}
              </div>
            ) : (
              goalsToShow.map((goal) => (
                <GoalRow
                  key={goal.id}
                  goal={goal}
                  onToggleArchived={() => setGoalArchived(goal.id, goal.status !== 'archived')}
                  onDelete={() => deleteGoal(goal.id)}
                  onSave={(title, notes, targetDate, tag, progress) => updateGoal(goal.id, { title, notes, targetDate, tag, progress })}
                />
              ))
            )}
          </>
        ) : (
          <>
            <div className="chip-row" style={{ marginBottom: 12 }}>
              <button type="button" className={`chip ${selectedPeriod === null ? 'selected' : ''}`} onClick={() => setSelectedPeriod(null)}>
                All
              </button>
              {PERIODS.map((period) => (
                <button
                  key={period}
                  type="button"
                  className={`chip ${selectedPeriod === period ? 'selected' : ''}`}
                  onClick={() => setSelectedPeriod(period)}
                >
                  {PERIOD_FILTER_LABELS[period]}
                </button>
              ))}
            </div>
            {routinesToShow.length === 0 ? (
              <div className="empty-state">
                {visibleRoutines.length === 0 ? 'No routines yet — tap + to add one' : 'No routines in this period'}
              </div>
            ) : (
              routinesToShow.map((routine) => (
                <RoutineRow
                  key={routine.id}
                  routine={routine}
                  doneCount={routineDoneCount(routine, todos)}
                  onToggleArchived={() => setRoutineArchived(routine.id, routine.status !== 'archived')}
                  onDelete={() => deleteRoutine(routine.id)}
                  onCreateTask={() => handleCreateTaskForRoutine(routine.id, routine.title)}
                  onSave={(title, notes, targetCount, period, timeOfDay) =>
                    updateRoutine(routine.id, { title, notes, targetCount, period, timeOfDay })
                  }
                />
              ))
            )}
          </>
        )}
      </div>

      <button className="fab" aria-label={tab === 'goals' ? 'Add goal' : 'Add routine'} onClick={() => setShowAddDialog(true)}>
        +
      </button>

      {showAddDialog && tab === 'goals' && (
        <GoalEditDialog
          initialTitle=""
          initialNotes=""
          initialTargetDate=""
          onDismiss={() => setShowAddDialog(false)}
          onSave={(title, notes, targetDate, tag, progress) => {
            createGoal({ title, notes, targetDate, tag, progress });
            setShowAddDialog(false);
          }}
        />
      )}
      {showAddDialog && tab === 'routines' && (
        <RoutineEditDialog
          initialTitle=""
          initialNotes=""
          initialTargetCount={1}
          initialPeriod={'week' as RoutinePeriod}
          onDismiss={() => setShowAddDialog(false)}
          onSave={(title, notes, targetCount, period, timeOfDay) => {
            createRoutine({ title, notes, targetCount, period, timeOfDay });
            setShowAddDialog(false);
          }}
        />
      )}
      {toast && <Toast message={toast} onDismiss={() => setToast(null)} />}
    </>
  );
}
