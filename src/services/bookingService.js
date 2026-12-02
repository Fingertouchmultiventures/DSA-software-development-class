import { assertTransition } from '../domain/bookingStateMachine.js';
import { DomainError } from '../domain/errors.js';
import { requireRecord } from '../domain/validation.js';
import { calculateRefund } from '../domain/refundPolicy.js';

function requireUserId(userId) {
  if (typeof userId !== 'string' || userId.trim() === '') {
    throw new DomainError('UNAUTHENTICATED', 'Authenticated user is required');
  }
  return userId.trim();
}

function requireOwner(booking, userId) {
  if (booking.userId !== userId) {
    throw new DomainError('NOT_FOUND', 'Booking not found');
  }
}

export function createBookingService(repository, paymentGateway, { now = () => new Date(), waitlistService } = {}) {
  return {
    async book(userId, details) {
      userId = requireUserId(userId);
      requireRecord(details, 'Booking details');
      const tier = await repository.getTier(details.tierId);
      if (!tier) throw new DomainError('NOT_FOUND', 'Ticket tier not found');
      const event = await repository.getEvent(tier.eventId);
      if (!event) throw new DomainError('NOT_FOUND', 'Event not found');
      if (event.status !== 'published') {
        throw new DomainError('INVALID_STATE', 'Tickets can only be booked for published events');
      }
      return repository.createBooking(tier.id, userId, details.quantity);
    },

    async getBooking(userId, reference) {
      userId = requireUserId(userId);
      const booking = await repository.getBooking(reference);
      if (!booking) throw new DomainError('NOT_FOUND', 'Booking not found');
      requireOwner(booking, userId);
      return booking;
    },

    async listBookings(userId) {
      userId = requireUserId(userId);
      return (await repository.listBookings()).filter((booking) => booking.userId === userId);
    },

    async pay(userId, reference, details) {
      userId = requireUserId(userId);
      const booking = await repository.getBooking(reference);
      if (!booking) throw new DomainError('NOT_FOUND', 'Booking not found');
      requireOwner(booking, userId);
      if (booking.status !== 'paid' && (
        booking.expiredAt
        || (booking.status === 'pending' && booking.expiresAt && Date.parse(booking.expiresAt) <= now().getTime())
      )) {
        throw new DomainError('BOOKING_EXPIRED', 'The booking hold has expired');
      }
      assertTransition(booking.status, 'paid');

      requireRecord(details, 'Payment details');
      const result = await paymentGateway.charge({
        paymentToken: details.paymentToken,
        amountCents: booking.amountCents,
      });
      if (!result.success) {
        throw new DomainError('PAYMENT_DECLINED', 'Payment was declined');
      }
      return repository.markBookingPaid(reference, now().toISOString());
    },

    async refundQuote(userId, reference) {
      userId = requireUserId(userId);
      const booking = await repository.getBooking(reference);
      if (!booking) throw new DomainError('NOT_FOUND', 'Booking not found');
      requireOwner(booking, userId);
      if (booking.status !== 'paid') {
        throw new DomainError('INVALID_TRANSITION', 'Only paid bookings can be cancelled for a refund');
      }
      const event = await repository.getEvent(booking.eventId);
      return { reference, refundAmountCents: calculateRefund({
        amountCents: booking.amountCents,
        startsAt: event.startsAt,
        now: now(),
      }) };
    },

    async cancel(userId, reference) {
      userId = requireUserId(userId);
      const booking = await repository.getBooking(reference);
      if (!booking) throw new DomainError('NOT_FOUND', 'Booking not found');
      requireOwner(booking, userId);
      if (!['pending', 'paid'].includes(booking.status)) {
        throw new DomainError('INVALID_TRANSITION', 'Booking cannot be cancelled again');
      }
      let refundAmountCents = 0;
      if (booking.status === 'paid') {
        const event = await repository.getEvent(booking.eventId);
        refundAmountCents = calculateRefund({
          amountCents: booking.amountCents,
          startsAt: event.startsAt,
          now: now(),
        });
      }
      const cancelled = await repository.cancelBookingWithRefund(
        reference,
        refundAmountCents,
        now().toISOString(),
      );
      if (booking.status === 'paid') {
        await paymentGateway.refund({ reference, amountCents: refundAmountCents });
      }
      if (waitlistService) await waitlistService.offerFreedSeats(booking.tierId);
      return cancelled;
    },
  };
}
