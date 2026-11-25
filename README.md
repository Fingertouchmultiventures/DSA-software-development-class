# Event Ticketing and Booking Capstone

A full-stack event ticketing platform built across nine weekly Build milestones in plain JavaScript (Node.js 22.13+, SQLite via `node:sqlite`, `node:test`, and vanilla HTML/CSS/ES modules with zero third-party packages).

## Roles

- **Organizer**: Create, edit, and publish events and ticket tiers for their own events.
- **Attendee**: Browse and search published events, book tickets, pay (mock gateway), cancel for a policy-based refund, join waitlists, and view QR tickets.
- **Staff**: Check attendees in at the door using signed QR codes.

## Quick Start

Requires Node.js `>= 22.13.0` (`node --version`). There are no external npm dependencies to install.

```bash
npm test
npm run seed
npm start
```

Other useful scripts:

- `npm run demo` — run the Build 1 domain core walkthrough in the terminal.
- `npm run benchmark` — compare `Array.find` vs `Map.get` booking lookup performance.
- `npm run oversell` — compare unsafe read-check-write booking against the atomic SQLite reservation.

## Project Structure

- `src/domain/` — pure domain rules (money in kobo/cents, validation, search, merge sort, state machine, refund policy, waitlist queue). No I/O or HTTP.
- `src/services/` — application use cases and authorization checks.
- `src/repositories/` — in-memory and SQLite persistence adapters.
- `src/http/` — zero-dependency HTTP server, router, routes, guards, and security middleware.
- `src/lib/` — clock, password hashing, token signing, rate limiter, mock payment gateway.
- `src/jobs/` — background maintenance jobs (booking expiry and waitlist offer rollover).
- `public/` — plain HTML, CSS, and browser ES modules.
- `docs/` — milestones, user stories, architecture, OpenAPI contract, Hoppscotch collection, and `ai-log.md`.
- `test/` — `node:test` unit, integration, concurrency, and security suites.
