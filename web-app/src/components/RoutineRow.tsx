import { useState } from 'react';
import type { Routine, RoutinePeriod } from '../model/types';
import { periodLabel } from '../util/routineProgress';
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
  onSave: (title: string, notes: string | null, targetCount: number, period: RoutinePeriod) => void;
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
          onDismiss={() => setEditing(false)}
          onSave={(title, notes, targetCount, period) => {
            onSave(title, notes, targetCount, period);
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
  onDismiss,
  onSave,
}: {
  initialTitle: string;
  initialNotes: string;
  initialTargetCount: number;
  initialPeriod: RoutinePeriod;
  onDismiss: () => void;
  onSave: (title: string, notes: string | null, targetCount: number, period: RoutinePeriod) => void;
}) {
  const [title, setTitle] = useState(initialTitle);
  const [notes, setNotes] = useState(initialNotes);
  const [targetCountText, setTargetCountText] = useState(String(initialTargetCount));
  const [period, setPeriod] = useState<RoutinePeriod>(initialPeriod);
  const targetCount = parseInt(targetCountText, 10);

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
                onClick={() => setPeriod(p)}
              >
                {p}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="modal-actions">
        <button className="btn secondary" onClick={onDismiss}>
          Cancel
        </button>
        <button
          className="btn"
          disabled={!title.trim() || !(targetCount > 0)}
          onClick={() => onSave(title.trim(), notes.trim() || null, targetCount, period)}
        >
          Save
        </button>
      </div>
    </Modal>
  );
}
