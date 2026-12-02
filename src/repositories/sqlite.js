import { DomainError } from '../domain/errors.js';
import { newId, newReference } from '../domain/ids.js';
import {
  requireDate,
  requireQuantity,
  requireRecord,
  requireText,
  requireWholeNumber,
} from '../domain/validation.js';
import { openDatabase } from '../db/connection.js';

function toEvent(row, tierIds = []) {
  if (!row) return undefined;
  return {
    id: row.id,
    organizerId: row.organizer_id,
    title: row.title,
    city: row.city,
    venue: row.venue,
    startsAt: row.starts_at,
    hallCapacity: row.hall_capacity ?? undefined,
    status: row.status,
    tierIds,
  };
}

function toTier(row) {
  if (!row) return undefined;
  return {
    id: row.id,
    eventId: row.event_id,
    name: row.name,
    priceCents: row.price_cents,
    capacity: row.capacity,
    sold: row.sold,
    guestsPerUnit: row.guests_per_unit,
  };
}

function toBooking(row) {
  if (!row) return undefined;
  return {
    id: row.id,
    reference: row.reference,
    userId: row.user_id,
    eventId: row.event_id,
    tierId: row.tier_id,
    quantity: row.quantity,
    amountCents: row.amount_cents,
    status: row.status,
    createdAt: row.created_at,
    ...(row.paid_at ? { paidAt: row.paid_at } : {}),
    ...(row.expires_at ? { expiresAt: row.expires_at } : {}),
    ...(row.cancelled_at ? { cancelledAt: row.cancelled_at } : {}),
    ...(row.expired_at ? { expiredAt: row.expired_at } : {}),
    ...(row.refund_amount_cents !== null && row.refund_amount_cents !== undefined
      ? { refundAmountCents: row.refund_amount_cents }
      : {}),
    ...(row.checked_in_at ? { checkedInAt: row.checked_in_at } : {}),
  };
}

function seatsLeft(tier) {
  return tier.capacity - tier.sold;
}

function requireVenue(value) {
  if (typeof value !== 'string') {
    throw new DomainError('VALIDATION', 'Venue must be text');
  }
  return value.trim();
}

export function createSqliteRepository({
  path,
  db = openDatabase(path),
} = {}) {
  const sql = {
    ensureUser: db.prepare('INSERT OR IGNORE INTO users (id) VALUES (?)'),
    insertAccount: db.prepare(
      'INSERT INTO users (id, email, role, password_hash) VALUES (?, ?, ?, ?)',
    ),
    findUserByEmail: db.prepare('SELECT id, email, role, password_hash FROM users WHERE email = ?'),
    findUserById: db.prepare('SELECT id, email, role FROM users WHERE id = ?'),
    insertEvent: db.prepare(
      `INSERT INTO events
        (id, organizer_id, title, city, venue, starts_at, hall_capacity, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ),
    findEvent: db.prepare('SELECT * FROM events WHERE id = ?'),
    listEvents: db.prepare('SELECT * FROM events ORDER BY rowid'),
    insertTier: db.prepare(
      `INSERT INTO ticket_tiers
        (id, event_id, name, price_cents, capacity, sold, guests_per_unit)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ),
    findTier: db.prepare('SELECT * FROM ticket_tiers WHERE id = ?'),
    listTiersForEvent: db.prepare(
      'SELECT * FROM ticket_tiers WHERE event_id = ? ORDER BY rowid',
    ),
    publishEvent: db.prepare(
      `UPDATE events SET status = 'published'
       WHERE id = ? AND status = 'draft'`,
    ),
    unpublishEvent: db.prepare(
      `UPDATE events SET status = 'draft'
       WHERE id = ? AND status = 'published'`,
    ),
    reserveSeats: db.prepare(
      'UPDATE ticket_tiers SET sold = sold + ? WHERE id = ? AND sold + ? <= capacity',
    ),
    releaseSeats: db.prepare(
      'UPDATE ticket_tiers SET sold = sold - ? WHERE id = ? AND sold >= ?',
    ),
    insertBooking: db.prepare(
      `INSERT INTO bookings
        (id, reference, user_id, event_id, tier_id, quantity, amount_cents, status, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ),
    findBooking: db.prepare('SELECT * FROM bookings WHERE reference = ?'),
    listBookings: db.prepare('SELECT * FROM bookings ORDER BY rowid'),
    cancelBooking: db.prepare(
      `UPDATE bookings SET status = 'cancelled'
       WHERE reference = ? AND status IN ('pending', 'paid')`,
    ),
    updateBookingStatus: db.prepare(
      'UPDATE bookings SET status = ? WHERE reference = ?',
    ),
    markPaid: db.prepare(
      "UPDATE bookings SET status = 'paid', paid_at = ? WHERE reference = ? AND status = 'pending'",
    ),
    updateBooking: db.prepare(
      `UPDATE bookings SET status = ?, cancelled_at = ?, refund_amount_cents = ?
       WHERE reference = ? AND status = ?`,
    ),
    expiredPending: db.prepare(
      "SELECT * FROM bookings WHERE status = 'pending' AND expires_at <= ? ORDER BY expires_at",
    ),
    markExpired: db.prepare(
      "UPDATE bookings SET status = 'cancelled', cancelled_at = ?, expired_at = ?, refund_amount_cents = 0 WHERE reference = ? AND status = 'pending'",
    ),
    findWaitlist: db.prepare('SELECT * FROM waitlist_entries WHERE id = ?'),
    listUserWaitlist: db.prepare(
      "SELECT * FROM waitlist_entries WHERE user_id = ? AND status IN ('waiting', 'offered') ORDER BY created_at",
    ),
    nextWaitlistEntry: db.prepare(
      "SELECT * FROM waitlist_entries WHERE tier_id = ? AND status = 'waiting' ORDER BY created_at, rowid LIMIT 1",
    ),
    insertWaitlist: db.prepare(
      'INSERT INTO waitlist_entries (id, user_id, tier_id, quantity, status, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    ),
    changeWaitlist: db.prepare(
      'UPDATE waitlist_entries SET status = ?, offered_until = ? WHERE id = ? AND status = ?',
    ),
    expireWaitlistOffers: db.prepare(
      "SELECT * FROM waitlist_entries WHERE tier_id = ? AND status = 'offered' AND offered_until <= ?",
    ),
    checkin: db.prepare(
      "UPDATE bookings SET status = 'checked_in', checked_in_at = ? WHERE reference = ? AND event_id = ? AND status = 'paid'",
    ),
    assignStaff: db.prepare('INSERT OR IGNORE INTO event_staff (event_id, user_id) VALUES (?, ?)'),
    findStaffAssignment: db.prepare('SELECT 1 FROM event_staff WHERE event_id = ? AND user_id = ?'),
  };

  function transaction(operation) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = operation();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function eventById(id) {
    const row = sql.findEvent.get(id);
    if (!row) return undefined;
    const tierIds = sql.listTiersForEvent.all(id).map((tier) => tier.id);
    return toEvent(row, tierIds);
  }

  function tiersForEvent(eventId) {
    return sql.listTiersForEvent.all(eventId).map(toTier);
  }

  function bookingByReference(reference) {
    return toBooking(sql.findBooking.get(reference));
  }

  return {
    async createEvent(details) {
      requireRecord(details, 'event details');
      const title = requireText(details.title, 'Title');
      const city = requireText(details.city, 'City');
      const organizerId = requireText(details.organizerId, 'organizerId');
      const venue = requireVenue(details.venue ?? '');
      const startsAt = requireDate(details.startsAt, 'startsAt');
      const hallCapacity = details.hallCapacity === undefined
        ? null
        : requireWholeNumber(details.hallCapacity, 'hallCapacity', 1);
      const event = {
        id: newId(),
        organizerId,
        title,
        city,
        venue,
        startsAt,
        hallCapacity: hallCapacity ?? undefined,
        status: 'draft',
        tierIds: [],
      };

      transaction(() => {
        sql.ensureUser.run(organizerId);
        sql.insertEvent.run(
          event.id,
          organizerId,
          title,
          city,
          venue,
          startsAt,
          hallCapacity,
          event.status,
        );
      });
      return event;
    },

    async getEvent(id) {
      requireText(id, 'eventId');
      return eventById(id);
    },

    async listEvents({ publishedOnly = true } = {}) {
      if (typeof publishedOnly !== 'boolean') {
        throw new DomainError('VALIDATION', 'publishedOnly must be a boolean');
      }

      return sql.listEvents.all()
        .map((row) => {
          const event = toEvent(row);
          const tiers = tiersForEvent(event.id);
          let minPriceCents = null;
          let available = 0;
          for (const tier of tiers) {
            minPriceCents = minPriceCents === null
              ? tier.priceCents
              : Math.min(minPriceCents, tier.priceCents);
            available += seatsLeft(tier) * tier.guestsPerUnit;
          }
          return {
            id: event.id,
            title: event.title,
            city: event.city,
            venue: event.venue,
            startsAt: event.startsAt,
            status: event.status,
            hallCapacity: event.hallCapacity,
            tierCount: tiers.length,
            minPriceCents,
            seatsLeft: available,
          };
        })
        .filter((event) => !publishedOnly || event.status === 'published');
    },

    async addTier(eventId, details) {
      requireText(eventId, 'eventId');
      requireRecord(details, 'tier details');
      const event = eventById(eventId);
      if (!event) throw new DomainError('NOT_FOUND', 'Event not found');
      if (event.status !== 'draft') {
        throw new DomainError('INVALID_STATE', 'Ticket tiers can only be added to draft events');
      }

      const name = requireText(details.name, 'Tier name');
      const priceCents = requireWholeNumber(details.priceCents, 'priceCents', 0);
      const capacity = requireWholeNumber(details.capacity, 'capacity', 1);
      const guestsPerUnit = details.guestsPerUnit === undefined
        ? 1
        : requireWholeNumber(details.guestsPerUnit, 'guestsPerUnit', 1);
      const tiers = tiersForEvent(eventId);
      const alreadyAllocated = tiers.reduce(
        (total, tier) => total + tier.capacity * tier.guestsPerUnit,
        0,
      );
      const requestedPlaces = capacity * guestsPerUnit;
      if (
        !Number.isSafeInteger(requestedPlaces)
        || !Number.isSafeInteger(alreadyAllocated + requestedPlaces)
      ) {
        throw new DomainError(
          'VALIDATION',
          'tier capacity in attendee places must be a safe whole number',
        );
      }
      if (
        event.hallCapacity !== undefined
        && alreadyAllocated + requestedPlaces > event.hallCapacity
      ) {
        throw new DomainError(
          'CAPACITY_EXCEEDED',
          `Ticket tiers cannot allocate more than the hall capacity of ${event.hallCapacity}`,
        );
      }

      const tier = {
        id: newId(),
        eventId,
        name,
        priceCents,
        capacity,
        sold: 0,
        guestsPerUnit,
      };
      sql.insertTier.run(
        tier.id,
        eventId,
        name,
        priceCents,
        capacity,
        tier.sold,
        guestsPerUnit,
      );
      return tier;
    },

    async getTier(id) {
      requireText(id, 'tierId');
      return toTier(sql.findTier.get(id));
    },

    async listTiersForEvent(eventId) {
      requireText(eventId, 'eventId');
      if (!sql.findEvent.get(eventId)) return undefined;
      return tiersForEvent(eventId);
    },

    async publishEvent(id) {
      requireText(id, 'eventId');
      const event = eventById(id);
      if (!event) throw new DomainError('NOT_FOUND', 'Event not found');
      if (event.status !== 'draft') {
        throw new DomainError('INVALID_STATE', 'Only draft events can be published');
      }
      if (event.tierIds.length === 0) {
        throw new DomainError(
          'INVALID_STATE',
          'An event needs at least one ticket tier before publishing',
        );
      }
      if (sql.publishEvent.run(id).changes !== 1) {
        throw new DomainError('INVALID_STATE', 'Only draft events can be published');
      }
      return eventById(id);
    },

    async unpublishEvent(id) {
      requireText(id, 'eventId');
      const event = eventById(id);
      if (!event) throw new DomainError('NOT_FOUND', 'Event not found');
      if (event.status !== 'published') {
        throw new DomainError('INVALID_STATE', 'Only published events can be unpublished');
      }
      if (sql.unpublishEvent.run(id).changes !== 1) {
        throw new DomainError('INVALID_STATE', 'Only published events can be unpublished');
      }
      return eventById(id);
    },

    async createBooking(tierId, userId, quantity) {
      requireText(tierId, 'tierId');
      userId = requireText(userId, 'userId');
      requireQuantity(quantity);

      const tier = toTier(sql.findTier.get(tierId));
      if (!tier) throw new DomainError('NOT_FOUND', 'Ticket tier not found');
      const amountCents = tier.priceCents * quantity;
      if (!Number.isSafeInteger(amountCents)) {
        throw new DomainError(
          'VALIDATION',
          'booking total must be a whole number of safe cents',
        );
      }
      const createdAt = new Date().toISOString();
      const eventRow = sql.findEvent.get(tier.eventId);
      if (!eventRow) throw new DomainError('NOT_FOUND', 'Event not found');

      const booking = {
        id: newId(),
        reference: newReference(),
        userId,
        eventId: tier.eventId,
        tierId,
        quantity,
        amountCents,
        status: 'pending',
        createdAt,
        expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
      };

      return transaction(() => {
        sql.ensureUser.run(userId);
        const reservation = sql.reserveSeats.run(quantity, tierId, quantity);
        if (reservation.changes !== 1) {
          const currentTier = toTier(sql.findTier.get(tierId));
          if (!currentTier) throw new DomainError('NOT_FOUND', 'Ticket tier not found');
          const left = seatsLeft(currentTier);
          const message = left <= 0
            ? `${currentTier.name} is sold out`
            : `Only ${left} ticket(s) left in ${currentTier.name}`;
          throw new DomainError('SOLD_OUT', message, { seatsLeft: left });
        }
        sql.insertBooking.run(
          booking.id,
          booking.reference,
          userId,
          tier.eventId,
          tierId,
          quantity,
          amountCents,
          booking.status,
          createdAt,
          booking.expiresAt,
        );
        return booking;
      });
    },

    async getBooking(reference) {
      requireText(reference, 'reference');
      return bookingByReference(reference);
    },

    async listBookings() {
      return sql.listBookings.all().map(toBooking);
    },

    async cancelBooking(reference) {
      requireText(reference, 'reference');
      return transaction(() => {
        const booking = bookingByReference(reference);
        if (!booking) throw new DomainError('NOT_FOUND', 'Booking not found');
        if (booking.status !== 'pending' && booking.status !== 'paid') {
          throw new DomainError(
            'INVALID_STATE',
            `A ${booking.status} booking cannot be cancelled`,
          );
        }
        const released = sql.releaseSeats.run(
          booking.quantity,
          booking.tierId,
          booking.quantity,
        );
        if (released.changes !== 1) {
          throw new DomainError('INVALID_STATE', 'Booking seats could not be released');
        }
        sql.cancelBooking.run(reference);
        return bookingByReference(reference);
      });
    },

    async updateBookingStatus(reference, status) {
      requireText(reference, 'reference');
      sql.updateBookingStatus.run(status, reference);
      return bookingByReference(reference);
    },

    async createUser({ id, email, role, passwordHash }) {
      try {
        sql.insertAccount.run(id, email, role, passwordHash);
      } catch (error) {
        if (String(error.message).includes('users.email')) {
          throw new DomainError('EMAIL_TAKEN', 'Email is already registered');
        }
        throw error;
      }
      return sql.findUserById.get(id);
    },

    async getUserByEmail(email) {
      return sql.findUserByEmail.get(email);
    },

    async getUserById(id) {
      return sql.findUserById.get(id);
    },

    async assignStaff(eventId, userId) {
      sql.assignStaff.run(eventId, userId);
    },

    async isStaffAssigned(eventId, userId) {
      return Boolean(sql.findStaffAssignment.get(eventId, userId));
    },

    async markBookingPaid(reference, paidAt) {
      if (sql.markPaid.run(paidAt, reference).changes !== 1) {
        throw new DomainError('INVALID_TRANSITION', 'Booking is no longer pending');
      }
      return bookingByReference(reference);
    },

    async cancelBookingWithRefund(reference, refundAmountCents, cancelledAt) {
      return transaction(() => {
        const booking = bookingByReference(reference);
        if (!booking) throw new DomainError('NOT_FOUND', 'Booking not found');
        const expectedStatus = booking.status;
        if (!['pending', 'paid'].includes(expectedStatus)) {
          throw new DomainError('INVALID_TRANSITION', 'Booking cannot be cancelled again');
        }
        if (sql.updateBooking.run('cancelled', cancelledAt, refundAmountCents, reference, expectedStatus).changes !== 1) {
          throw new DomainError('INVALID_TRANSITION', 'Booking is no longer cancellable');
        }
        const released = sql.releaseSeats.run(booking.quantity, booking.tierId, booking.quantity);
        if (released.changes !== 1) throw new DomainError('INVALID_STATE', 'Booking seats could not be released');
        return bookingByReference(reference);
      });
    },

    async createWaitlistEntry({ id, userId, tierId, quantity, createdAt }) {
      try {
        sql.insertWaitlist.run(id, userId, tierId, quantity, 'waiting', createdAt);
      } catch (error) {
        if (String(error.message).includes('waitlist_entries.user_id')) {
          throw new DomainError('ALREADY_ON_WAITLIST', 'You are already on this waitlist');
        }
        throw error;
      }
      return sql.findWaitlist.get(id);
    },

    async listWaitlistEntries(userId) {
      return sql.listUserWaitlist.all(userId);
    },

    async offerNextWaitlistEntry(tierId, now, offerDurationMs) {
      return transaction(() => {
        const nowText = new Date(now).toISOString();
        for (const expired of sql.expireWaitlistOffers.all(tierId, nowText)) {
          sql.releaseSeats.run(expired.quantity, tierId, expired.quantity);
          sql.changeWaitlist.run('expired', expired.offered_until, expired.id, 'offered');
        }
        const currentTier = toTier(sql.findTier.get(tierId));
        if (!currentTier || seatsLeft(currentTier) <= 0) return undefined;
        const first = sql.nextWaitlistEntry.get(tierId);
        if (!first || first.quantity > seatsLeft(currentTier)) return undefined;
        if (sql.reserveSeats.run(first.quantity, tierId, first.quantity).changes !== 1) return undefined;
        const offeredUntil = new Date(now + offerDurationMs).toISOString();
        sql.changeWaitlist.run('offered', offeredUntil, first.id, 'waiting');
        return { ...first, status: 'offered', offered_until: offeredUntil };
      });
    },

    async acceptWaitlistOffer(id, userId, now) {
      const result = transaction(() => {
        const entry = sql.findWaitlist.get(id);
        if (!entry || entry.user_id !== userId || entry.status !== 'offered') {
          throw new DomainError('NOT_FOUND', 'Waitlist offer not found');
        }
        if (entry.offered_until <= new Date(now).toISOString()) {
          sql.releaseSeats.run(entry.quantity, entry.tier_id, entry.quantity);
          sql.changeWaitlist.run('expired', entry.offered_until, id, 'offered');
          return { expired: true, tierId: entry.tier_id };
        }
        const tier = toTier(sql.findTier.get(entry.tier_id));
        const eventRow = sql.findEvent.get(tier.eventId);
        const event = toEvent(eventRow);
        const booking = {
          id: newId(),
          reference: newReference(),
          userId,
          tierId: tier.id,
          quantity: entry.quantity,
          amountCents: tier.priceCents * entry.quantity,
          status: 'pending',
          createdAt: new Date(now).toISOString(),
          expiresAt: new Date(now + 10 * 60 * 1000).toISOString(),
        };
        sql.ensureUser.run(userId);
        sql.insertBooking.run(
          booking.id, booking.reference, userId, event.id, tier.id, booking.quantity,
          booking.amountCents, booking.status, booking.createdAt, booking.expiresAt,
        );
        sql.changeWaitlist.run('accepted', entry.offered_until, id, 'offered');
        return { booking, tierId: tier.id };
      });
      if (result.expired) {
        await this.offerNextWaitlistEntry(result.tierId, now, 15 * 60 * 1000);
        throw new DomainError('OFFER_EXPIRED', 'Waitlist offer has expired');
      }
      result.booking.tierId = result.tierId;
      return result.booking;
    },

    async expirePendingBookings(now) {
      return transaction(() => {
        const nowText = new Date(now).toISOString();
        const expired = sql.expiredPending.all(nowText).map(toBooking);
        for (const booking of expired) {
          if (sql.markExpired.run(nowText, nowText, booking.reference).changes !== 1) continue;
          const release = sql.releaseSeats.run(booking.quantity, booking.tierId, booking.quantity);
          if (release.changes !== 1) throw new DomainError('INVALID_STATE', 'Expired booking seats could not be released');
          booking.status = 'cancelled';
          booking.cancelledAt = nowText;
          booking.expiredAt = nowText;
        }
        return expired;
      });
    },

    async checkIn(reference, eventId, checkedInAt) {
      return transaction(() => {
        const changes = sql.checkin.run(checkedInAt, reference, eventId).changes;
        if (changes === 1) return { accepted: true, booking: bookingByReference(reference) };
        const booking = bookingByReference(reference);
        if (!booking) throw new DomainError('INVALID_TICKET', 'Ticket is invalid');
        if (booking.eventId !== eventId) throw new DomainError('INVALID_TICKET', 'Ticket is for another event');
        if (booking.status === 'checked_in') {
          return { accepted: false, checkedInAt: booking.checkedInAt };
        }
        throw new DomainError('INVALID_TICKET', 'Ticket is not valid for check-in');
      });
    },

    close() {
      if (db.isOpen) db.close();
    },
  };
}
