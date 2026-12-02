# Security checklist

- Passwords are stored as salted `scrypt` hashes; plaintext passwords are never returned or logged.
- Protected API requests use expiring HS256 bearer tokens. Set `AUTH_TOKEN_SECRET` and `TICKET_TOKEN_SECRET` to separate random secrets; neither has a production default.
- Organizer and attendee access is checked in API routes and services. Attendees can only retrieve their own bookings; staff can check in only at events assigned by the organizer.
- Ticket tokens contain only a booking reference and issue time, and are signed with the separate ticket secret.
- Check-in uses one conditional SQLite update, rejecting forged, wrong-event, cancelled/refunded, and duplicate tickets.
- Login and check-in requests are rate limited by client IP.
- Responses include a restrictive Content Security Policy, `X-Content-Type-Options: nosniff`, and `Referrer-Policy: no-referrer`.
- Never commit `.env` files or real secret values. `.env.example` contains names only.
