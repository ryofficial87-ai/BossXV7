export type AuthProviderKind = 'google' | 'email' | 'username';

export interface UserProfile {
  uid: string;
  displayName: string;
  username: string;
  email: string;
  photoURL: string;
  authProvider: AuthProviderKind;
  validatorUid: string;
  theme: 'dark' | 'light';
}

export const DEFAULT_FERY_PHOTO_URL =
  'https://i.ibb.co/gbVsGLy0/FB-IMG-1617237754232.jpg';

export const USERNAME_EMAIL_DOMAIN = 'users.bossx.app';

export const USERNAME_PATTERN = /^[a-zA-Z0-9_]{3,24}$/;

export function usernameToSyntheticEmail(username: string): string {
  const normalized = username.trim().toLowerCase();
  return `${normalized}@${USERNAME_EMAIL_DOMAIN}`;
}

export function isSyntheticUsernameEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return email.toLowerCase().endsWith(`@${USERNAME_EMAIL_DOMAIN}`);
}
