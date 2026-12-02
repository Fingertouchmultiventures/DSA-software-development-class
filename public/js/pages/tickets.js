import {
  acceptWaitlistOffer, cancelBooking, getTicket, listBookings, listWaitlistOffers, refundQuote,
} from '../api.js';
import { clearNode, el, formatDateTime, formatNaira, renderAlert } from '../ui.js';
import { renderQr } from '../qr.js';

const status = document.querySelector('#status-area');
const tickets = document.querySelector('#tickets');
const offers = document.querySelector('#offers');
let offerCountdown = null;

async function load() {
  if (offerCountdown) clearInterval(offerCountdown);
  renderAlert(status, 'info', 'Loading your account…');
  try {
    const [{ bookings }, { offers: entries }] = await Promise.all([listBookings(), listWaitlistOffers()]);
    clearNode(status);
    clearNode(tickets);
    clearNode(offers);
    for (const offer of entries.filter((entry) => entry.status === 'offered')) {
      const card = el('article', { className: 'event-card' }, [
        el('h2', {}, 'Waitlist offer'),
        el('p', { className: 'countdown', dataset: { offerId: offer.id } }, ''),
        el('button', { type: 'button', onClick: async () => {
          try { await acceptWaitlistOffer(offer.id); await load(); }
          catch (error) { renderAlert(status, 'error', error.message); }
        } }, 'Accept offer'),
      ]);
      const countdown = card.querySelector('.countdown');
      const paint = () => {
        const remaining = Math.max(0, Date.parse(offer.offered_until) - Date.now());
        countdown.textContent = `Quantity ${offer.quantity}; expires in ${Math.floor(remaining / 60_000)}:${String(Math.floor(remaining / 1000) % 60).padStart(2, '0')}`;
      };
      paint();
      offers.appendChild(card);
    }
    if (entries.some((entry) => entry.status === 'offered')) {
      offerCountdown = setInterval(() => {
        for (const element of offers.querySelectorAll('.countdown')) {
          const offerCard = element.closest('.event-card');
          const offer = entries.find((entry) => entry.id === element.dataset.offerId);
          if (offer && offerCard) {
            const remaining = Math.max(0, Date.parse(offer.offered_until) - Date.now());
            element.textContent = `Quantity ${offer.quantity}; expires in ${Math.floor(remaining / 60_000)}:${String(Math.floor(remaining / 1000) % 60).padStart(2, '0')}`;
          }
        }
      }, 1000);
    }
    if (!bookings.length) tickets.appendChild(el('p', {}, 'You do not have any bookings yet.'));
    for (const booking of bookings) {
      const card = el('article', { className: 'event-card' }, [
        el('h2', {}, `Ticket ${booking.reference}`),
        el('p', {}, `${booking.status} · ${booking.quantity} ticket(s) · ${formatNaira(booking.amountCents)}`),
      ]);
      if (booking.status === 'paid' || booking.status === 'checked_in') {
        const canvas = el('canvas', { width: '240', height: '240', 'aria-label': `QR ticket ${booking.reference}` });
        const token = await getTicket(booking.reference);
        renderQr(canvas, token.ticketToken);
        card.appendChild(canvas);
        card.appendChild(el('p', {}, `Check-in event ID: ${booking.eventId}`));
      }
      if (booking.status === 'paid' || booking.status === 'pending') {
        const cancel = el('button', { type: 'button', className: 'secondary', onClick: async () => {
          try {
            const quote = booking.status === 'paid' ? await refundQuote(booking.reference) : { refundAmountCents: 0 };
            const prompt = `Cancel ${booking.reference}? Refund: ${formatNaira(quote.refundAmountCents)}.`;
            if (window.confirm(prompt)) await cancelBooking(booking.reference);
            await load();
          } catch (error) { renderAlert(status, 'error', error.message); }
        } }, 'Preview refund and cancel');
        card.appendChild(cancel);
      }
      tickets.appendChild(card);
    }
  } catch (error) {
    renderAlert(status, 'error', error.message || 'Could not load your tickets.');
  }
}

load();
