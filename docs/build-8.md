# Build 8: Refunds, waitlist and expiry

Paid cancellation computes refunds from event start time: 100% at seven days or more, 50% from two days to under seven days, and 0% inside two days. The repository compare-and-set transition releases seats once. Sold-out attendees can join FIFO waitlists; seat offers reserve inventory for 15 minutes. A maintenance job expires unpaid holds and overdue offers.

The tickets page previews refund amounts before confirmation, displays waitlist offers/countdowns, and supports cancellation/acceptance.

## Done when

- Exact refund boundaries and event-start rejection are tested.
- Duplicate cancellation does not release seats twice.
- Waitlist offers reserve seats, expire, and move to the next person.
- Pending booking holds release after expiry; paid bookings do not expire.
