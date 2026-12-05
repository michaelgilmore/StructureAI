import {
  AuthenticationDetails,
  CognitoUser,
  CognitoUserPool,
  CognitoUserSession,
} from 'amazon-cognito-identity-js';

/**
 * Mirrors android-app/.../auth/CognitoAuthManager.kt — real SRP via
 * amazon-cognito-identity-js (the browser-side equivalent of the AWS
 * Mobile SDK's Cognito module the Android app uses), authenticating
 * against web-app's own app client (auth-stack.ts's `WebClient`, no
 * secret — a browser can't keep one any better than a mobile app can).
 *
 * Like CognitoAuthManager, this deliberately keeps no separate token
 * cache: amazon-cognito-identity-js's CognitoUserPool/CognitoUser already
 * persist tokens (and the last-signed-in username) in localStorage and
 * `getSession()` transparently uses the cached refresh token to renew an
 * expired id/access token without a password — see currentIdTokenOrNull
 * below.
 *
 * Self-sign-up is off server-side (see auth-stack.ts's doc comment) — this
 * app only ever signs in to an account created with `admin-create-user`.
 */

function readPoolConfig() {
  const userPoolId = import.meta.env.VITE_COGNITO_USER_POOL_ID as string | undefined;
  const clientId = import.meta.env.VITE_COGNITO_CLIENT_ID as string | undefined;
  if (!userPoolId || !clientId || userPoolId.startsWith('REPLACE_WITH') || clientId.startsWith('REPLACE_WITH')) {
    // Loud on purpose, same reasoning as CognitoAuthManager's constructor
    // logging — a leftover .env.example placeholder is a likely first-run
    // cause, and this is the fastest way to confirm that before chasing
    // anything else.
    // eslint-disable-next-line no-console
    console.error(
      'Cognito is not configured — copy web-app/.env.example to .env.local and fill in real values before signing in.',
    );
  }
  return { userPoolId: userPoolId ?? '', clientId: clientId ?? '' };
}

const { userPoolId, clientId } = readPoolConfig();

const userPool = new CognitoUserPool({ UserPoolId: userPoolId, ClientId: clientId });

export class SignInError extends Error {
  constructor(message: string, readonly cause?: unknown) {
    super(message);
  }
}

export function currentUsername(): string | null {
  return userPool.getCurrentUser()?.getUsername() ?? null;
}

/** Full SRP sign-in. Throws (as SignInError) on failure — mirrors CognitoAuthManager.signIn. */
export function signIn(username: string, password: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const user = new CognitoUser({ Username: username, Pool: userPool });
    const authDetails = new AuthenticationDetails({ Username: username, Password: password });
    user.authenticateUser(authDetails, {
      onSuccess: () => resolve(),
      onFailure: (err) => reject(new SignInError(err?.message ?? 'Sign-in failed', err)),
      // Not configured on the user pool (see auth-stack.ts) — if either of
      // these ever fires, MFA or a custom-auth challenge got turned on
      // server-side without updating this client, same situation
      // CognitoAuthManager.signIn's getMFACode/authenticationChallenge
      // overrides document.
      mfaRequired: () => reject(new SignInError('MFA challenge received but this client doesn\'t support it yet')),
      customChallenge: () => reject(new SignInError('Unsupported Cognito custom-auth challenge')),
    });
  });
}

/**
 * Returns a valid ID token, silently refreshing via the cached refresh
 * token if needed, or null if that's not possible (never signed in, or the
 * refresh token itself expired/was revoked) — mirrors
 * CognitoAuthManager.currentIdTokenOrNull exactly, including treating any
 * failure as "not signed in" rather than throwing.
 */
export function currentIdTokenOrNull(): Promise<string | null> {
  const user = userPool.getCurrentUser();
  if (!user) return Promise.resolve(null);
  return new Promise((resolve) => {
    user.getSession((err: Error | null, session: CognitoUserSession | null) => {
      if (err || !session) {
        // eslint-disable-next-line no-console
        console.warn('currentIdTokenOrNull: refresh failed, treating as signed-out', err);
        resolve(null);
        return;
      }
      resolve(session.getIdToken().getJwtToken());
    });
  });
}

export function signOut(): void {
  userPool.getCurrentUser()?.signOut();
}

export class ForgotPasswordError extends Error {
  constructor(message: string, readonly cause?: unknown) {
    super(message);
  }
}

/**
 * Starts the forgot-password flow for `username` — this is what triggers
 * Cognito to actually send the reset code (account recovery is already
 * configured server-side as EMAIL_ONLY, see auth-stack.ts, so no backend
 * change was needed for this feature; mirrors
 * CognitoAuthManager.beginForgotPassword on Android). Resolves once the
 * code has been sent; call confirmForgotPassword after that with the code
 * the user received and their new password.
 *
 * Unlike Android's wrapper, this doesn't need to hand back a continuation
 * object: amazon-cognito-identity-js's forgotPassword/confirmPassword are
 * two independent calls scoped by username+pool, not one SDK callback
 * spanning both round trips — so the caller just needs to remember the
 * username between the two calls (ForgotPasswordPage keeps it in state).
 *
 * Deliberately doesn't try to surface the masked email address Cognito
 * sends the code to (the `data` passed to `inputVerificationCode` below) —
 * the npm package's own README documents the call shape but not that
 * value's exact fields, and showing "check your email" doesn't need it.
 */
export function beginForgotPassword(username: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const user = new CognitoUser({ Username: username, Pool: userPool });
    user.forgotPassword({
      onSuccess: () => resolve(),
      onFailure: (err) => reject(new ForgotPasswordError(err?.message ?? 'Could not start password reset', err)),
      inputVerificationCode: () => {
        // The normal path — Cognito sent the code and is waiting on
        // confirmPassword below.
        resolve();
      },
    });
  });
}

/** Submits the code and new password. Throws (as ForgotPasswordError) on failure — wrong/expired code, password policy violation, etc. */
export function confirmForgotPassword(username: string, code: string, newPassword: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const user = new CognitoUser({ Username: username, Pool: userPool });
    user.confirmPassword(code, newPassword, {
      onSuccess: () => resolve(),
      onFailure: (err) =>
        reject(new ForgotPasswordError(err?.message ?? "Could not reset password — check the code and try again", err)),
    });
  });
}
