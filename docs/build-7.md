# Build 7: Login, roles and connected app

Signup and login use salted `scrypt` password hashes and expiring HS256 bearer tokens. Event and booking routes enforce roles; booking reads are private. The vanilla-JS account, organizer, and tickets pages use the live API.

Configure both secrets in `.env` (see `.env.example`) before starting `npm start`. Do not reuse the auth secret as the ticket signing secret.

## Done when

- Organizer can create and publish an event, then attendee can book and pay.
- Private booking access and organizer ownership are enforced server-side.
- Missing, edited, and expired bearer tokens are rejected.
