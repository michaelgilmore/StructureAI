import type { ReactNode } from 'react';

export default function Header({ title, actions, onBack }: { title: string; actions?: ReactNode; onBack?: () => void }) {
  return (
    <div className="topbar">
      {onBack && (
        <button className="icon-button" onClick={onBack} aria-label="Back" title="Back">
          ←
        </button>
      )}
      <h1>{title}</h1>
      {actions}
    </div>
  );
}
