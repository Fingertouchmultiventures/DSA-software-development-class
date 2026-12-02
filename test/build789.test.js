import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { calculateRefund } from '../src/domain/refundPolicy.js';
import { createMemoryRepository } from '../src/repositories/memory.js';
import { createSqliteRepository } from '../src/repositories/sqlite.js';
import { createMockPaymentGateway } from '../src/lib/mockPaymentGateway.js';
import { hashPassword, verifyPassword } from '../src/lib/password.js';
import { signToken, verifyToken } from '../src/lib/token.js';
import { createTicketToken, verifyTicketToken } from '../src/lib/ticketToken.js';
import { encodeQr } from '../public/js/qr.js';
import { createEventService } from '../src/services/eventService.js';
import { createBookingService } from '../src/services/bookingService.js';
import { createWaitlistService } from '../src/services/waitlistService.js';
import { createCheckinService } from '../src/services/checkinService.js';
import { runMaintenance } from '../src/jobs/maintenance.js';

const authSecret = 'auth-secret-test-0123456789-abcdef';
const ticketSecret = 'ticket-secret-test-0123456789-abcdef';
const DAY = 24 * 60 * 60 * 1000;

describe('Build 7 authentication primitives', () => {
  it('hashes passwords with unique salts and verifies only the matching password', async () => {
    const first = await hashPassword('correct horse battery');
    const second = await hashPassword('correct horse battery');
    assert.notEqual(first, second);
    assert.equal(await verifyPassword('correct horse battery', first), true);
    assert.equal(await verifyPassword('wrong password', first), false);
  });

  it('signs expiring HS256 tokens and rejects edits, wrong algorithms, and expiry', () => {
    const now = 1_800_000_000_000;
    const token = signToken({ sub: 'user-1', role: 'attendee' }, authSecret, { now, expiresInSeconds: 30 });
    assert.equal(verifyToken(token, authSecret, { now }).sub, 'user-1');
    assert.throws(() => verifyToken(token, authSecret, { now: now + 31_000 }));
    assert.throws(() => verifyToken(`${token.slice(0, -1)}x`, authSecret, { now }));
    const [header, payload, signature] = token.split('.');
    const badHeader = Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url');
    assert.throws(() => verifyToken(`${badHeader}.${payload}.${signature}`, authSecret, { now }));
  });
});

describe('Build 8 refunds, waitlist, and maintenance', () => {
  it('applies exact refund boundaries and rejects started events', () => {
    const now = new Date('2026-01-01T00:00:00.000Z');
    const amountCents = 101;
    const refund = (days, hours = 0) => calculateRefund({
      amountCents,
      startsAt: new Date(now.getTime() + days * DAY + hours * 60 * 60 * 1000).toISOString(),
      now,
    });
    assert.equal(refund(7), 101);
    assert.equal(refund(6, 23), 50);
    assert.equal(refund(2), 50);
    assert.equal(refund(1, 23), 0);
    assert.throws(
      () => calculateRefund({ amountCents, startsAt: now.toISOString(), now }),
      (error) => error.code === 'EVENT_STARTED',
    );
  });

  it('offers freed seats FIFO, expires offers to the next attendee, and accepts a held offer', async () => {
    let current = Date.parse('2026-01-01T00:00:00.000Z');
    const now = () => current;
    const repository = createMemoryRepository({ now: () => new Date(current) });
    const events = createEventService(repository);
    const waitlist = createWaitlistService({ repository, now });
    const bookings = createBookingService(repository, createMockPaymentGateway(), {
      now: () => new Date(current),
      waitlistService: waitlist,
    });
    const event = await events.createEvent('organizer', {
      title: 'Queue event', city: 'Lagos', startsAt: new Date(current + 10 * DAY).toISOString(),
    });
    const tier = await events.addTier('organizer', event.id, {
      name: 'General', priceCents: 5000, capacity: 1,
    });
    await events.publishEvent('organizer', event.id);
    const purchased = await bookings.book('buyer', { tierId: tier.id, quantity: 1 });
    await bookings.pay('buyer', purchased.reference, { paymentToken: 'tok_success' });
    const first = await waitlist.join('first', { tierId: tier.id });
    await waitlist.join('second', { tierId: tier.id });
    await bookings.cancel('buyer', purchased.reference);
    assert.equal((await waitlist.list('first'))[0].status, 'offered');
    assert.equal((await repository.getTier(tier.id)).sold, 1);
    current += waitlist.offerDurationMs + 1;
    await waitlist.offerFreedSeats(tier.id);
    assert.equal((await waitlist.list('first')).length, 0);
    const secondOffer = (await waitlist.list('second'))[0];
    assert.equal(secondOffer.status, 'offered');
    const accepted = await waitlist.accept('second', secondOffer.id);
    assert.equal(accepted.status, 'pending');
    assert.equal(accepted.userId, 'second');
    assert.ok(first.id);
  });

  it('expires unpaid holds and never changes paid bookings', async () => {
    let current = Date.parse('2026-01-01T00:00:00.000Z');
    const now = () => current;
    const repository = createMemoryRepository({ now: () => new Date(current) });
    const events = createEventService(repository);
    const waitlist = createWaitlistService({ repository, now });
    const bookings = createBookingService(repository, createMockPaymentGateway(), {
      now: () => new Date(current),
      waitlistService: waitlist,
    });
    const event = await events.createEvent('organizer', {
      title: 'Expiry event', city: 'Lagos', startsAt: new Date(current + 10 * DAY).toISOString(),
    });
    const tier = await events.addTier('organizer', event.id, { name: 'General', priceCents: 1, capacity: 2 });
    await events.publishEvent('organizer', event.id);
    const pending = await bookings.book('attendee', { tierId: tier.id, quantity: 1 });
    const paid = await bookings.book('attendee', { tierId: tier.id, quantity: 1 });
    await bookings.pay('attendee', paid.reference, { paymentToken: 'tok_success' });
    current += 11 * 60 * 1000;
    const result = await runMaintenance({ repository, waitlistService: waitlist, now });
    assert.equal(result.expiredBookings, 1);
    assert.equal((await repository.getBooking(pending.reference)).status, 'cancelled');
    assert.equal((await repository.getBooking(paid.reference)).status, 'paid');
    await assert.rejects(
      () => bookings.pay('attendee', pending.reference, { paymentToken: 'tok_success' }),
      (error) => error.code === 'BOOKING_EXPIRED',
    );
  });
});

describe('Build 9 ticket signing and check-in', () => {
  it('signs only a reference and issue time, and rejects edited ticket tokens', () => {
    const token = createTicketToken('BOOKING-1', ticketSecret, 1234);
    assert.deepEqual(verifyTicketToken(token, ticketSecret), { reference: 'BOOKING-1', issuedAt: 1234 });
    assert.equal(verifyTicketToken(`${token}x`, ticketSecret), undefined);
    const payload = JSON.parse(Buffer.from(token.split('.')[0], 'base64url').toString('utf8'));
    assert.deepEqual(Object.keys(payload).sort(), ['issuedAt', 'reference']);
    assert.equal(encodeQr(token).length, 45);
  });

  it('admits a paid booking once and rejects the duplicate scan', async () => {
    const repository = createMemoryRepository();
    const events = createEventService(repository);
    const bookings = createBookingService(repository, createMockPaymentGateway());
    const event = await events.createEvent('organizer', {
      title: 'Door event', city: 'Abuja', startsAt: '2027-01-01T10:00:00Z',
    });
    const tier = await events.addTier('organizer', event.id, { name: 'General', priceCents: 20, capacity: 1 });
    await events.publishEvent('organizer', event.id);
    await repository.createUser({
      id: 'staff-member', email: 'staff@example.test', role: 'staff', passwordHash: 'test-hash',
    });
    await repository.assignStaff(event.id, 'staff-member');
    const booking = await bookings.book('attendee', { tierId: tier.id, quantity: 1 });
    await bookings.pay('attendee', booking.reference, { paymentToken: 'tok_success' });
    const checkin = createCheckinService({ repository, secret: ticketSecret });
    const { ticketToken } = await checkin.ticket('attendee', booking.reference);
    const result = await checkin.checkIn({ userId: 'staff-member', eventId: event.id, ticketToken });
    assert.equal(result.status, 'checked_in');
    await assert.rejects(
      () => checkin.checkIn({ userId: 'staff-member', eventId: event.id, ticketToken }),
      (error) => error.code === 'DUPLICATE_CHECKIN',
    );
    await assert.rejects(
      () => checkin.checkIn({ userId: 'staff-member', eventId: 'other-event', ticketToken }),
      (error) => error.code === 'FORBIDDEN',
    );
  });

  it('admits exactly one simultaneous SQLite check-in', async () => {
    const repository = createSqliteRepository();
    try {
      const events = createEventService(repository);
      const event = await events.createEvent('organizer', {
        title: 'Concurrent door event', city: 'Abuja', startsAt: '2027-01-01T10:00:00Z',
      });
      const tier = await events.addTier('organizer', event.id, { name: 'General', priceCents: 20, capacity: 1 });
      await events.publishEvent('organizer', event.id);
      await repository.createUser({
        id: 'staff-member', email: 'staff@example.test', role: 'staff', passwordHash: 'test-hash',
      });
      await repository.assignStaff(event.id, 'staff-member');
      const booking = await repository.createBooking(tier.id, 'attendee', 1);
      await repository.updateBookingStatus(booking.reference, 'paid');
      const service = createCheckinService({ repository, secret: ticketSecret });
      const ticketToken = createTicketToken(booking.reference, ticketSecret);
      const outcomes = await Promise.allSettled([
        service.checkIn({ userId: 'staff-member', eventId: event.id, ticketToken }),
        service.checkIn({ userId: 'staff-member', eventId: event.id, ticketToken }),
      ]);
      assert.equal(outcomes.filter((result) => result.status === 'fulfilled').length, 1);
      assert.equal(outcomes.filter((result) => result.status === 'rejected').length, 1);
    } finally {
      repository.close();
    }
  });
});
