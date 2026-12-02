# Event Ticketing and Booking Capstone

A full-stack event ticketing platform built across nine weekly Build milestones in plain JavaScript (Node.js 22.13+, SQLite via `node:sqlite`, `node:test`, and vanilla HTML/CSS/ES modules with zero third-party packages).

## Roles

- **Organizer**: Create, edit, and publish events and ticket tiers for their own events.
- **Attendee**: Browse and search published events, book tickets, pay (mock gateway), cancel for a policy-based refund, join waitlists, and view QR tickets.
- **Staff**: Check attendees in at the door using signed QR codes.

## Quick Start

Requires Node.js `>= 22.13.0` (`node --version`). There are no external npm dependencies to install.

Set separate signing secrets before starting the API:

```powershell
$env:AUTH_TOKEN_SECRET = [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
$env:TICKET_TOKEN_SECRET = [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
npm test
npm run seed
npm start
```

See [.env.example](.env.example); the two secret values must be different and
must never be committed. `npm run export:openapi` writes the current API
contract to [docs/openapi.json](docs/openapi.json) for Hoppscotch/Postman import.

Other useful scripts:

- `npm run demo` — run the Build 1 domain core walkthrough in the terminal.
- `npm run benchmark` — compare `Array.find` vs `Map.get` booking lookup performance.
- `npm run oversell` — compare unsafe read-check-write booking against the atomic SQLite reservation.
- `npm run export:openapi` — regenerate the OpenAPI 3.1 file from the live API contract.

## Project Structure

- `src/domain/` — pure domain rules (money in kobo/cents, validation, search, merge sort, state machine, refund policy, waitlist queue). No I/O or HTTP.
- `src/services/` — application use cases and authorization checks.
- `src/repositories/` — in-memory and SQLite persistence adapters.
- `src/http/` — zero-dependency HTTP server, router, routes, guards, and security middleware.
- `src/lib/` — clock, password hashing, token signing, rate limiter, mock payment gateway.
- `src/jobs/` — background maintenance jobs (booking expiry and waitlist offer rollover).
- `public/` — plain HTML, CSS, and browser ES modules.
- `docs/` — milestones, user stories, Build 1–9 notes, architecture, OpenAPI contract, Hoppscotch collection, and `ai-log.md`.
- Open [API docs](/docs) in the running app, or import [the OpenAPI contract](docs/openapi.json) into Hoppscotch.
- Read [Builds 6–9](docs/build-6.md) for the UI, authentication, refunds/waitlists, and check-in milestones.

## API and account setup

The API uses bearer tokens. Before `npm start`, configure two different
random secrets as shown in [.env.example](.env.example). On Windows
PowerShell:

```powershell
$env:AUTH_TOKEN_SECRET = [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
$env:TICKET_TOKEN_SECRET = [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
npm start
```

Sign up through `/login.html` or `POST /api/auth/signup`. Open
[docs/api-examples.md](docs/api-examples.md) for request examples and
[docs/hoppscotch/](docs/hoppscotch/) for API client imports.
- `test/` — `node:test` unit, integration, concurrency, and security suites.
