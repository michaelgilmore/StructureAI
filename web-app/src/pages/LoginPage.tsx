import { useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthContext';

/** Mirrors android-app's ui/login/LoginScreen.kt. Self-sign-up is off server-side (see auth-stack.ts) — this only ever signs in to an account already created via admin-create-user. */
export default function LoginPage({ onForgotPassword }: { onForgotPassword: () => void }) {
  const { signIn } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!username.trim() || !password) return;
    setIsSubmitting(true);
    setError(null);
    try {
      await signIn(username.trim(), password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="login-wrap">
      <form className="login-card" onSubmit={handleSubmit}>
        <h1>Structure</h1>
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
        <div className="field">
          <label htmlFor="password">Password</label>
          <input
            id="password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            disabled={isSubmitting}
          />
        </div>
        <button className="btn" type="submit" disabled={isSubmitting || !username.trim() || !password} style={{ width: '100%' }}>
          {isSubmitting ? 'Signing in…' : 'Sign in'}
        </button>
        <button type="button" className="link-button" onClick={onForgotPassword}>
          Forgot password?
        </button>
      </form>
    </div>
  );
}
