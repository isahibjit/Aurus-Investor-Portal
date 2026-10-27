export const DEFAULT_LOGIN_PATH = '/login';
export const DEFAULT_POST_LOGIN_PATH = '/app/dashboard';
export const MAILING_LOGIN_PATH = '/webmail';
export const MAILING_APP_PATH = '/app/mailing';

export function isMailingPath(pathname: string) {
  return pathname === MAILING_LOGIN_PATH || pathname.startsWith(`${MAILING_APP_PATH}`);
}

export function getLoginPathForPathname(pathname: string) {
  return isMailingPath(pathname) ? MAILING_LOGIN_PATH : DEFAULT_LOGIN_PATH;
}

export function getPostLoginPathForPathname(pathname: string) {
  return isMailingPath(pathname) ? MAILING_APP_PATH : DEFAULT_POST_LOGIN_PATH;
}

export function isPublicPath(pathname: string) {
  // Common public paths
  if (pathname === '/' || pathname === DEFAULT_LOGIN_PATH || pathname === MAILING_LOGIN_PATH) return true;
  if (pathname.startsWith('/login/')) return true;
  if (pathname.startsWith('/forgot-password')) return true;
  if (pathname.startsWith('/reset-password')) return true;
  if (pathname.startsWith('/auth/setup-password')) return true;
  if (pathname.startsWith('/auth/2fa')) return true;
  
  // Anything not starting with /app is generally public in this routing structure
  return !pathname.startsWith('/app');
}
