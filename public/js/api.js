import { mockBookings, mockEvents } from './mockData.js';

function summarizeEvent(event) {
  let minPriceCents = null;
  let seatsLeft = 0;
  for (const tier of event.tiers) {
    if (minPriceCents === null || tier.priceCents < minPriceCents) {
      minPriceCents = tier.priceCents;
    }
    seatsLeft += (tier.capacity - tier.sold) * tier.guestsPerUnit;
  }
  return {
    id: event.id,
    title: event.title,
    city: event.city,
    venue: event.venue,
    startsAt: event.startsAt,
    status: event.status,
    tierCount: event.tiers.length,
    minPriceCents,
    seatsLeft,
  };
}

function makeError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

export async function listEvents({ q = '', city = '', maxPriceCents, sort = 'date' } = {}) {
  const text = q.trim().toLowerCase();
  const cityText = city.trim().toLowerCase();

  let list = mockEvents
    .filter((event) => event.status === 'published')
    .map(summarizeEvent)
    .filter((event) => {
      if (text && !`${event.title} ${event.venue}`.toLowerCase().includes(text)) return false;
      if (cityText && event.city.toLowerCase() !== cityText) return false;
      if (Number.isInteger(maxPriceCents) && (event.minPriceCents === null || event.minPriceCents > maxPriceCents)) {
        return false;
      }
      return true;
    });

  list = [...list].sort((a, b) => {
    if (sort === 'price') {
      return (a.minPriceCents ?? Infinity) - (b.minPriceCents ?? Infinity) || a.title.localeCompare(b.title);
    }
    if (sort === 'availability') {
      return b.seatsLeft - a.seatsLeft || a.title.localeCompare(b.title);
    }
    return new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime() || a.title.localeCompare(b.title);
  });

  return { events: list };
}

export async function getEvent(eventId) {
  const event = mockEvents.find((item) => item.id === eventId && item.status === 'published');
  if (!event) throw makeError('NOT_FOUND', 'Event not found');
  return structuredClone(event);
}

export async function createBooking({ tierId, quantity }) {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
    throw makeError('VALIDATION', 'Quantity must be between 1 and 10');
  }
  for (const event of mockEvents) {
    const tier = event.tiers.find((item) => item.id === tierId);
    if (!tier) continue;
    const left = tier.capacity - tier.sold;
    if (quantity > left) {
      throw makeError('SOLD_OUT', left === 0 ? `${tier.name} is sold out` : `Only ${left} ticket(s) left`);
    }
    tier.sold += quantity;
    const reference = `BK-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    const booking = {
      id: `bk-${Date.now()}`,
      reference,
      userId: 'mock-attendee',
      eventId: event.id,
      tierId: tier.id,
      quantity,
      amountCents: tier.priceCents * quantity,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    mockBookings.set(reference, booking);
    return structuredClone(booking);
  }
  throw makeError('NOT_FOUND', 'Ticket tier not found');
}

export async function pay(reference, { paymentToken }) {
  const booking = mockBookings.get(reference);
  if (!booking) throw makeError('NOT_FOUND', 'Booking not found');
  if (booking.status !== 'pending') {
    throw makeError('INVALID_TRANSITION', `Booking is already ${booking.status}`);
  }
  if (paymentToken === 'tok_declined') {
    throw makeError('PAYMENT_DECLINED', 'Card was declined. Please check your card or try another option.');
  }
  if (paymentToken !== 'tok_success') {
    throw makeError('VALIDATION', 'Unsupported mock payment token');
  }
  booking.status = 'paid';
  return structuredClone(booking);
}
