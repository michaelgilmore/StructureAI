import { useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth/AuthContext';
import { TodosProvider } from './data/TodosContext';
import { GoalsProvider } from './data/GoalsContext';
import { RoutinesProvider } from './data/RoutinesContext';
import Layout from './Layout';
import LoginPage from './pages/LoginPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import TodayPage from './pages/TodayPage';
import TodosPage from './pages/TodosPage';
import TodoDetailPage from './pages/TodoDetailPage';
import GoalsRoutinesPage from './pages/GoalsRoutinesPage';
import PlannerPage from './pages/PlannerPage';
import DialogPage from './pages/DialogPage';
import SettingsPage from './pages/SettingsPage';
import ReportPage from './pages/ReportPage';

/** Mirrors android-app's NavGraph.kt: null = still resolving a cached session, false = show login, true = the main app. */
export default function App() {
  const { isSignedIn } = useAuth();
  // Forgot-password is reached from LoginPage, but LoginPage itself isn't
  // part of the <Routes> tree below (that only mounts once isSignedIn ===
  // true) — so this is local state, not a route, same as NavGraph.kt's
  // showForgotPassword.
  const [showForgotPassword, setShowForgotPassword] = useState(false);

  if (isSignedIn === null) {
    return <div className="centered-spinner">Loading…</div>;
  }

  if (!isSignedIn) {
    return showForgotPassword ? (
      <ForgotPasswordPage onBack={() => setShowForgotPassword(false)} />
    ) : (
      <LoginPage onForgotPassword={() => setShowForgotPassword(true)} />
    );
  }

  return (
    <TodosProvider>
      <GoalsProvider>
        <RoutinesProvider>
          <Routes>
            <Route element={<Layout />}>
        <Route path="/" element={<TodayPage />} />
        <Route path="/todos" element={<TodosPage />} />
        <Route path="/todos/new" element={<TodoDetailPage />} />
        <Route path="/todos/:id" element={<TodoDetailPage />} />
        <Route path="/goals" element={<GoalsRoutinesPage />} />
        <Route path="/planner" element={<PlannerPage />} />
        <Route path="/dialog" element={<DialogPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/report" element={<ReportPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </RoutinesProvider>
      </GoalsProvider>
    </TodosProvider>
  );
}
