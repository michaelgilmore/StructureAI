import { useEffect } from 'react';

/**
 * A small, self-dismissing confirmation banner — e.g. "Task created" after
 * RoutineRow's "Create task" action, which otherwise had no visible
 * feedback at all (the todo it creates doesn't show up anywhere on this
 * screen). Manages its own auto-dismiss timer so a caller only needs a
 * single `const [toast, setToast] = useState<string | null>(null)` and
 * `{toast && <Toast message={toast} onDismiss={() => setToast(null)} />}`
 * — no separate setTimeout to own or clean up at the call site.
 */
export default function Toast({ message, onDismiss }: { message: string; onDismiss: () => void }) {
  useEffect(() => {
    const timer = setTimeout(onDismiss, 2500);
    return () => clearTimeout(timer);
  }, [message, onDismiss]);

  return (
    <div className="toast" role="status">
      {message}
    </div>
  );
}
