import { randomUUID } from 'node:crypto';
import { DomainError } from '../domain/errors.js';
import { requireRecord } from '../domain/validation.js';

const OFFER_DURATION_MS = 15 * 60 * 1000;

export function createWaitlistService({ repository, now = () => Date.now() }) {
  return {
    async join(userId, details) {
      requireRecord(details, 'Waitlist details');
      const { tierId, quantity = 1 } = details;
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
        throw new DomainError('VALIDATION', 'Quantity must be between 1 and 10');
      }
      const tier = await repository.getTier(tierId);
      if (!tier) throw new DomainError('NOT_FOUND', 'Ticket tier not found');
      if (quantity > tier.capacity) {
        throw new DomainError('VALIDATION', 'Waitlist quantity cannot exceed tier capacity');
      }
      if (tier.capacity > tier.sold) throw new DomainError('NOT_SOLD_OUT', 'Waitlist is only available when sold out');
      return repository.createWaitlistEntry({
        id: randomUUID(), userId, tierId, quantity, createdAt: new Date(now()).toISOString(),
      });
    },

    async list(userId) {
      return repository.listWaitlistEntries(userId);
    },

    async accept(userId, id) {
      const accepted = await repository.acceptWaitlistOffer(id, userId, now());
      await repository.offerNextWaitlistEntry(accepted.tierId, now(), OFFER_DURATION_MS);
      return accepted;
    },

    async offerFreedSeats(tierId) {
      return repository.offerNextWaitlistEntry(tierId, now(), OFFER_DURATION_MS);
    },

    offerDurationMs: OFFER_DURATION_MS,
  };
}
