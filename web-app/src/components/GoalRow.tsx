import { useState } from 'react';
import type { Goal } from '../model/types';
import { displayDueDate } from '../util/dateUtils';
import Modal from './Modal';

/**
 * Mirrors android-app's ui/goals/GoalRow.kt — row + edit dialog for one
 * Goal, plus (web-only so far) a tag badge and a manually-set progress
 * bar — see model/types.ts's doc comments on Goal.tag/Goal.progress.
 */
export default function GoalRow({
  goal,
  onToggleArchived,
  onDelete,
  onSave,
}: {
  goal: Goal;
  onToggleArchived: () => void;
  onDelete: () => void;
  onSave: (title: string, notes: string | null, targetDate: string | null, tag: string | null, progress: number) => void;
}) {
  const [editing, setEditing] = useState(false);
  const isArchived = goal.status === 'archived';

  return (
    <>
      <div className="card" onClick={() => setEditing(true)} style={{ cursor: 'pointer' }}>
        <div className="row">
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className={`row-title ${isArchived ? 'done' : ''}`}>{goal.title}</div>
            {goal.notes && <div className="row-sub">{goal.notes}</div>}
            {goal.targetDate && <div className="row-sub">Target: {displayDueDate(goal.targetDate)}</div>}
          </div>
          {goal.tag && <span className="tag-badge">{goal.tag}</span>}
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
          <div className="progress-fill" style={{ width: `${goal.progress}%` }} />
        </div>
      </div>
      {editing && (
        <GoalEditDialog
          initialTitle={goal.title}
          initialNotes={goal.notes ?? ''}
          initialTargetDate={goal.targetDate ?? ''}
          initialTag={goal.tag ?? ''}
          initialProgress={goal.progress}
          onDismiss={() => setEditing(false)}
          onSave={(title, notes, targetDate, tag, progress) => {
            onSave(title, notes, targetDate, tag, progress);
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
  initialTag = '',
  initialProgress = 0,
  onDismiss,
  onSave,
}: {
  initialTitle: string;
  initialNotes: string;
  initialTargetDate: string;
  initialTag?: string;
  initialProgress?: number;
  onDismiss: () => void;
  onSave: (title: string, notes: string | null, targetDate: string | null, tag: string | null, progress: number) => void;
}) {
  const [title, setTitle] = useState(initialTitle);
  const [notes, setNotes] = useState(initialNotes);
  const [targetDate, setTargetDate] = useState(initialTargetDate);
  const [tag, setTag] = useState(initialTag);
  const [progress, setProgress] = useState(initialProgress);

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
      <div className="field">
        <label htmlFor="goal-tag">Tag (optional)</label>
        <input id="goal-tag" value={tag} onChange={(e) => setTag(e.target.value)} placeholder="e.g. 2027 Resolution" />
      </div>
      <div className="field">
        <label htmlFor="goal-progress">Progress: {progress}%</label>
        <input
          id="goal-progress"
          type="range"
          min={0}
          max={100}
          step={5}
          value={progress}
          onChange={(e) => setProgress(Number(e.target.value))}
        />
      </div>
      <div className="modal-actions">
        <button className="btn secondary" onClick={onDismiss}>
          Cancel
        </button>
        <button
          className="btn"
          disabled={!title.trim()}
          onClick={() => onSave(title.trim(), notes.trim() || null, targetDate || null, tag.trim() || null, progress)}
        >
          Save
        </button>
      </div>
    </Modal>
  );
}
