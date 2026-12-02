import { DomainError } from '../domain/errors.js';
import { createTicketToken, verifyTicketToken } from '../lib/ticketToken.js';
import { requireRecord, requireText } from '../domain/validation.js';

export function createCheckinService({ repository, secret, now = () => Date.now() }) {
  return {
    async ticket(userId, reference) {
      const booking = await repository.getBooking(reference);
      if (!booking || booking.userId !== userId) throw new DomainError('NOT_FOUND', 'Booking not found');
      if (booking.status !== 'paid' && booking.status !== 'checked_in') {
        throw new DomainError('INVALID_STATE', 'A paid booking is required for a ticket');
      }
      return { ticketToken: createTicketToken(booking.reference, secret) };
    },

    async checkIn({ userId, eventId, ticketToken }) {
      requireText(userId, 'userId');
      requireText(eventId, 'eventId');
      requireText(ticketToken, 'ticketToken');
      if (!(await repository.isStaffAssigned(eventId, userId))) {
        throw new DomainError('FORBIDDEN', 'Staff is not assigned to this event');
      }
      const decoded = verifyTicketToken(ticketToken, secret);
      if (!decoded) throw new DomainError('INVALID_TICKET', 'Ticket code is invalid');
      const result = await repository.checkIn(
        decoded.reference,
        eventId,
        new Date(now()).toISOString(),
      );
      if (!result.accepted) {
        throw new DomainError('DUPLICATE_CHECKIN', `Ticket was already checked in at ${result.checkedInAt}`);
      }
      return result.booking;
    },
  };
}
