import { mockBookings, mockEvents } from './mockData.js';

function browserSessionToken() {
  return typeof window === 'undefined' ? null : window.sessionStorage.getItem('accessToken');
}

async function request(path, { method = 'GET', body } = {}) {
  const headers = {};
  const token = browserSessionToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const value = await response.json();
  if (!response.ok) {
    const error = new Error(value.error?.message ?? 'Request failed');
    error.code = value.error?.code ?? 'HTTP_ERROR';
    error.status = response.status;
    throw error;
  }
  return value;
}

const isBrowser = () => typeof window !== 'undefined';
const hasLiveSession = () => isBrowser() && Boolean(browserSessionToken());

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
  if (hasLiveSession()) {
    const query = new URLSearchParams({ q, city, sort });
    if (Number.isInteger(maxPriceCents)) query.set('maxPriceCents', String(maxPriceCents));
    return request(`/api/events?${query}`);
  }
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
  if (hasLiveSession()) return request(`/api/events/${encodeURIComponent(eventId)}`);
  const event = mockEvents.find((item) => item.id === eventId && item.status === 'published');
  if (!event) throw makeError('NOT_FOUND', 'Event not found');
  return structuredClone(event);
}

export async function createBooking({ tierId, quantity }) {
  if (hasLiveSession()) return request('/api/bookings', { method: 'POST', body: { tierId, quantity } });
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
  if (hasLiveSession()) {
    return request(`/api/bookings/${encodeURIComponent(reference)}/pay`, {
      method: 'POST',
      body: { paymentToken },
    });
  }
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

export async function signup(details) {
  return request('/api/auth/signup', { method: 'POST', body: details });
}

export async function login(details) {
  return request('/api/auth/login', { method: 'POST', body: details });
}

export async function currentUser() {
  return request('/api/auth/me');
}

export async function createEvent(details) {
  return request('/api/events', { method: 'POST', body: details });
}

export async function createTier(eventId, details) {
  return request(`/api/events/${encodeURIComponent(eventId)}/tiers`, { method: 'POST', body: details });
}

export async function publishEvent(eventId) {
  return request(`/api/events/${encodeURIComponent(eventId)}/publish`, { method: 'POST' });
}

export async function assignStaff(eventId, staffId) {
  return request(`/api/events/${encodeURIComponent(eventId)}/staff`, {
    method: 'POST',
    body: { staffId },
  });
}

export async function listBookings() {
  return request('/api/bookings');
}

export async function refundQuote(reference) {
  return request(`/api/bookings/${encodeURIComponent(reference)}/refund-quote`);
}

export async function cancelBooking(reference) {
  return request(`/api/bookings/${encodeURIComponent(reference)}/cancel`, { method: 'POST' });
}

export async function joinWaitlist({ tierId, quantity = 1 }) {
  return request('/api/waitlist', { method: 'POST', body: { tierId, quantity } });
}

export async function listWaitlistOffers() {
  return request('/api/waitlist/offers');
}

export async function acceptWaitlistOffer(id) {
  return request(`/api/waitlist/offers/${encodeURIComponent(id)}/accept`, { method: 'POST' });
}

export async function getTicket(reference) {
  return request(`/api/bookings/${encodeURIComponent(reference)}/ticket`);
}

export async function checkInTicket({ eventId, ticketToken }) {
  return request('/api/checkin', { method: 'POST', body: { eventId, ticketToken } });
}
