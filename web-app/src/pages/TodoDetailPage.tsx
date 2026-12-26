import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import Header from '../components/Header';
import { useTodos } from '../data/TodosContext';
import type { Priority, TodoStatus } from '../model/types';
import { formatLocalInputToReminderAt, parseReminderAtToLocalInput } from '../util/dateUtils';
import { fromWireString, toWireString, FREQ_LABELS, type Freq, type RecurrenceRule } from '../util/recurrence';

const PRIORITIES: Priority[] = ['low', 'medium', 'high'];

/** Mirrors android-app's ui/tododetail/TodoDetailScreen.kt + TodoDetailViewModel.kt. */
export default function TodoDetailPage() {
  const navigate = useNavigate();
  const { id: todoId } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const { getTodo, createTodo, patchTodo } = useTodos();
  const isNew = !todoId;

  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [project, setProject] = useState('');
  const [priority, setPriority] = useState<Priority>('medium');
  const [status, setStatus] = useState<TodoStatus>('open');
  const [dueDate, setDueDate] = useState<string>(isNew ? searchParams.get('dueDate') ?? '' : '');
  const [reminderLocal, setReminderLocal] = useState('');
  const [recurrence, setRecurrence] = useState<RecurrenceRule | null>(null);
  const [isLoading, setIsLoading] = useState(!isNew);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!todoId) return;
    const existing = getTodo(todoId);
    if (existing) {
      setTitle(existing.title);
      setNotes(existing.notes ?? '');
      setProject(existing.project ?? '');
      setPriority(existing.priority);
      setStatus(existing.status);
      setDueDate(existing.dueDate ?? '');
      setReminderLocal(parseReminderAtToLocalInput(existing.reminderAt));
      setRecurrence(fromWireString(existing.recurrenceRule));
    }
    setIsLoading(false);
    // Only re-derive when the todo first becomes available (or the id changes) — not on every
    // TodosContext refresh, which would otherwise clobber in-progress edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todoId]);

  async function handleSave() {
    if (!title.trim()) return;
    setIsSaving(true);
    setError(null);
    try {
      const payload = {
        title: title.trim(),
        notes: notes.trim() || null,
        priority,
        dueDate: dueDate || null,
        reminderAt: formatLocalInputToReminderAt(reminderLocal),
        recurrenceRule: recurrence ? toWireString(recurrence) : null,
        project: project.trim() || null,
      };
      if (isNew) {
        await createTodo(payload);
      } else if (todoId) {
        await patchTodo(todoId, { ...payload, status });
      }
      navigate(-1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save');
    } finally {
      setIsSaving(false);
    }
  }

  if (isLoading) {
    return <div className="centered-spinner">Loading…</div>;
  }

  return (
    <>
      <Header
        title={isNew ? 'New todo' : 'Edit todo'}
        onBack={() => navigate(-1)}
        actions={
          <>
            {!isNew && todoId && (
              <button
                className="icon-button"
                aria-label="Ask AI about this"
                title="Ask AI about this"
                onClick={() => navigate(`/dialog?subjectType=todo&subjectId=${todoId}&subjectLabel=${encodeURIComponent(title)}`)}
              >
                💬
              </button>
            )}
            <button className="btn small" disabled={!title.trim() || isSaving} onClick={handleSave}>
              {isSaving ? 'Saving…' : 'Save'}
            </button>
          </>
        }
      />
      <div className="main-content">
        {error && <div className="error-banner">{error}</div>}

        <div className="field">
          <label htmlFor="title">Title</label>
          <input id="title" value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>

        <div className="field">
          <label htmlFor="notes">Notes</label>
          <textarea id="notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>

        <div className="field">
          <label htmlFor="project">Project (optional)</label>
          <input id="project" value={project} onChange={(e) => setProject(e.target.value)} />
        </div>

        {!isNew && (
          <div className="field">
            <label htmlFor="status">Status</label>
            <select id="status" value={status} onChange={(e) => setStatus(e.target.value as TodoStatus)}>
              <option value="open">Open</option>
              <option value="done">Done</option>
            </select>
          </div>
        )}

        <div className="field">
          <label>Priority</label>
          <div className="chip-row">
            {PRIORITIES.map((p) => (
              <button
                key={p}
                type="button"
                className={`chip ${priority === p ? 'selected' : ''}`}
                onClick={() => setPriority(p)}
              >
                {p[0].toUpperCase() + p.slice(1)}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <label htmlFor="dueDate">Due date</label>
          <input id="dueDate" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        </div>

        <div className="field">
          <label htmlFor="reminder">Reminder</label>
          <input
            id="reminder"
            type="datetime-local"
            value={reminderLocal}
            onChange={(e) => setReminderLocal(e.target.value)}
          />
        </div>

        <div className="field">
          <label>
            <input
              type="checkbox"
              checked={recurrence != null}
              onChange={(e) => setRecurrence(e.target.checked ? { freq: 'WEEKLY', interval: 1 } : null)}
            />{' '}
            Repeats
          </label>
          {recurrence && (
            <div className="row" style={{ marginTop: 6 }}>
              <span>Every</span>
              <input
                type="number"
                min={1}
                style={{ width: 64 }}
                value={recurrence.interval}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  if (n > 0) setRecurrence({ ...recurrence, interval: n });
                }}
              />
              <select
                value={recurrence.freq}
                onChange={(e) => setRecurrence({ ...recurrence, freq: e.target.value as Freq })}
              >
                {(Object.keys(FREQ_LABELS) as Freq[]).map((f) => (
                  <option key={f} value={f}>
                    {FREQ_LABELS[f]}(s)
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
