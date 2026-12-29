import { useState } from 'react';
import type { Routine, RoutinePeriod } from '../model/types';
import { periodLabel } from '../util/routineProgress';
import { displayTimeOfDay } from '../util/dateUtils';
import Modal from './Modal';

const PERIODS: RoutinePeriod[] = ['day', 'week', 'month'];

/**
 * Mirrors android-app's ui/goals/RoutineRow.kt — row + edit dialog for one
 * Routine, plus a progress bar and a one-tap "Create task" action.
 * [doneCount] is passed in rather than computed here (see
 * util/routineProgress.ts), same as RoutineListViewModel.doneCount being
 * passed into the Compose version.
 */
export default function RoutineRow({
  routine,
  doneCount,
  onToggleArchived,
  onDelete,
  onCreateTask,
  onSave,
}: {
  routine: Routine;
  doneCount: number;
  onToggleArchived: () => void;
  onDelete: () => void;
  onCreateTask: () => void;
  onSave: (title: string, notes: string | null, targetCount: number, period: RoutinePeriod, timeOfDay: string | null) => void;
}) {
  const [editing, setEditing] = useState(false);
  const isArchived = routine.status === 'archived';
  const progress = Math.min(1, Math.max(0, doneCount / routine.targetCount));

  return (
    <>
      <div className="card" onClick={() => setEditing(true)} style={{ cursor: 'pointer' }}>
        <div className="row">
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className={`row-title ${isArchived ? 'done' : ''}`}>{routine.title}</div>
            {routine.notes && <div className="row-sub">{routine.notes}</div>}
            <div className="row-sub">
              {doneCount} of {routine.targetCount} {periodLabel(routine.period)}
            </div>
            {routine.period === 'day' && routine.timeOfDay && <div className="row-sub">At {displayTimeOfDay(routine.timeOfDay)}</div>}
          </div>
          <button
            className="icon-button"
            aria-label="Create task"
            title="Create task"
            onClick={(e) => {
              e.stopPropagation();
              onCreateTask();
            }}
          >
            ➕
          </button>
          <button
            className="icon-button"
            aria-label={isArchived ? 'Unarchive' : 'Archive'}
            title={isArchived ? 'Unarchive' : 'Archive'}
            onClick={(e) => {
              e.stopPropagation();
              onToggleArchived();
            }}
          >
            {isArchived ? '📤' : '📥'}
          </button>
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
        <div className="progress-track">
          <div className="progress-fill" style={{ width: `${progress * 100}%` }} />
        </div>
      </div>
      {editing && (
        <RoutineEditDialog
          initialTitle={routine.title}
          initialNotes={routine.notes ?? ''}
          initialTargetCount={routine.targetCount}
          initialPeriod={routine.period}
          initialTimeOfDay={routine.timeOfDay ?? ''}
          onDismiss={() => setEditing(false)}
          onSave={(title, notes, targetCount, period, timeOfDay) => {
            onSave(title, notes, targetCount, period, timeOfDay);
            setEditing(false);
          }}
        />
      )}
    </>
  );
}

export function RoutineEditDialog({
  initialTitle,
  initialNotes,
  initialTargetCount,
  initialPeriod,
  initialTimeOfDay = '',
  onDismiss,
  onSave,
}: {
  initialTitle: string;
  initialNotes: string;
  initialTargetCount: number;
  initialPeriod: RoutinePeriod;
  initialTimeOfDay?: string;
  onDismiss: () => void;
  onSave: (title: string, notes: string | null, targetCount: number, period: RoutinePeriod, timeOfDay: string | null) => void;
}) {
  const [title, setTitle] = useState(initialTitle);
  const [notes, setNotes] = useState(initialNotes);
  const [targetCountText, setTargetCountText] = useState(String(initialTargetCount));
  const [period, setPeriod] = useState<RoutinePeriod>(initialPeriod);
  const [timeOfDay, setTimeOfDay] = useState(initialTimeOfDay);
  const targetCount = parseInt(targetCountText, 10);

  function selectPeriod(p: RoutinePeriod) {
    setPeriod(p);
    // timeOfDay only means anything for a daily routine — see
    // shared/routine-schema.ts's doc comment — so switching away from
    // 'day' clears it rather than leaving a stale, now-invisible value
    // that would silently come back if the user switches back to 'day'.
    if (p !== 'day') setTimeOfDay('');
  }

  return (
    <Modal onDismiss={onDismiss}>
      <h2>{initialTitle.trim() ? 'Edit routine' : 'Add routine'}</h2>
      <div className="field">
        <label htmlFor="routine-title">Title</label>
        <input id="routine-title" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
      </div>
      <div className="field">
        <label htmlFor="routine-notes">Notes (optional)</label>
        <textarea id="routine-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="routine-count">Times per period</label>
        <div className="row">
          <input
            id="routine-count"
            style={{ width: 70 }}
            value={targetCountText}
            onChange={(e) => setTargetCountText(e.target.value.replace(/[^0-9]/g, ''))}
          />
          <span>per</span>
          <div className="chip-row">
            {PERIODS.map((p) => (
              <button
                key={p}
                type="button"
                className={`chip ${period === p ? 'selected' : ''}`}
                onClick={() => selectPeriod(p)}
              >
                {p}
              </button>
            ))}
          </div>
        </div>
      </div>
      {period === 'day' && (
        <div className="field">
          <label htmlFor="routine-time">Time of day (optional)</label>
          <input id="routine-time" type="time" value={timeOfDay} onChange={(e) => setTimeOfDay(e.target.value)} />
        </div>
      )}
      <div className="modal-actions">
        <button className="btn secondary" onClick={onDismiss}>
          Cancel
        </button>
        <button
          className="btn"
          disabled={!title.trim() || !(targetCount > 0)}
          onClick={() => onSave(title.trim(), notes.trim() || null, targetCount, period, period === 'day' ? timeOfDay || null : null)}
        >
          Save
        </button>
      </div>
    </Modal>
  );
}
