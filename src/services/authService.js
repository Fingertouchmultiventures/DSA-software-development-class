import { randomUUID } from 'node:crypto';
import { DomainError } from '../domain/errors.js';
import { hashPassword, verifyPassword } from '../lib/password.js';
import { signToken } from '../lib/token.js';
import { requireRecord } from '../domain/validation.js';

const ROLES = new Set(['attendee', 'organizer', 'staff']);

export function createAuthService({ repository, secret, now = () => Date.now() }) {
  async function issueToken(user) {
    if (typeof secret !== 'string' || secret.length < 32) {
      throw new Error('AUTH_TOKEN_SECRET must contain at least 32 characters');
    }
    return signToken({ sub: user.id, role: user.role, email: user.email }, secret, { now: now() });
  }

  return {
    async signup(details = {}) {
      requireRecord(details, 'Signup details');
      const { email, password, role = 'attendee' } = details;
      if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        throw new DomainError('VALIDATION', 'A valid email is required');
      }
      if (typeof password !== 'string' || password.length < 8) {
        throw new DomainError('VALIDATION', 'Password must be at least 8 characters');
      }
      if (!ROLES.has(role)) throw new DomainError('VALIDATION', 'Role must be attendee, organizer, or staff');
      const normalizedEmail = email.trim().toLowerCase();
      if (await repository.getUserByEmail(normalizedEmail)) {
        throw new DomainError('EMAIL_TAKEN', 'Email is already registered');
      }
      const user = await repository.createUser({
        id: randomUUID(),
        email: normalizedEmail,
        role,
        passwordHash: await hashPassword(password),
      });
      return { user: { id: user.id, email: user.email, role: user.role }, token: await issueToken(user) };
    },

    async login(details = {}) {
      requireRecord(details, 'Login details');
      const { email, password } = details;
      const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
      const user = await repository.getUserByEmail(normalizedEmail);
      if (!user || !(await verifyPassword(password, user.password_hash))) {
        throw new DomainError('INVALID_CREDENTIALS', 'Email or password is incorrect');
      }
      return { user: { id: user.id, email: user.email, role: user.role }, token: await issueToken(user) };
    },

    async getUser(id) {
      const user = await repository.getUserById(id);
      if (!user) throw new DomainError('UNAUTHENTICATED', 'Authentication is required');
      return user;
    },
  };
}
