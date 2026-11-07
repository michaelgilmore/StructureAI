import type { ReactNode } from 'react';

export default function Modal({ onDismiss, children }: { onDismiss: () => void; children: ReactNode }) {
  return (
    <div className="modal-backdrop" onClick={onDismiss}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>
  );
}
