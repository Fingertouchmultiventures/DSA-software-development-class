import { DomainError } from './errors.js';

const DAY_MS = 24 * 60 * 60 * 1000;

export function calculateRefund({ amountCents, startsAt, now }) {
  if (!Number.isSafeInteger(amountCents) || amountCents < 0) {
    throw new DomainError('VALIDATION', 'amountCents must be a non-negative whole number');
  }
  const start = Date.parse(startsAt);
  const current = now instanceof Date ? now.getTime() : Date.parse(now);
  if (!Number.isFinite(start) || !Number.isFinite(current)) {
    throw new DomainError('VALIDATION', 'startsAt and now must be valid dates');
  }
  if (start <= current) throw new DomainError('EVENT_STARTED', 'The event has already started');
  const remaining = start - current;
  const rate = remaining >= 7 * DAY_MS ? 1 : remaining >= 2 * DAY_MS ? 0.5 : 0;
  return Math.floor(amountCents * rate);
}
