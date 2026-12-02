# Build 9: QR check-in, CI and security

Paid bookings receive a signed QR token containing no attendee data. Organizers assign staff to their events; assigned staff can submit a scanned/pasted token and event ID. A single conditional SQLite update records check-in and rejects replay. Login and check-in endpoints are rate limited and the server applies security headers.

The CI workflow runs the Node test suite on each push and pull request. See [security-checklist.md](security-checklist.md).

## Done when

- Forged, wrong-event, cancelled/refunded, and repeated scans are rejected.
- Concurrent check-in permits only one success.
- `npm test` passes locally and in GitHub Actions.
