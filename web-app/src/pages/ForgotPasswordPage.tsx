import { useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthContext';

/**
 * Two steps in one page, switched on `codeSent`: enter a username and
 * request a code, then enter the code plus a new password. Mirrors
 * android-app's ui/login/ForgotPasswordScreen.kt. `onBack` returns to
 * LoginPage at any point — App.tsx holds this as local state, not a route,
 * same reason LoginPage itself isn't one (the whole <Routes> tree below
 * only mounts once signed in).
 */
export default function ForgotPasswordPage({ onBack }: { onBack: () => void }) {
  const { beginForgotPassword, confirmForgotPassword } = useAuth();

  const [username, setUsername] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [isComplete, setIsComplete] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleRequestCode(e: FormEvent) {
    e.preventDefault();
    if (!username.trim()) return;
    setIsSubmitting(true);
    setError(null);
    try {
      await beginForgotPassword(username.trim());
      setCodeSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start password reset');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleConfirm(e: FormEvent) {
    e.preventDefault();
    if (!code.trim() || !newPassword) return;
    setIsSubmitting(true);
    setError(null);
    try {
      await confirmForgotPassword(username.trim(), code.trim(), newPassword);
      setIsComplete(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reset password — check the code and try again');
    } finally {
      setIsSubmitting(false);
    }
  }

  if (isComplete) {
    return (
      <div className="login-wrap">
        <div className="login-card">
          <h1>Structure</h1>
          <p>Your password has been reset. Sign in with your new password.</p>
          <button className="btn" type="button" onClick={onBack} style={{ width: '100%' }}>
            Back to sign in
          </button>
        </div>
      </div>
    );
  }

  if (codeSent) {
    return (
      <div className="login-wrap">
        <form className="login-card" onSubmit={handleConfirm}>
          <h1>Structure</h1>
          <p>We sent a reset code to your email. Enter it below along with your new password.</p>
          {error && <div className="error-banner">{error}</div>}
          <div className="field">
            <label htmlFor="code">Reset code</label>
            <input
              id="code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              autoComplete="one-time-code"
              disabled={isSubmitting}
            />
          </div>
          <div className="field">
            <label htmlFor="newPassword">New password</label>
            <input
              id="newPassword"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              autoComplete="new-password"
              disabled={isSubmitting}
            />
          </div>
          <button className="btn" type="submit" disabled={isSubmitting || !code.trim() || !newPassword} style={{ width: '100%' }}>
            {isSubmitting ? 'Resetting…' : 'Reset password'}
          </button>
          <button type="button" className="link-button" onClick={onBack}>
            Back to sign in
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="login-wrap">
      <form className="login-card" onSubmit={handleRequestCode}>
        <h1>Structure</h1>
        <p>Enter your username and we'll email you a reset code.</p>
        {error && <div className="error-banner">{error}</div>}
        <div className="field">
          <label htmlFor="username">Username or email</label>
          <input
            id="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
            disabled={isSubmitting}
          />
        </div>
        <button className="btn" type="submit" disabled={isSubmitting || !username.trim()} style={{ width: '100%' }}>
          {isSubmitting ? 'Sending…' : 'Send reset code'}
        </button>
        <button type="button" className="link-button" onClick={onBack}>
          Back to sign in
        </button>
      </form>
    </div>
  );
}
