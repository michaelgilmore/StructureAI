import { useState } from 'react';
import type { Goal } from '../model/types';
import { displayDueDate } from '../util/dateUtils';
import Modal from './Modal';

/** Mirrors android-app's ui/goals/GoalRow.kt — row + edit dialog for one Goal. */
export default function GoalRow({
  goal,
  onToggleArchived,
  onDelete,
  onSave,
}: {
  goal: Goal;
  onToggleArchived: () => void;
  onDelete: () => void;
  onSave: (title: string, notes: string | null, targetDate: string | null) => void;
}) {
  const [editing, setEditing] = useState(false);
  const isArchived = goal.status === 'archived';

  return (
    <>
      <div className="card row" onClick={() => setEditing(true)} style={{ cursor: 'pointer' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className={`row-title ${isArchived ? 'done' : ''}`}>{goal.title}</div>
          {goal.notes && <div className="row-sub">{goal.notes}</div>}
          {goal.targetDate && <div className="row-sub">Target: {displayDueDate(goal.targetDate)}</div>}
        </div>
        <button
          className="icon-button"
          aria-label={isArchived ? 'Unarchive' : 'Archive'}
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
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
        >
          🗑
        </button>
      </div>
      {editing && (
        <GoalEditDialog
          initialTitle={goal.title}
          initialNotes={goal.notes ?? ''}
          initialTargetDate={goal.targetDate ?? ''}
          onDismiss={() => setEditing(false)}
          onSave={(title, notes, targetDate) => {
            onSave(title, notes, targetDate);
            setEditing(false);
          }}
        />
      )}
    </>
  );
}

export function GoalEditDialog({
  initialTitle,
  initialNotes,
  initialTargetDate,
  onDismiss,
  onSave,
}: {
  initialTitle: string;
  initialNotes: string;
  initialTargetDate: string;
  onDismiss: () => void;
  onSave: (title: string, notes: string | null, targetDate: string | null) => void;
}) {
  const [title, setTitle] = useState(initialTitle);
  const [notes, setNotes] = useState(initialNotes);
  const [targetDate, setTargetDate] = useState(initialTargetDate);

  return (
    <Modal onDismiss={onDismiss}>
      <h2>{initialTitle.trim() ? 'Edit goal' : 'Add goal'}</h2>
      <div className="field">
        <label htmlFor="goal-title">Title</label>
        <input id="goal-title" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
      </div>
      <div className="field">
        <label htmlFor="goal-notes">Notes (optional)</label>
        <textarea id="goal-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="goal-target">Target date</label>
        <input id="goal-target" type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
      </div>
      <div className="modal-actions">
        <button className="btn secondary" onClick={onDismiss}>
          Cancel
        </button>
        <button
          className="btn"
          disabled={!title.trim()}
          onClick={() => onSave(title.trim(), notes.trim() || null, targetDate || null)}
        >
          Save
        </button>
      </div>
    </Modal>
  );
}
