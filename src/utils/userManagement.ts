import { User } from '../types';
import { toEnglishDigits } from './formatters';
import { isSuperAdminUser } from './approvalWorkflow';

export const STORAGE_KEY_USERS_REGISTRY = 'mop_users_registry_v1';

export function normalizePersonnelCode(code: string): string {
  return toEnglishDigits(code || '').trim().replace(/\s+/g, '');
}

export function loadUsersRegistry(fallbackUsers: User[]): User[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_USERS_REGISTRY);
    if (!raw) return fallbackUsers;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return fallbackUsers;

    const valid: User[] = parsed
      .filter(
        (item): item is User =>
          Boolean(item) &&
          typeof item.personnelCode === 'string' &&
          normalizePersonnelCode(item.personnelCode).length > 0 &&
          typeof item.name === 'string' &&
          (item.role === 'admin' || item.role === 'manager')
      )
      .map(item => ({
        ...item,
        personnelCode: normalizePersonnelCode(item.personnelCode),
        name: item.name.trim(),
        title: (item.title || '').trim()
      }));

    if (valid.length === 0) return fallbackUsers;

    // Guarantee at least one super admin exists so the system can never lock out administration
    if (!valid.some(u => isSuperAdminUser(u))) {
      const defaultSuper = fallbackUsers.find(u => isSuperAdminUser(u));
      if (defaultSuper) return [...valid, defaultSuper];
    }

    return valid;
  } catch {
    return fallbackUsers;
  }
}

export function saveUsersRegistry(users: User[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_USERS_REGISTRY, JSON.stringify(users));
  } catch {
    // ignore storage quota errors
  }
}

export function clearUsersRegistry(): void {
  try {
    localStorage.removeItem(STORAGE_KEY_USERS_REGISTRY);
  } catch {
    // ignore storage errors
  }
}
