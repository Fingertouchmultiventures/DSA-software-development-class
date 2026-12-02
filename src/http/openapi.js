// The API description in OpenAPI 3.1 format, served at GET /openapi.json.
// public/docs.html turns it into the readable docs at /docs.html.
// When you add or change a route in routes.js, change it here too:
// test/openapi.test.js fails if a documented route does not exist.

const json = (schema) => ({ content: { 'application/json': { schema } } });
const ref = (name) => ({ $ref: `#/components/schemas/${name}` });

const errorResponse = (description, codes) => ({
  description: `${description} Possible codes: ${codes.map((code) => `\`${code}\``).join(', ')}.`,
  ...json(ref('Error')),
});

const asUser = [{ BearerAuth: [] }];
const anyone = [];
const eventIdParam = { name: 'id', in: 'path', required: true, description: 'Event id', schema: { type: 'string' } };
const referenceParam = {
  name: 'reference',
  in: 'path',
  required: true,
  description: 'Booking reference, for example `A4WMMBBT`',
  schema: { type: 'string' },
};

const errors = {
  validation: errorResponse('The input is missing or wrong.', ['VALIDATION', 'INVALID_JSON']),
  unauthenticated: errorResponse('A valid bearer token is required.', ['UNAUTHENTICATED']),
  forbidden: errorResponse('You are not the owner.', ['FORBIDDEN']),
  notFound: errorResponse('It does not exist (or is a draft you cannot see).', ['NOT_FOUND']),
};

export const openApiDocument = {
  openapi: '3.1.0',
  info: {
    title: 'Event Ticketing API',
    version: '0.5.0',
    description: [
      'Event ticketing API for organizers, attendees, and staff.',
      '',
      'Since Build 5, data is stored in **SQLite** (`data/ticketing.db`) and survives a restart. When many people book the last seats at the same moment, a conditional SQL update atomically lets exactly enough succeed and the rest get `SOLD_OUT`.',
      '',
      '**Authentication.** Sign up or log in, then send the returned token as `Authorization: Bearer <token>`.',
      '',
      '**Money** is always a whole number of the smallest unit (kobo or cents): `500000` is 5,000.00.',
      '',
      '**Errors** always have the same shape: `{ "error": { "code": "SOLD_OUT", "message": "..." } }`.',
    ].join('\n'),
  },
  servers: [{ url: '/', description: 'This server' }],
  tags: [
    { name: 'Events', description: 'Organizers create and publish events. Anyone can search published ones.' },
    { name: 'Bookings', description: 'Attendees book, pay and cancel. Only the person who made a booking can see or change it.' },
    { name: 'System' },
  ],
  paths: {
    '/health': {
      get: {
        tags: ['System'],
        summary: 'Health check',
        operationId: 'health',
        security: anyone,
        responses: { 200: { description: 'The server is up.', ...json({ type: 'object', properties: { status: { const: 'ok' } } }) } },
      },
    },
    '/api/events': {
      post: {
        tags: ['Events'],
        summary: 'Create an event',
        description: 'Creates a **draft** event owned by the caller. Drafts are not on the public list. (S02)',
        operationId: 'createEvent',
        security: asUser,
        requestBody: { required: true, ...json(ref('NewEvent')) },
        responses: {
          201: { description: 'The new draft event.', ...json(ref('EventDetail')) },
          400: errors.validation,
          401: errors.unauthenticated,
        },
      },
      get: {
        tags: ['Events'],
        summary: 'Search published events',
        description: 'Search, filter and sort **published** events. Every parameter is optional. (S05)',
        operationId: 'searchEvents',
        security: anyone,
        parameters: [
          { name: 'q', in: 'query', description: 'Text in the title or venue, ignoring case.', schema: { type: 'string' } },
          { name: 'city', in: 'query', description: 'Exact city, ignoring case.', schema: { type: 'string' }, example: 'lagos' },
          { name: 'from', in: 'query', description: 'Earliest start, inclusive.', schema: { type: 'string', format: 'date' } },
          {
            name: 'to',
            in: 'query',
            description: 'Latest start, inclusive. A date-only value includes the whole day.',
            schema: { type: 'string', format: 'date' },
          },
          {
            name: 'maxPriceCents',
            in: 'query',
            description: 'Cheapest tier must cost at most this. Events with no tiers are left out.',
            schema: { type: 'integer', minimum: 0 },
          },
          { name: 'onlyAvailable', in: 'query', description: 'Only events with seats left.', schema: { type: 'boolean' } },
          { name: 'sort', in: 'query', schema: { type: 'string', enum: ['date', 'price', 'availability'], default: 'date' } },
        ],
        responses: {
          200: {
            description: 'Matching events. Ties are broken by title, then id.',
            ...json({ type: 'object', properties: { events: { type: 'array', items: ref('EventSummary') } } }),
          },
          400: errors.validation,
        },
      },
    },
    '/api/events/{id}': {
      get: {
        tags: ['Events'],
        summary: 'View an event',
        description: 'A published event, or your own draft. Includes each tier with its seats left.',
        operationId: 'getEvent',
        // Anyone can view a published event; an organizer can also view their draft.
        security: [{}, { BearerAuth: [] }],
        parameters: [eventIdParam],
        responses: { 200: { description: 'The event and its tiers.', ...json(ref('EventDetail')) }, 404: errors.notFound },
      },
    },
    '/api/events/{id}/tiers': {
      post: {
        tags: ['Events'],
        summary: 'Add a ticket tier',
        description: 'Only the organizer of the event can add tiers. (S03)',
        operationId: 'addTier',
        security: asUser,
        parameters: [eventIdParam],
        requestBody: { required: true, ...json(ref('NewTier')) },
        responses: {
          201: { description: 'The new tier, with 0 sold.', ...json(ref('Tier')) },
          400: errors.validation,
          401: errors.unauthenticated,
          403: errors.forbidden,
          404: errors.notFound,
        },
      },
    },
    '/api/events/{id}/publish': {
      post: {
        tags: ['Events'],
        summary: 'Publish an event',
        description: 'Puts the event on the public list. It needs at least one tier. (S04)',
        operationId: 'publishEvent',
        security: asUser,
        parameters: [eventIdParam],
        responses: {
          200: { description: 'The published event.', ...json(ref('EventDetail')) },
          401: errors.unauthenticated,
          403: errors.forbidden,
          404: errors.notFound,
          409: errorResponse('The event has no tiers.', ['INVALID_STATE']),
        },
      },
    },
    '/api/events/{id}/unpublish': {
      post: {
        tags: ['Events'],
        summary: 'Unpublish an event',
        description: 'Takes the event off the public list and makes it a draft again. (S04)',
        operationId: 'unpublishEvent',
        security: asUser,
        parameters: [eventIdParam],
        responses: {
          200: { description: 'The event, now a draft.', ...json(ref('EventDetail')) },
          401: errors.unauthenticated,
          403: errors.forbidden,
          404: errors.notFound,
        },
      },
    },
    '/api/bookings': {
      post: {
        tags: ['Bookings'],
        summary: 'Book tickets',
        description: 'Holds seats in a tier of a published event. The booking starts as `pending`. (S06)',
        operationId: 'book',
        security: asUser,
        requestBody: { required: true, ...json(ref('NewBooking')) },
        responses: {
          201: { description: 'The pending booking.', ...json(ref('Booking')) },
          400: errors.validation,
          401: errors.unauthenticated,
          404: errors.notFound,
          409: errorResponse('Not enough seats left, or the event is not published.', ['SOLD_OUT', 'INVALID_STATE']),
        },
      },
    },
    '/api/bookings/{reference}': {
      get: {
        tags: ['Bookings'],
        summary: 'View a booking',
        operationId: 'getBooking',
        security: asUser,
        parameters: [referenceParam],
        responses: {
          200: { description: 'The booking.', ...json(ref('Booking')) },
          401: errors.unauthenticated,
          403: errors.forbidden,
          404: errors.notFound,
        },
      },
    },
    '/api/bookings/{reference}/pay': {
      post: {
        tags: ['Bookings'],
        summary: 'Pay for a booking (mock)',
        description: [
          'Pays a `pending` booking with a mock payment token. No card number is ever sent. (S07)',
          '',
          '- `tok_success` pays.',
          '- `tok_declined` is declined: you get `402 PAYMENT_DECLINED`, the booking stays pending, and you can try again.',
          '',
          'Paying a paid or cancelled booking is refused with `INVALID_TRANSITION`, and the card is never charged twice.',
        ].join('\n'),
        operationId: 'pay',
        security: asUser,
        parameters: [referenceParam],
        requestBody: {
          required: true,
          ...json({
            type: 'object',
            required: ['paymentToken'],
            properties: { paymentToken: { type: 'string', enum: ['tok_success', 'tok_declined'] } },
          }),
        },
        responses: {
          200: { description: 'The booking, now paid.', ...json(ref('Booking')) },
          400: errors.validation,
          401: errors.unauthenticated,
          402: errorResponse('The mock card was declined.', ['PAYMENT_DECLINED']),
          403: errors.forbidden,
          404: errors.notFound,
          409: errorResponse('The booking is already paid or cancelled.', ['INVALID_TRANSITION']),
        },
      },
    },
    '/api/bookings/{reference}/cancel': {
      post: {
        tags: ['Bookings'],
        summary: 'Cancel an unpaid booking',
        description: 'Cancels a pending booking or cancels a paid booking with a policy-based refund. Seats are released once.',
        operationId: 'cancel',
        security: asUser,
        parameters: [referenceParam],
        responses: {
          200: { description: 'The booking, now cancelled.', ...json(ref('Booking')) },
          401: errors.unauthenticated,
          403: errors.forbidden,
          404: errors.notFound,
          409: errorResponse('The booking is paid or already cancelled.', ['INVALID_STATE', 'INVALID_TRANSITION']),
        },
      },
    },
  },
  components: {
    securitySchemes: {
      BearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Signed HS256 access token returned by signup or login.',
      },
    },
    schemas: {
      Error: {
        type: 'object',
        required: ['error'],
        properties: {
          error: {
            type: 'object',
            required: ['code', 'message'],
            properties: {
              code: { type: 'string', example: 'SOLD_OUT' },
              message: { type: 'string', example: 'Only 1 ticket(s) left in General' },
            },
          },
        },
      },
      NewEvent: {
        type: 'object',
        required: ['title', 'city', 'startsAt'],
        properties: {
          title: { type: 'string', example: 'Lagos Tech Meetup' },
          city: { type: 'string', example: 'Lagos' },
          venue: { type: 'string', example: 'Landmark Centre' },
          startsAt: { type: 'string', format: 'date-time', example: '2026-12-05T17:00:00Z' },
        },
      },
      EventSummary: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          title: { type: 'string' },
          city: { type: 'string' },
          venue: { type: 'string' },
          startsAt: { type: 'string', format: 'date-time' },
          status: { type: 'string', enum: ['draft', 'published'] },
          tierCount: { type: 'integer' },
          minPriceCents: { type: ['integer', 'null'], description: 'Price of the cheapest tier, or null with no tiers.' },
          seatsLeft: { type: 'integer', description: 'Seats left across all tiers.' },
        },
      },
      EventDetail: {
        allOf: [
          ref('EventSummary'),
          {
            type: 'object',
            properties: { organizerId: { type: 'string' }, tiers: { type: 'array', items: ref('Tier') } },
          },
        ],
      },
      NewTier: {
        type: 'object',
        required: ['name', 'priceCents', 'capacity'],
        properties: {
          name: { type: 'string', example: 'General' },
          priceCents: { type: 'integer', minimum: 0, example: 500000 },
          capacity: { type: 'integer', minimum: 1, example: 100 },
        },
      },
      Tier: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          eventId: { type: 'string' },
          name: { type: 'string' },
          priceCents: { type: 'integer' },
          capacity: { type: 'integer' },
          sold: { type: 'integer' },
          seatsLeft: { type: 'integer' },
        },
      },
      NewBooking: {
        type: 'object',
        required: ['tierId', 'quantity'],
        properties: { tierId: { type: 'string' }, quantity: { type: 'integer', minimum: 1, maximum: 10, example: 2 } },
      },
      Booking: {
        type: 'object',
        properties: {
          reference: { type: 'string', example: 'A4WMMBBT' },
          eventId: { type: 'string' },
          tierId: { type: 'string' },
          quantity: { type: 'integer' },
          amountCents: { type: 'integer', description: 'Tier price times quantity.' },
          status: { type: 'string', enum: ['pending', 'paid', 'cancelled', 'refunded', 'checked_in'] },
          createdAt: { type: 'string', format: 'date-time' },
          paidAt: { type: 'string', format: 'date-time' },
          cancelledAt: { type: 'string', format: 'date-time' },
        },
      },
    },
  },
};

const operation = (tags, summary, operationId, security, responses, requestBody) => ({
  tags, summary, operationId, security, responses,
  ...(requestBody ? { requestBody } : {}),
});
const jsonBody = (schema) => ({ required: true, ...json(schema) });
const success = (description, schema = { type: 'object' }) => ({ description, ...json(schema) });
const routeError = (description, codes) => errorResponse(description, codes);

openApiDocument.paths['/api/auth/signup'] = {
  post: operation(['Authentication'], 'Create an account', 'signup', anyone, {
    201: success('Account and bearer token.', {
      type: 'object', properties: {
        user: { $ref: '#/components/schemas/User' }, token: { type: 'string' },
      },
    }),
    400: errors.validation,
    409: routeError('Email is already registered.', ['EMAIL_TAKEN']),
  }, jsonBody({ $ref: '#/components/schemas/Signup' })),
};
openApiDocument.paths['/api/auth/login'] = {
  post: operation(['Authentication'], 'Log in', 'login', anyone, {
    200: success('Account and bearer token.', {
      type: 'object', properties: {
        user: { $ref: '#/components/schemas/User' }, token: { type: 'string' },
      },
    }),
    401: routeError('Credentials are invalid.', ['INVALID_CREDENTIALS']),
  }, jsonBody({ $ref: '#/components/schemas/Login' })),
};
openApiDocument.paths['/api/auth/me'] = {
  get: operation(['Authentication'], 'Get current account', 'getCurrentUser', asUser, {
    200: success('Authenticated account.', {
      type: 'object', properties: { user: { $ref: '#/components/schemas/User' } },
    }),
    401: errors.unauthenticated,
  }),
};
openApiDocument.paths['/api/bookings'].get = operation(['Bookings'], 'List my bookings', 'listBookings', asUser, {
  200: success('Bookings belonging to the authenticated attendee.', {
    type: 'object', properties: { bookings: { type: 'array', items: ref('Booking') } },
  }),
  401: errors.unauthenticated,
});
openApiDocument.paths['/api/bookings/{reference}/refund-quote'] = {
  get: operation(['Bookings'], 'Preview cancellation refund', 'refundQuote', asUser, {
    200: success('Refund amount in whole cents.', {
      type: 'object', properties: {
        reference: { type: 'string' }, refundAmountCents: { type: 'integer', minimum: 0 },
      },
    }),
    401: errors.unauthenticated,
    404: errors.notFound,
    409: routeError('Event has started or booking is not paid.', ['EVENT_STARTED', 'INVALID_TRANSITION']),
  }, undefined),
};
openApiDocument.paths['/api/bookings/{reference}/ticket'] = {
  get: operation(['Tickets'], 'Get signed ticket token', 'getTicketToken', asUser, {
    200: success('Ticket token payload. Contains no personal data.', {
      type: 'object', properties: { ticketToken: { type: 'string' } },
    }),
    401: errors.unauthenticated,
    404: errors.notFound,
  }),
};
openApiDocument.paths['/api/waitlist'] = {
  post: operation(['Waitlist'], 'Join a sold-out tier waitlist', 'joinWaitlist', asUser, {
    201: success('Waitlist entry.'),
    401: errors.unauthenticated,
    404: errors.notFound,
    409: routeError('Tier is not sold out or the user is already queued.', ['NOT_SOLD_OUT', 'ALREADY_ON_WAITLIST']),
  }, jsonBody({
    type: 'object',
    required: ['tierId'],
    properties: {
      tierId: { type: 'string' },
      quantity: { type: 'integer', minimum: 1, maximum: 10, default: 1 },
    },
  })),
};
openApiDocument.paths['/api/waitlist/offers'] = {
  get: operation(['Waitlist'], 'List my waitlist entries and offers', 'listWaitlistOffers', asUser, {
    200: success('Waitlist entries for this attendee.', {
      type: 'object', properties: { offers: { type: 'array', items: { type: 'object' } } },
    }),
    401: errors.unauthenticated,
  }),
};
openApiDocument.paths['/api/waitlist/offers/{id}/accept'] = {
  post: operation(['Waitlist'], 'Accept a waitlist offer', 'acceptWaitlistOffer', asUser, {
    201: success('New pending booking created from the held seats.', ref('Booking')),
    401: errors.unauthenticated,
    404: errors.notFound,
    409: routeError('The offer has expired.', ['OFFER_EXPIRED']),
  }),
};
openApiDocument.paths['/api/events/{id}/staff'] = {
  post: operation(['Events'], 'Assign staff to an event', 'assignStaff', asUser, {
    201: success('Event staff assignment.'),
    401: errors.unauthenticated,
    403: errors.forbidden,
    404: errors.notFound,
  }, jsonBody({
    type: 'object',
    required: ['staffId'],
    properties: { staffId: { type: 'string', description: 'ID of an account with the staff role.' } },
  })),
};
openApiDocument.paths['/api/checkin'] = {
  post: operation(['Check-in'], 'Check in a ticket', 'checkInTicket', asUser, {
    200: success('Booking marked checked in.', ref('Booking')),
    400: routeError('Ticket is invalid or for another event.', ['INVALID_TICKET']),
    401: errors.unauthenticated,
    403: errors.forbidden,
    409: routeError('Ticket has already been checked in.', ['DUPLICATE_CHECKIN']),
    429: { description: 'Rate limit exceeded.' },
  }, jsonBody({
    type: 'object',
    required: ['eventId', 'ticketToken'],
    properties: { eventId: { type: 'string' }, ticketToken: { type: 'string' } },
  })),
};
openApiDocument.components.schemas.User = {
  type: 'object',
  properties: { id: { type: 'string' }, email: { type: 'string', format: 'email' }, role: { type: 'string', enum: ['attendee', 'organizer', 'staff'] } },
};
openApiDocument.components.schemas.Signup = {
  type: 'object', required: ['email', 'password'],
  properties: {
    email: { type: 'string', format: 'email' },
    password: { type: 'string', minLength: 8, writeOnly: true },
    role: { type: 'string', enum: ['attendee', 'organizer', 'staff'], default: 'attendee' },
  },
};
openApiDocument.components.schemas.Login = {
  type: 'object', required: ['email', 'password'],
  properties: {
    email: { type: 'string', format: 'email' },
    password: { type: 'string', writeOnly: true },
  },
};
