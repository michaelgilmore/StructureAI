import { useNavigate } from 'react-router-dom';
import Header from '../components/Header';

/** Mirrors android-app's ui/planner/PlannerScreen.kt — launcher for the "planning" conversation (hands off to DialogPage, subjectType=planning). */
export default function PlannerPage() {
  const navigate = useNavigate();
  return (
    <>
      <Header
        title="Plan"
        actions={
          <button className="icon-button" onClick={() => navigate('/settings')} aria-label="Settings" title="Settings">
            ⚙
          </button>
        }
      />
      <div className="main-content" style={{ textAlign: 'center', paddingTop: 48 }}>
        <div style={{ fontSize: '2.5rem' }}>💬</div>
        <h2>Plan with AI</h2>
        <p style={{ color: 'var(--color-text-muted)' }}>
          Tell the AI how many days you're planning for and it'll review everything still open — including
          suggesting due-date changes for todos that are related or depend on each other.
        </p>
        <button className="btn" onClick={() => navigate('/dialog?subjectType=planning&subjectLabel=Planning')}>
          Start planning
        </button>
      </div>
    </>
  );
}
