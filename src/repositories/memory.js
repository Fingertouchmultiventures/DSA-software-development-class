import { randomUUID } from 'node:crypto';
import { DomainError } from '../domain/errors.js';
import {
  addTier,
  bookTickets,
  cancelBooking,
  createEvent,
  createStore,
  findBookingByReference,
  listEventSummaries,
  publishEvent,
  unpublishEvent,
} from '../domain/inventory.js';

export function createMemoryRepository(options) {
  const store = createStore(options);
  const users = new Map();
  const waitlistEntries = new Map();
  const staffAssignments = new Map();

  return {
    async createEvent(details) {
      return createEvent(store, details);
    },

    async getEvent(id) {
      return store.events.get(id);
    },

    async listEvents({ publishedOnly = true } = {}) {
      return listEventSummaries(store, { publishedOnly });
    },

    async addTier(eventId, details) {
      return addTier(store, eventId, details);
    },

    async getTier(id) {
      return store.tiers.get(id);
    },

    async listTiersForEvent(eventId) {
      const event = store.events.get(eventId);
      if (!event) return undefined;
      return event.tierIds.map((id) => store.tiers.get(id));
    },

    async publishEvent(id) {
      return publishEvent(store, id);
    },

    async unpublishEvent(id) {
      return unpublishEvent(store, id);
    },

    async createBooking(tierId, userId, quantity) {
      const booking = bookTickets(store, tierId, userId, quantity);
      booking.eventId = store.tiers.get(tierId).eventId;
      booking.expiresAt = new Date(Date.parse(booking.createdAt) + 10 * 60 * 1000).toISOString();
      return booking;
    },

    async getBooking(reference) {
      return findBookingByReference(store, reference);
    },

    async listBookings() {
      return [...store.bookings.values()];
    },

    async cancelBooking(reference) {
      return cancelBooking(store, reference);
    },

    async updateBookingStatus(reference, status) {
      const booking = findBookingByReference(store, reference);
      if (!booking) return undefined;
      booking.status = status;
      return booking;
    },

    async createUser({ id, email, role, passwordHash }) {
      if ([...users.values()].some((user) => user.email === email)) {
        throw new DomainError('EMAIL_TAKEN', 'Email is already registered');
      }
      const user = { id, email, role, password_hash: passwordHash };
      users.set(id, user);
      return user;
    },

    async getUserByEmail(email) {
      return [...users.values()].find((user) => user.email === email);
    },

    async getUserById(id) {
      const user = users.get(id);
      return user && { id: user.id, email: user.email, role: user.role };
    },

    async assignStaff(eventId, userId) {
      if (!store.events.has(eventId) || users.get(userId)?.role !== 'staff') {
        throw new DomainError('NOT_FOUND', 'Event or staff account not found');
      }
      if (!staffAssignments.has(eventId)) staffAssignments.set(eventId, new Set());
      staffAssignments.get(eventId).add(userId);
    },

    async isStaffAssigned(eventId, userId) {
      return staffAssignments.get(eventId)?.has(userId) ?? false;
    },

    async markBookingPaid(reference, paidAt) {
      const booking = findBookingByReference(store, reference);
      if (!booking || booking.status !== 'pending') {
        throw new DomainError('INVALID_TRANSITION', 'Booking is no longer pending');
      }
      booking.status = 'paid';
      booking.paidAt = paidAt;
      return booking;
    },

    async cancelBookingWithRefund(reference, refundAmountCents, cancelledAt) {
      const booking = findBookingByReference(store, reference);
      if (!booking || !['pending', 'paid'].includes(booking.status)) {
        throw new DomainError('INVALID_TRANSITION', 'Booking is no longer cancellable');
      }
      cancelBooking(store, reference);
      booking.cancelledAt = cancelledAt;
      booking.refundAmountCents = refundAmountCents;
      return booking;
    },

    async createWaitlistEntry({ id, userId, tierId, quantity, createdAt }) {
      if ([...waitlistEntries.values()].some(
        (entry) => entry.userId === userId && entry.tierId === tierId && ['waiting', 'offered'].includes(entry.status),
      )) {
        throw new DomainError('ALREADY_ON_WAITLIST', 'You are already on this waitlist');
      }
      const entry = { id, user_id: userId, tier_id: tierId, quantity, status: 'waiting', created_at: createdAt };
      waitlistEntries.set(id, entry);
      return entry;
    },

    async listWaitlistEntries(userId) {
      return [...waitlistEntries.values()].filter((entry) => entry.user_id === userId && ['waiting', 'offered'].includes(entry.status));
    },

    async offerNextWaitlistEntry(tierId, now, offerDurationMs) {
      const tier = store.tiers.get(tierId);
      if (!tier) return undefined;
      for (const entry of waitlistEntries.values()) {
        if (entry.tier_id === tierId && entry.status === 'offered' && Date.parse(entry.offered_until) <= now) {
          tier.sold -= entry.quantity;
          entry.status = 'expired';
        }
      }
      const next = [...waitlistEntries.values()]
        .filter((entry) => entry.tier_id === tierId && entry.status === 'waiting')
        .sort((a, b) => a.created_at.localeCompare(b.created_at))[0];
      if (!next || tier.capacity - tier.sold < next.quantity) return undefined;
      tier.sold += next.quantity;
      next.status = 'offered';
      next.offered_until = new Date(now + offerDurationMs).toISOString();
      return next;
    },

    async acceptWaitlistOffer(id, userId, now) {
      const entry = waitlistEntries.get(id);
      if (!entry || entry.user_id !== userId || entry.status !== 'offered') {
        throw new DomainError('NOT_FOUND', 'Waitlist offer not found');
      }
      if (Date.parse(entry.offered_until) <= now) {
        store.tiers.get(entry.tier_id).sold -= entry.quantity;
        entry.status = 'expired';
        const error = new Error('OFFER_EXPIRED');
        error.code = 'OFFER_EXPIRED';
        throw error;
      }
      entry.status = 'accepted';
      const tier = store.tiers.get(entry.tier_id);
      const event = store.events.get(tier.eventId);
      const booking = {
        id: randomUUID(),
        reference: `WL-${randomUUID().replaceAll('-', '').slice(0, 8).toUpperCase()}`,
        userId,
        eventId: event.id,
        tierId: tier.id,
        quantity: entry.quantity,
        amountCents: tier.priceCents * entry.quantity,
        status: 'pending',
        createdAt: new Date(now).toISOString(),
        expiresAt: new Date(now + 10 * 60 * 1000).toISOString(),
      };
      booking.expiresAt = new Date(Date.parse(booking.createdAt) + 10 * 60 * 1000).toISOString();
      store.bookings.set(booking.id, booking);
      store.bookingsByReference.set(booking.reference, booking);
      return booking;
    },

    async expirePendingBookings(now) {
      const expired = [];
      for (const booking of store.bookings.values()) {
        if (booking.status === 'pending' && booking.expiresAt && Date.parse(booking.expiresAt) <= now) {
          cancelBooking(store, booking.reference);
          booking.cancelledAt = new Date(now).toISOString();
          booking.expiredAt = new Date(now).toISOString();
          expired.push(booking);
        }
      }
      return expired;
    },

    async checkIn(reference, eventId, checkedInAt) {
      const booking = findBookingByReference(store, reference);
      if (!booking || booking.eventId !== eventId || !['paid', 'checked_in'].includes(booking.status)) {
        throw new DomainError('INVALID_TICKET', 'Ticket is invalid');
      }
      if (booking.status === 'checked_in') return { accepted: false, checkedInAt: booking.checkedInAt };
      booking.status = 'checked_in';
      booking.checkedInAt = checkedInAt;
      return { accepted: true, booking };
    },
  };
}
