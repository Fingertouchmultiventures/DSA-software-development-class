import { DomainError } from '../domain/errors.js';

export function requireUser(request) {
  if (!request.user?.sub) throw new DomainError('UNAUTHENTICATED', 'A valid bearer token is required');
  return request.user;
}

export function requireRole(request, ...roles) {
  const user = requireUser(request);
  if (!roles.includes(user.role)) throw new DomainError('FORBIDDEN', 'Your role cannot perform this action');
  return user;
}
