export type Role = 'INVESTOR' | 'SOLICITOR' | 'ADMIN' | 'SUPER_ADMIN' | 'FUND_MANAGER' | 'MARKETING' | 'BROKER';

export type Permission = 
  | 'view_all_investors' 
  | 'view_assigned_investors'
  | 'manage_users'
  | 'view_audit_logs'
  | 'manage_system'
  | 'upload_kyc'
  | 'approve_kyc'
  | 'upload_subscription'
  | 'upload_reports'
  | 'manage_onboarding'
  | 'export_data'
  | 'access_privacy_center'
  | 'view_broker_docs';

const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  SUPER_ADMIN: [
    'view_all_investors',
    'manage_users',
    'view_audit_logs',
    'manage_system',
    'approve_kyc',
    'upload_subscription',
    'upload_reports',
    'manage_onboarding',
    'export_data',
    'access_privacy_center',
    'view_broker_docs'
  ],
  ADMIN: [
    'view_all_investors',
    'approve_kyc',
    'upload_subscription',
    'upload_reports',
    'manage_onboarding',
    'export_data',
    'access_privacy_center'
  ],
  FUND_MANAGER: [
    'upload_reports',
  ],
  SOLICITOR: [
    'view_assigned_investors',
    'upload_kyc',
    'approve_kyc',
    'manage_onboarding',
    'access_privacy_center'
  ],
  INVESTOR: [
    'access_privacy_center'
  ],
  MARKETING: [
    'view_all_investors',
    'access_privacy_center',
    'manage_users'
  ],
  BROKER: [
    'view_broker_docs'
  ]
};

export const hasPermission = (userRole: Role | undefined, permission: Permission): boolean => {
  if (!userRole) return false;
  return ROLE_PERMISSIONS[userRole]?.includes(permission) || false;
};

export const canAccessResource = (userRole: Role, resourceOwnerId: string, userId: string): boolean => {
  if (userRole === 'ADMIN') return true;
  if (userRole === 'INVESTOR') return resourceOwnerId === userId;
  // Solicitors have logic in the API to filter assigned investors, 
  // but in UI we mostly gate by specific actions/views.
  return true; 
};
