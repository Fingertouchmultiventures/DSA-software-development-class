import { listEvents } from '../api.js';
import { clearNode, el, formatDateTime, formatNaira, renderAlert } from '../ui.js';

const form = document.querySelector('#filter-form');
const grid = document.querySelector('#events-grid');
const statusArea = document.querySelector('#status-area');

function parseMaxPriceCents(raw) {
  const trimmed = raw.trim();
  if (trimmed === '') return undefined;
  const naira = Number(trimmed);
  if (!Number.isFinite(naira) || naira < 0) {
    throw new Error('Max price must be a non-negative number.');
  }
  return Math.round(naira * 100);
}

function renderEvents(events) {
  clearNode(grid);
  if (events.length === 0) {
    grid.appendChild(el('p', { className: 'meta' }, 'No published events match your filters.'));
    return;
  }

  for (const event of events) {
    const priceLabel = event.minPriceCents === null
      ? 'No tiers'
      : `From ${formatNaira(event.minPriceCents)}`;
    const soldOut = event.seatsLeft <= 0;

    grid.appendChild(
      el('article', { className: 'card' }, [
        el('div', {}, [
          el('h2', {}, event.title),
          el('p', { className: 'meta' }, `${event.city}${event.venue ? ` · ${event.venue}` : ''}`),
          el('p', { className: 'meta' }, formatDateTime(event.startsAt)),
        ]),
        el('div', {}, [
          el('p', {}, [
            el('strong', {}, priceLabel),
            ' · ',
            el('span', { className: soldOut ? 'badge sold-out' : 'badge' },
              soldOut ? 'Sold out' : `${event.seatsLeft} seats left`),
          ]),
          el('a', { className: 'btn-link', href: `/event.html?id=${encodeURIComponent(event.id)}` }, 'View tickets'),
        ]),
      ]),
    );
  }
}

async function loadEvents() {
  renderAlert(statusArea, 'info', 'Loading events...');
  try {
    const maxPriceCents = parseMaxPriceCents(form.maxPrice.value);
    const { events } = await listEvents({
      q: form.q.value,
      city: form.city.value,
      maxPriceCents,
      sort: form.sort.value,
    });
    renderAlert(statusArea, '', '');
    renderEvents(events);
  } catch (error) {
    clearNode(grid);
    renderAlert(statusArea, 'error', error.message || 'Could not load events.');
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  loadEvents();
});

loadEvents();
