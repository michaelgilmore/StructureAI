import { useNavigate } from 'react-router-dom';
import Header from '../components/Header';
import { useAuth } from '../auth/AuthContext';

/**
 * Mirrors android-app's ui/settings/SettingsScreen.kt. The voice-launch
 * switch and the Home/Telegram (Phase 3) rows are mobile/voice-specific
 * and out of scope here — see web-app/README.md's "What this app
 * deliberately leaves out". AI mode stays Cloud-only, same reason as the
 * Android app's disabled chips: nothing reachable from either UI can send
 * mode:"home" until Phase 3's Telegram bridge exists server-side.
 */
export default function SettingsPage() {
  const navigate = useNavigate();
  const { username, signOut } = useAuth();

  return (
    <>
      <Header title="Settings" onBack={() => navigate(-1)} />
      <div className="main-content">
        <div className="section-header">Account</div>
        <div className="card">
          <div className="row-title">{username ?? 'Signed in'}</div>
        </div>
        <button className="btn secondary" onClick={signOut} style={{ marginBottom: 16 }}>
          Sign out
        </button>

        <div className="section-header">AI mode</div>
        <div className="chip-row">
          <span className="chip selected disabled">Cloud</span>
          <span className="chip disabled">Home</span>
        </div>
        <p className="row-sub" style={{ marginTop: 8 }}>
          Cloud mode only for now — Home mode (your own Ollama, reached over Telegram) arrives in Phase 3.
        </p>

        <div className="section-header">About</div>
        <div className="card">
          <div className="row-title">Structure</div>
          <div className="row-sub">Web app</div>
          <div className="row-sub">Version {__APP_VERSION__}</div>
        </div>
      </div>
    </>
  );
}
