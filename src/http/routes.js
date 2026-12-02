import { requireRole, requireUser } from './guards.js';

function sendJson(response, status, value) {
  const body = Buffer.from(JSON.stringify(value));
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': body.length,
    'x-content-type-options': 'nosniff',
  });
  response.end(body);
}

function optionalUserId(request) {
  return request.user?.sub;
}

function toNumber(value) {
  return value === undefined || value === '' ? undefined : Number(value);
}

function toBoolean(value) {
  if (value === undefined) return undefined;
  if (value === 'true' || value === '1') return true;
  if (value === 'false' || value === '0') return false;
  return value;
}

function searchCriteria(query) {
  return {
    q: query.get('q') ?? undefined,
    city: query.get('city') ?? undefined,
    from: query.get('from') ?? undefined,
    to: query.get('to') ?? undefined,
    maxPriceCents: toNumber(query.get('maxPriceCents') ?? undefined),
    onlyAvailable: toBoolean(query.get('onlyAvailable') ?? undefined),
  };
}

export function registerApiRoutes(router, {
  eventService, bookingService, authService, waitlistService, checkinService,
}) {
  router.add('POST', '/api/auth/signup', async ({ response, body }) => {
    sendJson(response, 201, await authService.signup(body));
  });
  router.add('POST', '/api/auth/login', async ({ response, body }) => {
    sendJson(response, 200, await authService.login(body));
  });
  router.add('GET', '/api/auth/me', async ({ request, response }) => {
    const identity = requireUser(request);
    sendJson(response, 200, { user: await authService.getUser(identity.sub) });
  });

  router.add('POST', '/api/events', async ({ request, response, body }) => {
    const identity = requireRole(request, 'organizer');
    const event = await eventService.createEvent(identity.sub, body);
    sendJson(response, 201, event);
  });

  router.add('GET', '/api/events', async ({ response, searchParams }) => {
    const events = await eventService.searchPublishedEvents(
      searchCriteria(searchParams),
      searchParams.get('sort') || 'date',
    );
    sendJson(response, 200, { events });
  });

  router.add('GET', '/api/events/:id', async ({ request, response, params }) => {
    const event = await eventService.getEvent(optionalUserId(request), params.id);
    sendJson(response, 200, event);
  });

  router.add('POST', '/api/events/:id/tiers', async ({ request, response, params, body }) => {
    const identity = requireRole(request, 'organizer');
    const tier = await eventService.addTier(identity.sub, params.id, body);
    sendJson(response, 201, tier);
  });

  router.add('POST', '/api/events/:id/publish', async ({ request, response, params }) => {
    const identity = requireRole(request, 'organizer');
    const event = await eventService.publishEvent(identity.sub, params.id);
    sendJson(response, 200, event);
  });

  router.add('POST', '/api/events/:id/unpublish', async ({ request, response, params }) => {
    const identity = requireRole(request, 'organizer');
    const event = await eventService.unpublishEvent(identity.sub, params.id);
    sendJson(response, 200, event);
  });
  router.add('POST', '/api/events/:id/staff', async ({ request, response, params, body }) => {
    const identity = requireRole(request, 'organizer');
    sendJson(response, 201, await eventService.assignStaff(identity.sub, params.id, body?.staffId));
  });

  router.add('POST', '/api/bookings', async ({ request, response, body }) => {
    const identity = requireRole(request, 'attendee');
    const booking = await bookingService.book(identity.sub, body);
    sendJson(response, 201, booking);
  });

  router.add('GET', '/api/bookings', async ({ request, response }) => {
    const identity = requireRole(request, 'attendee');
    sendJson(response, 200, { bookings: await bookingService.listBookings(identity.sub) });
  });

  router.add('GET', '/api/bookings/:reference/refund-quote', async ({ request, response, params }) => {
    const identity = requireRole(request, 'attendee');
    sendJson(response, 200, await bookingService.refundQuote(identity.sub, params.reference));
  });

  router.add('GET', '/api/bookings/:reference/ticket', async ({ request, response, params }) => {
    const identity = requireRole(request, 'attendee');
    sendJson(response, 200, await checkinService.ticket(identity.sub, params.reference));
  });

  router.add('GET', '/api/bookings/:reference', async ({ request, response, params }) => {
    const identity = requireRole(request, 'attendee');
    const booking = await bookingService.getBooking(identity.sub, params.reference);
    sendJson(response, 200, booking);
  });

  router.add('POST', '/api/bookings/:reference/pay', async ({ request, response, params, body }) => {
    const identity = requireRole(request, 'attendee');
    const booking = await bookingService.pay(identity.sub, params.reference, body);
    sendJson(response, 200, booking);
  });

  router.add('POST', '/api/bookings/:reference/cancel', async ({ request, response, params }) => {
    const identity = requireRole(request, 'attendee');
    const booking = await bookingService.cancel(identity.sub, params.reference);
    sendJson(response, 200, booking);
  });

  router.add('POST', '/api/waitlist', async ({ request, response, body }) => {
    const identity = requireRole(request, 'attendee');
    sendJson(response, 201, await waitlistService.join(identity.sub, body));
  });
  router.add('GET', '/api/waitlist/offers', async ({ request, response }) => {
    const identity = requireRole(request, 'attendee');
    sendJson(response, 200, { offers: await waitlistService.list(identity.sub) });
  });
  router.add('POST', '/api/waitlist/offers/:id/accept', async ({ request, response, params }) => {
    const identity = requireRole(request, 'attendee');
    sendJson(response, 201, await waitlistService.accept(identity.sub, params.id));
  });
  router.add('POST', '/api/checkin', async ({ request, response, body }) => {
    const identity = requireRole(request, 'staff');
    sendJson(response, 200, await checkinService.checkIn({ ...body, userId: identity.sub }));
  });

  return router;
}
