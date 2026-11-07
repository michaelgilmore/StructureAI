import { NavLink, Outlet, useLocation } from 'react-router-dom';

/**
 * Mirrors android-app's NavGraph.kt bottom nav bar: four tabs (Today,
 * Goals, Todos, Plan). Settings/Report/TodoDetail/Dialog are pushed on
 * top of a tab rather than being tabs themselves — same as there — so the
 * bar only shows on these four routes.
 */
const TAB_ROUTES = ['/', '/goals', '/todos', '/planner'];

export default function Layout() {
  const location = useLocation();
  const showBottomNav = TAB_ROUTES.includes(location.pathname);

  return (
    <div className="app-shell">
      <Outlet />
      {showBottomNav && (
        <nav className="bottom-nav">
          <NavLink to="/" end className={({ isActive }) => (isActive ? 'active' : '')}>
            <span className="nav-icon">☀️</span>
            Today
          </NavLink>
          <NavLink to="/goals" className={({ isActive }) => (isActive ? 'active' : '')}>
            <span className="nav-icon">🚩</span>
            Goals
          </NavLink>
          <NavLink to="/todos" className={({ isActive }) => (isActive ? 'active' : '')}>
            <span className="nav-icon">☑️</span>
            Todos
          </NavLink>
          <NavLink to="/planner" className={({ isActive }) => (isActive ? 'active' : '')}>
            <span className="nav-icon">📅</span>
            Plan
          </NavLink>
        </nav>
      )}
    </div>
  );
}
