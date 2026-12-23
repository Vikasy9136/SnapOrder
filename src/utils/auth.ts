import type { AuthUser } from '../types';

const USERS_KEY = 'snaporder_users_v1';
const SESSION_KEY = 'snaporder_session_v1';
const RESET_KEY = 'snaporder_reset_code_v1';

// Deterministic salted hash suitable for client-side localStorage demo persistence
export function hashPassword(password: string): string {
  const salt = 'snaporder_local_v1:';
  const input = salt + password;
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeEmail(email));
}

export function isStrongEnoughPassword(password: string): boolean {
  return password.length >= 6;
}

export const DEMO_USERS: AuthUser[] = [
  {
    id: 'user-admin',
    name: 'Platform Admin',
    email: 'admin@snaporder.app',
    role: 'admin',
    passwordHash: hashPassword('admin123'),
    createdAt: '2026-01-10T09:00:00.000Z',
  },
  {
    id: 'user-sharma',
    name: 'Rajesh Sharma',
    email: 'sharma@snaporder.app',
    role: 'owner',
    shopSlug: 'sharma-kirana',
    passwordHash: hashPassword('sharma123'),
    createdAt: '2026-02-01T09:00:00.000Z',
  },
  {
    id: 'user-spice',
    name: 'Aarti Kulkarni',
    email: 'spicehub@snaporder.app',
    role: 'owner',
    shopSlug: 'spice-hub',
    passwordHash: hashPassword('spice123'),
    createdAt: '2026-02-15T09:00:00.000Z',
  },
];

export function loadUsers(): AuthUser[] {
  if (typeof window === 'undefined') return DEMO_USERS;
  try {
    const raw = window.localStorage.getItem(USERS_KEY);
    if (!raw) {
      window.localStorage.setItem(USERS_KEY, JSON.stringify(DEMO_USERS));
      return DEMO_USERS;
    }
    const parsed = JSON.parse(raw) as AuthUser[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEMO_USERS;
  } catch {
    return DEMO_USERS;
  }
}

export function saveUsers(users: AuthUser[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(USERS_KEY, JSON.stringify(users));
  } catch {
    // ignore storage errors
  }
}

export function resetUsers(): AuthUser[] {
  saveUsers(DEMO_USERS);
  return DEMO_USERS;
}

export function loadSessionUser(): AuthUser | null {
  if (typeof window === 'undefined') return null;
  try {
    const userId = window.localStorage.getItem(SESSION_KEY);
    if (!userId) return null;
    const users = loadUsers();
    return users.find((u) => u.id === userId) || null;
  } catch {
    return null;
  }
}

export function saveSessionUser(user: AuthUser | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (user) {
      window.localStorage.setItem(SESSION_KEY, user.id);
    } else {
      window.localStorage.removeItem(SESSION_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function authenticateUser(
  users: AuthUser[],
  email: string,
  password: string
): { user?: AuthUser; error?: string } {
  const norm = normalizeEmail(email);
  if (!isValidEmail(norm)) return { error: 'Enter a valid email address.' };
  const user = users.find((u) => normalizeEmail(u.email) === norm);
  if (!user) return { error: 'No account found with this email address.' };
  if (user.passwordHash !== hashPassword(password)) {
    return { error: 'Incorrect password. Use Forgot Password to reset it.' };
  }
  return { user };
}

export function upsertShopOwnerUser(
  users: AuthUser[],
  input: {
    name: string;
    email: string;
    password?: string;
    shopSlug: string;
    previousShopSlug?: string;
    mustChangePassword?: boolean;
  }
): { user?: AuthUser; users?: AuthUser[]; error?: string } {
  const name = input.name.trim();
  const email = normalizeEmail(input.email);
  if (name.length < 2) return { error: 'Owner name must be at least 2 characters.' };
  if (!isValidEmail(email)) return { error: 'Enter a valid owner email address.' };

  const existingByEmail = users.find((u) => normalizeEmail(u.email) === email);
  const existingByShop = users.find(
    (u) =>
      u.role === 'owner' &&
      (u.shopSlug === input.shopSlug ||
        (input.previousShopSlug && u.shopSlug === input.previousShopSlug))
  );

  // Prevent stealing another shop owner's or admin's email
  if (existingByEmail && existingByEmail.id !== existingByShop?.id) {
    return { error: 'That email is already assigned to another account.' };
  }

  if (existingByShop) {
    if (input.password && !isStrongEnoughPassword(input.password)) {
      return { error: 'Owner password must be at least 6 characters long.' };
    }
    const updatedUser: AuthUser = {
      ...existingByShop,
      name,
      email,
      shopSlug: input.shopSlug,
      passwordHash: input.password
        ? hashPassword(input.password)
        : existingByShop.passwordHash,
      mustChangePassword:
        typeof input.mustChangePassword === 'boolean'
          ? input.mustChangePassword
          : existingByShop.mustChangePassword,
    };
    return {
      user: updatedUser,
      users: users.map((u) => (u.id === existingByShop.id ? updatedUser : u)),
    };
  }

  if (!input.password || !isStrongEnoughPassword(input.password)) {
    return { error: 'Set a password of at least 6 characters for the new owner login.' };
  }

  const newUser: AuthUser = {
    id: `user-${Date.now()}`,
    name,
    email,
    role: 'owner',
    shopSlug: input.shopSlug,
    passwordHash: hashPassword(input.password),
    mustChangePassword: Boolean(input.mustChangePassword),
    createdAt: new Date().toISOString(),
  };

  return { user: newUser, users: [newUser, ...users] };
}

export function updateUserPasswordAndClearGate(
  users: AuthUser[],
  userId: string,
  currentPassword: string,
  newPassword: string
): { user?: AuthUser; users?: AuthUser[]; error?: string } {
  const target = users.find((u) => u.id === userId);
  if (!target) {
    return { error: 'Account not found.' };
  }
  if (target.passwordHash !== hashPassword(currentPassword)) {
    return { error: 'Current / temporary password is incorrect. Please check your welcome email.' };
  }
  if (currentPassword === newPassword) {
    return { error: 'New password must be different from your temporary password.' };
  }
  const updatedUser: AuthUser = {
    ...target,
    passwordHash: hashPassword(newPassword),
    mustChangePassword: false,
  };
  return {
    user: updatedUser,
    users: users.map((u) => (u.id === userId ? updatedUser : u)),
  };
}

export function authenticateAdminUser(
  users: AuthUser[],
  email: string,
  password: string
): { user?: AuthUser; error?: string } {
  const result = authenticateUser(users, email, password);
  if (result.error || !result.user) return result;
  if (result.user.role !== 'admin') {
    return {
      error: 'This account is a Shop Owner login. Please sign in with a Super Admin email and password.',
    };
  }
  return result;
}

export function upsertAdminUser(
  users: AuthUser[],
  input: {
    id?: string;
    name: string;
    email: string;
    password?: string;
  }
): { user?: AuthUser; users?: AuthUser[]; error?: string } {
  const name = input.name.trim();
  const email = normalizeEmail(input.email);
  if (name.length < 2) return { error: 'Admin name must be at least 2 characters.' };
  if (!isValidEmail(email)) return { error: 'Enter a valid admin email address.' };

  const existingByEmail = users.find((u) => normalizeEmail(u.email) === email);
  const existingById = input.id ? users.find((u) => u.id === input.id && u.role === 'admin') : undefined;

  if (existingByEmail && existingByEmail.id !== existingById?.id) {
    return { error: 'That email address is already assigned to another account.' };
  }

  if (existingById) {
    if (input.password && !isStrongEnoughPassword(input.password)) {
      return { error: 'Password must be at least 6 characters long.' };
    }
    const updatedUser: AuthUser = {
      ...existingById,
      name,
      email,
      passwordHash: input.password ? hashPassword(input.password) : existingById.passwordHash,
    };
    return {
      user: updatedUser,
      users: users.map((u) => (u.id === existingById.id ? updatedUser : u)),
    };
  }

  if (!input.password || !isStrongEnoughPassword(input.password)) {
    return { error: 'Set a password of at least 6 characters for the new admin account.' };
  }

  const newUser: AuthUser = {
    id: `admin-${Date.now()}`,
    name,
    email,
    role: 'admin',
    passwordHash: hashPassword(input.password),
    createdAt: new Date().toISOString(),
  };

  return { user: newUser, users: [newUser, ...users] };
}

export function deleteAdminUser(
  users: AuthUser[],
  targetId: string,
  currentUserId?: string
): { users?: AuthUser[]; error?: string } {
  const target = users.find((u) => u.id === targetId && u.role === 'admin');
  if (!target) return { error: 'Admin account not found.' };
  if (currentUserId && target.id === currentUserId) {
    return { error: 'You cannot delete the currently signed-in admin account.' };
  }
  const adminCount = users.filter((u) => u.role === 'admin').length;
  if (adminCount <= 1) {
    return { error: 'At least one Super Admin account must remain active.' };
  }
  return { users: users.filter((u) => u.id !== targetId) };
}

export function generateResetCode(email: string): string {
  const code = String(Math.floor(100000 + Math.random() * 900000));
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(
        RESET_KEY,
        JSON.stringify({ email: normalizeEmail(email), code, createdAt: Date.now() })
      );
    } catch {
      // ignore storage errors
    }
  }
  return code;
}

export function verifyAndResetPassword(
  users: AuthUser[],
  email: string,
  code: string,
  newPassword: string
): { users?: AuthUser[]; user?: AuthUser; error?: string } {
  const norm = normalizeEmail(email);
  if (!isStrongEnoughPassword(newPassword)) {
    return { error: 'New password must be at least 6 characters long.' };
  }
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(RESET_KEY);
      if (!raw) return { error: 'No active reset request found. Request a new code.' };
      const parsed = JSON.parse(raw) as { email: string; code: string; createdAt: number };
      const isExpired = Date.now() - parsed.createdAt > 15 * 60 * 1000;
      if (isExpired) return { error: 'Reset code expired. Please request a new one.' };
      if (parsed.email !== norm || parsed.code !== code.trim()) {
        return { error: 'Invalid verification code. Please check and try again.' };
      }
      window.localStorage.removeItem(RESET_KEY);
    } catch {
      return { error: 'Could not verify reset code.' };
    }
  }

  const idx = users.findIndex((u) => normalizeEmail(u.email) === norm);
  if (idx === -1) return { error: 'Account not found.' };
  const updatedUser: AuthUser = { ...users[idx], passwordHash: hashPassword(newPassword) };
  const nextUsers = [...users];
  nextUsers[idx] = updatedUser;
  return { users: nextUsers, user: updatedUser };
}
