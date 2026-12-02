import { assignStaff, createEvent, createTier, publishEvent } from '../api.js';
import { el, renderAlert } from '../ui.js';

const form = document.querySelector('#event-form');
const status = document.querySelector('#status-area');
const submit = document.querySelector('#create-event');

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  submit.disabled = true;
  renderAlert(status, 'info', 'Creating event and ticket tier…');
  try {
    const values = Object.fromEntries(new FormData(form));
    const created = await createEvent({
      title: values.title,
      city: values.city,
      venue: values.venue,
      startsAt: new Date(values.startsAt).toISOString(),
    });
    await createTier(created.id, {
      name: values.tierName,
      priceCents: Number(values.priceCents),
      capacity: Number(values.capacity),
    });
    await publishEvent(created.id);
    if (values.staffId.trim()) await assignStaff(created.id, values.staffId.trim());
    const link = el('a', { href: `/event.html?id=${encodeURIComponent(created.id)}` }, 'View published event');
    status.replaceChildren(el('div', { className: 'alert success', role: 'status' }, [
      `Published ${created.title}. `,
      link,
    ]));
    form.reset();
  } catch (error) {
    renderAlert(status, 'error', error.message || 'Could not publish the event.');
  } finally {
    submit.disabled = false;
  }
});
