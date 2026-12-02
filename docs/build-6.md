# Build 6: Frontend on mock data

The browser app provides event search/filter/sort, event detail, bounded ticket quantity, sold-out handling, a 10-minute checkout display, and retryable mock payment. Before login it uses the local mock API; after login the same API adapter calls the live server introduced in Build 7.

Implemented in `public/index.html`, `public/event.html`, `public/js/`, and `public/css/styles.css`. Run `npm test` for the focused Build 6 tests.

## Done when

- Browse, filter, book, and pay in the browser.
- Sold-out tiers cannot be booked.
- Declined payment shows an error and allows retry.
