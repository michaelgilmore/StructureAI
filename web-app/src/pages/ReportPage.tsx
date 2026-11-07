import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Header from '../components/Header';
import { useTodos } from '../data/TodosContext';
import { displayDueDate, parseCompletedAtToLocalDate, todayIso } from '../util/dateUtils';

function firstOfMonthIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}

/**
 * Mirrors android-app's ui/report/ReportScreen.kt's intent (a date-range
 * report of completed todos) but not its mechanism: there's no local Room
 * cache or on-device PDF generator here, so this filters the live
 * `/todos` list by completedAt and offers the browser's own
 * print-to-PDF (window.print()) for a shareable copy instead of building
 * a PDF file directly — see web-app/README.md's "What this app
 * deliberately leaves out".
 */
export default function ReportPage() {
  const navigate = useNavigate();
  const { todos } = useTodos();
  const [from, setFrom] = useState(firstOfMonthIso());
  const [to, setTo] = useState(todayIso());

  const rangeValid = from <= to;

  const completed = useMemo(() => {
    if (!rangeValid) return [];
    return todos
      .filter((t) => t.status === 'done' && t.completedAt)
      .filter((t) => {
        const d = parseCompletedAtToLocalDate(t.completedAt);
        if (!d) return false;
        const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        return iso >= from && iso <= to;
      })
      .sort((a, b) => (a.completedAt ?? '').localeCompare(b.completedAt ?? ''));
  }, [todos, from, to, rangeValid]);

  return (
    <>
      <Header title="Completed todos report" onBack={() => navigate(-1)} />
      <div className="main-content">
        <p className="no-print">Choose a date range — the list below shows every todo completed in it.</p>
        <div className="field no-print">
          <label htmlFor="from">From</label>
          <input id="from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div className="field no-print">
          <label htmlFor="to">To</label>
          <input id="to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
        {!rangeValid && <div className="error-banner no-print">"From" must be on or before "To".</div>}

        <p className="no-print">
          {completed.length === 0
            ? 'No todos were completed in this range.'
            : completed.length === 1
              ? '1 todo completed in this range.'
              : `${completed.length} todos completed in this range.`}
        </p>

        {completed.length > 0 && (
          <button className="btn no-print" onClick={() => window.print()} style={{ marginBottom: 16 }}>
            Print / Save as PDF
          </button>
        )}

        <div className="report-list">
          <h2>Completed todos: {from} to {to}</h2>
          {completed.map((todo) => (
            <div key={todo.id} className="card">
              <div className="row-title">{todo.title}</div>
              <div className="row-sub">Completed {displayDueDate(todo.completedAt?.slice(0, 10))}</div>
              {todo.notes && <div className="row-sub">{todo.notes}</div>}
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
