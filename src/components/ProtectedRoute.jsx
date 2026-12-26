import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '@/lib/AuthContext';
import UserNotRegisteredError from '@/components/UserNotRegisteredError';

const DefaultFallback = () => (
  <div className="fixed inset-0 flex items-center justify-center">
    <div className="w-8 h-8 border-4 border-secondary border-t-primary rounded-full animate-spin"></div>
  </div>
);

export default function ProtectedRoute({ fallback = <DefaultFallback />, unauthenticatedElement }) {
  const { isAuthenticated, isLoadingAuth, authError,checkAppState } = useAuth();
  const location = useLocation();
  const returnTo = `${location.pathname}${location.search || ''}`;
  const defaultLogin = <Navigate to={`/login?returnTo=${encodeURIComponent(returnTo)}`} replace />;

  if (isLoadingAuth) {
    return fallback;
  }

  if (authError) {
    if (authError.type === 'user_not_registered') {
      return <UserNotRegisteredError />;
    }
    if (['unknown','unavailable'].includes(authError.type)) return <main className="min-h-screen flex flex-col items-center justify-center p-6 gap-4 text-center">
      <h1 className="font-bold text-xl">Reconnect to RallyHub</h1>
      <p>We couldn't verify your saved session. Check your connection and try again. Your tournament is not lost.</p>
      <button type="button" className="min-h-12 rounded-lg bg-primary text-primary-foreground px-5" onClick={checkAppState}>Try again</button>
    </main>;
    return unauthenticatedElement || defaultLogin;
  }

  if (!isAuthenticated) {
    return unauthenticatedElement || defaultLogin;
  }

  return <Outlet />;
}
