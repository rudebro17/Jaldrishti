import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import { UserRoleSchema, type UserRole } from '@jaldrishti/core';

export interface AuthSession {
  user: User;
  role: UserRole | null;
}

export async function readUserRole(user: User): Promise<UserRole | null> {
  const token = await user.getIdTokenResult();
  const parsed = UserRoleSchema.safeParse(token.claims.role);
  return parsed.success ? parsed.data : null;
}

export function subscribeAuthSession(
  auth: Auth,
  onChange: (session: AuthSession | null) => void,
): () => void {
  return onAuthStateChanged(auth, async (user) => {
    if (!user) {
      onChange(null);
      return;
    }
    const role = await readUserRole(user);
    onChange({ user, role });
  });
}

export async function signInEmailPassword(
  auth: Auth,
  email: string,
  password: string,
): Promise<AuthSession> {
  const cred = await signInWithEmailAndPassword(auth, email, password);
  const role = await readUserRole(cred.user);
  return { user: cred.user, role };
}

export async function signOutUser(auth: Auth): Promise<void> {
  await signOut(auth);
}
