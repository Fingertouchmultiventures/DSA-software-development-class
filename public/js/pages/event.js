import { createBooking, getEvent, joinWaitlist, pay } from '../api.js';
import { clearNode, el, formatDateTime, formatNaira, renderAlert } from '../ui.js';

const params = new URLSearchParams(window.location.search);
const eventId = params.get('id');

const statusArea = document.querySelector('#status-area');
const eventHeader = document.querySelector('#event-header');
const tiersList = document.querySelector('#tiers-list');
const checkoutSection = document.querySelector('#checkout-section');
const checkoutSummary = document.querySelector('#checkout-summary');
const holdCountdown = document.querySelector('#hold-countdown');
const paymentForm = document.querySelector('#payment-form');
const payButton = document.querySelector('#pay-button');
const paymentStatus = document.querySelector('#payment-status');

let currentBooking = null;
let countdownTimer = null;

function stopCountdown() {
  if (countdownTimer) {
    clearInterval(countdownTimer);
    countdownTimer = null;
  }
}

function startCountdown(seconds = 600) {
  stopCountdown();
  let remaining = seconds;
  const paint = () => {
    const mins = Math.floor(remaining / 60);
    const secs = remaining % 60;
    holdCountdown.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };
  paint();
  countdownTimer = setInterval(() => {
    remaining -= 1;
    if (remaining <= 0) {
      holdCountdown.textContent = '00:00';
      stopCountdown();
      payButton.disabled = true;
      renderAlert(paymentStatus, 'error', 'Hold time expired. Please create a new booking.');
      return;
    }
    paint();
  }, 1000);
}

function renderEvent(event) {
  clearNode(eventHeader);
  eventHeader.appendChild(el('h1', {}, event.title));
  eventHeader.appendChild(
    el('p', { className: 'meta' }, `${event.city}${event.venue ? ` · ${event.venue}` : ''}`),
  );
  eventHeader.appendChild(el('p', { className: 'meta' }, formatDateTime(event.startsAt)));

  clearNode(tiersList);
  for (const tier of event.tiers) {
    const left = tier.capacity - tier.sold;
    const isSoldOut = left <= 0;
    const maxQty = Math.min(10, Math.max(1, left));
    const inputId = `qty-${tier.id}`;

    const qtyInput = el('input', {
      id: inputId,
      type: 'number',
      min: 1,
      max: maxQty,
      value: 1,
      disabled: isSoldOut,
    });

    const bookBtn = el('button', {
      type: 'button',
      disabled: isSoldOut,
      onClick: async () => {
        const quantity = Number(qtyInput.value);
        if (!Number.isInteger(quantity) || quantity < 1 || quantity > maxQty) {
          renderAlert(statusArea, 'error', `Choose between 1 and ${maxQty} tickets.`);
          return;
        }
        bookBtn.disabled = true;
        renderAlert(statusArea, 'info', 'Holding your seats...');
        try {
          currentBooking = await createBooking({ tierId: tier.id, quantity });
          renderAlert(statusArea, '', '');
          checkoutSection.classList.remove('hidden');
          checkoutSummary.textContent =
            `Reference ${currentBooking.reference}: ${quantity} × ${tier.name} — Total ${formatNaira(currentBooking.amountCents)}`;
          payButton.disabled = false;
          renderAlert(paymentStatus, '', '');
          startCountdown(600);
          await loadEvent();
        } catch (error) {
          bookBtn.disabled = false;
          renderAlert(statusArea, 'error', error.message || 'Could not create booking.');
        }
      },
    }, isSoldOut ? 'Sold out' : 'Book tickets');

    const controls = [qtyInput, bookBtn];
    if (isSoldOut) {
      controls.push(el('button', {
        type: 'button',
        className: 'secondary',
        onClick: async (clickEvent) => {
          clickEvent.currentTarget.disabled = true;
          try {
            await joinWaitlist({ tierId: tier.id, quantity: 1 });
            renderAlert(statusArea, 'success', 'You joined the waitlist.');
          } catch (error) {
            renderAlert(statusArea, 'error', error.message || 'Could not join the waitlist.');
            clickEvent.currentTarget.disabled = false;
          }
        },
      }, 'Join waitlist'));
    }

    tiersList.appendChild(
      el('div', { className: 'tier-row' }, [
        el('div', {}, [
          el('strong', {}, tier.name),
          ' ',
          el('span', { className: isSoldOut ? 'badge sold-out' : 'badge' },
            isSoldOut ? 'Sold out' : `${left} left`),
          el('p', { className: 'meta' },
            `${formatNaira(tier.priceCents)}${tier.guestsPerUnit > 1 ? ` · admits ${tier.guestsPerUnit} guests per unit` : ''}`),
        ]),
        el('div', { className: 'tier-controls' }, [
          el('div', { className: 'field' }, [
            el('label', { for: inputId }, 'Quantity'),
            qtyInput,
          ]),
          bookBtn,
          ...controls.slice(2),
        ]),
      ]),
    );
  }
}

async function loadEvent() {
  if (!eventId) {
    renderAlert(statusArea, 'error', 'Missing event id in URL.');
    return;
  }
  try {
    const event = await getEvent(eventId);
    renderEvent(event);
  } catch (error) {
    renderAlert(statusArea, 'error', error.message || 'Could not load event.');
  }
}

paymentForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!currentBooking) return;
  payButton.disabled = true;
  renderAlert(paymentStatus, 'info', 'Processing mock payment...');
  try {
    const paid = await pay(currentBooking.reference, {
      paymentToken: paymentForm.paymentToken.value,
    });
    currentBooking = paid;
    stopCountdown();
    renderAlert(paymentStatus, 'success', `Payment confirmed for ${paid.reference}.`);
  } catch (error) {
    payButton.disabled = false;
    renderAlert(paymentStatus, 'error', error.message || 'Payment failed. You can try again.');
  }
});

loadEvent();
