import { Navigate, useLocation } from 'react-router-dom';
import { RouteLoader } from '../ui/RouteLoader';
import { useAuth } from '../../contexts/AuthContext';
import { getLoginPathForPathname, getPostLoginPathForPathname } from '../../lib/authRouting';

export const ProtectedRoute = ({ children, roles }: { children: React.ReactNode, roles?: string[] }) => {
  const { user, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <RouteLoader fullScreen label="Loading workspace..." />;
  }

  if (!user) {
    const loginPath = getLoginPathForPathname(location.pathname);
    const redirectPath = getPostLoginPathForPathname(location.pathname);
    return <Navigate to={loginPath} state={{ from: location, redirectPath, loginPath }} replace />;
  }
  
  if (roles && !roles.includes(user.role)) {
    return <Navigate to="/app/dashboard" replace />;
  }

  return <>{children}</>;
};
