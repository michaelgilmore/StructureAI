import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Header from '../components/Header';
import GoalRow, { GoalEditDialog } from '../components/GoalRow';
import RoutineRow, { RoutineEditDialog } from '../components/RoutineRow';
import { useGoals } from '../data/GoalsContext';
import { useRoutines } from '../data/RoutinesContext';
import { useTodos } from '../data/TodosContext';
import { routineDoneCount } from '../util/routineProgress';
import { todayIso } from '../util/dateUtils';
import type { RoutinePeriod } from '../model/types';

type Tab = 'goals' | 'routines';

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

  const visibleGoals = useMemo(() => (showArchived ? goals : goals.filter((g) => g.status !== 'archived')), [goals, showArchived]);
  const visibleRoutines = useMemo(
    () => (showArchived ? routines : routines.filter((r) => r.status !== 'archived')),
    [routines, showArchived],
  );

  function handleCreateTaskForRoutine(routineId: string, title: string) {
    createTodo({ title, dueDate: todayIso(), routineId });
  }

  return (
    <>
      <Header
        title="Goals & Routines"
        actions={
          <>
            <button className="icon-button" onClick={() => setShowArchived((v) => !v)} aria-label="Toggle archived">
              {showArchived ? '🙈' : '👁'}
            </button>
            <button className="icon-button" onClick={() => (tab === 'goals' ? refreshGoals() : refreshRoutines())} aria-label="Refresh">
              ⟳
            </button>
            <button className="icon-button" onClick={() => navigate('/settings')} aria-label="Settings">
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
          visibleGoals.length === 0 ? (
            <div className="empty-state">No goals yet — tap + to add one</div>
          ) : (
            visibleGoals.map((goal) => (
              <GoalRow
                key={goal.id}
                goal={goal}
                onToggleArchived={() => setGoalArchived(goal.id, goal.status !== 'archived')}
                onDelete={() => deleteGoal(goal.id)}
                onSave={(title, notes, targetDate) => updateGoal(goal.id, { title, notes, targetDate })}
              />
            ))
          )
        ) : visibleRoutines.length === 0 ? (
          <div className="empty-state">No routines yet — tap + to add one</div>
        ) : (
          visibleRoutines.map((routine) => (
            <RoutineRow
              key={routine.id}
              routine={routine}
              doneCount={routineDoneCount(routine, todos)}
              onToggleArchived={() => setRoutineArchived(routine.id, routine.status !== 'archived')}
              onDelete={() => deleteRoutine(routine.id)}
              onCreateTask={() => handleCreateTaskForRoutine(routine.id, routine.title)}
              onSave={(title, notes, targetCount, period) => updateRoutine(routine.id, { title, notes, targetCount, period })}
            />
          ))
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
          onSave={(title, notes, targetDate) => {
            createGoal({ title, notes, targetDate });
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
          onSave={(title, notes, targetCount, period) => {
            createRoutine({ title, notes, targetCount, period });
            setShowAddDialog(false);
          }}
        />
      )}
    </>
  );
}
