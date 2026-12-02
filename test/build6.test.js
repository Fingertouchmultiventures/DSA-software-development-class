import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { describe, it } from 'node:test';
import { createBooking, getEvent, listEvents, pay } from '../public/js/api.js';
import { formatNaira } from '../public/js/ui.js';

describe('Build 6 frontend helpers and mock API', () => {
  it('formats whole-cent prices cleanly and rejects invalid values', () => {
    assert.equal(formatNaira(250000), '₦2,500');
    assert.equal(formatNaira(250050), '₦2,500.50');
    assert.equal(formatNaira(0), 'Free');
    assert.throws(() => formatNaira(-1), RangeError);
    assert.throws(() => formatNaira(12.5), RangeError);
  });

  it('never uses innerHTML in browser modules', async () => {
    const files = [
      '../public/js/ui.js',
      '../public/js/pages/home.js',
      '../public/js/pages/event.js',
    ];
    for (const file of files) {
      const source = await readFile(new URL(file, import.meta.url), 'utf8');
      assert.doesNotMatch(source, /innerHTML/);
    }
  });

  it('filters, sorts, blocks sold-out tiers, and allows retry after declined payment', async () => {
    const { events } = await listEvents({ city: 'lagos', sort: 'price' });
    assert.ok(events.length >= 2);
    assert.ok(events[0].minPriceCents <= events[1].minPriceCents);

    const detail = await getEvent('evt-lagos-tech');
    const vip = detail.tiers.find((t) => t.id === 'tier-tech-vip');
    assert.equal(vip.capacity - vip.sold, 0);

    await assert.rejects(
      () => createBooking({ tierId: vip.id, quantity: 1 }),
      (err) => err.code === 'SOLD_OUT',
    );
    await assert.rejects(
      () => createBooking({ tierId: 'tier-tech-gen', quantity: 11 }),
      (err) => err.code === 'VALIDATION',
    );

    const booking = await createBooking({ tierId: 'tier-tech-gen', quantity: 2 });
    assert.equal(booking.status, 'pending');
    assert.equal(booking.amountCents, 500000);

    await assert.rejects(
      () => pay(booking.reference, { paymentToken: 'tok_declined' }),
      (err) => err.code === 'PAYMENT_DECLINED',
    );

    const paid = await pay(booking.reference, { paymentToken: 'tok_success' });
    assert.equal(paid.status, 'paid');
  });
});
