import React from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { Permission, hasPermission, Role } from '../../lib/permissions';

interface PermissionGateProps {
  permission?: Permission;
  roles?: Role[];
  children: React.ReactNode;
  fallback?: React.ReactNode;
}

/**
 * PermissionGate
 * Declarative component to hide/show UI based on user role or specific permissions.
 */
export const PermissionGate: React.FC<PermissionGateProps> = ({ 
  permission, 
  roles, 
  children, 
  fallback = null 
}) => {
  const { user } = useAuth();

  if (!user) return <>{fallback}</>;

  const hasRoleMatch = roles ? roles.includes(user.role as Role) : true;
  const hasPermissionMatch = permission ? hasPermission(user.role as Role, permission) : true;

  if (hasRoleMatch && hasPermissionMatch) {
    return <>{children}</>;
  }

  return <>{fallback}</>;
};
