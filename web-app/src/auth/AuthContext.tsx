import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import * as cognito from './cognito';

/**
 * Mirrors android-app/.../repository/AuthRepository.kt — a thin façade
 * over the Cognito wrapper that exposes sign-in state for routing (App.tsx
 * decides login vs. main app off of this, same as NavGraph.kt) and is the
 * one thing both the UI and api/client.ts depend on for a token.
 */
interface AuthContextValue {
  isSignedIn: boolean | null; // null = "haven't checked yet"
  username: string | null;
  signIn: (username: string, password: string) => Promise<void>;
  signOut: () => void;
  /** Starts a password-reset flow (sends the reset code). Call confirmForgotPassword after with the code and new password. Doesn't touch isSignedIn/username — only reachable from the signed-out login flow anyway. */
  beginForgotPassword: (username: string) => Promise<void>;
  confirmForgotPassword: (username: string, code: string, newPassword: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [isSignedIn, setIsSignedIn] = useState<boolean | null>(null);
  const [username, setUsername] = useState<string | null>(null);

  useEffect(() => {
    cognito.currentIdTokenOrNull().then((token) => {
      setIsSignedIn(token != null);
      setUsername(cognito.currentUsername());
    });
  }, []);

  const signIn = useCallback(async (user: string, password: string) => {
    await cognito.signIn(user, password);
    setIsSignedIn(true);
    setUsername(cognito.currentUsername());
  }, []);

  const signOut = useCallback(() => {
    cognito.signOut();
    setIsSignedIn(false);
    setUsername(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        isSignedIn,
        username,
        signIn,
        signOut,
        beginForgotPassword: cognito.beginForgotPassword,
        confirmForgotPassword: cognito.confirmForgotPassword,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

/**
 * Used by api/client.ts. A null result means "not authenticated" — the
 * request goes out without a Bearer header and the API will 401 it, same
 * contract as AuthRepository.currentIdTokenOrNull used by AuthInterceptor.
 */
export const currentIdTokenOrNull = cognito.currentIdTokenOrNull;
