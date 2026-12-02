export async function runMaintenance({ repository, waitlistService, now = () => Date.now() }) {
  const expired = await repository.expirePendingBookings(now());
  for (const booking of expired) {
    await waitlistService.offerFreedSeats(booking.tierId);
  }
  const events = await repository.listEvents({ publishedOnly: false });
  let expiredOffers = 0;
  for (const event of events) {
    const tiers = await repository.listTiersForEvent(event.id);
    for (const tier of tiers ?? []) {
      const offer = await waitlistService.offerFreedSeats(tier.id);
      if (offer) expiredOffers += 1;
    }
  }
  return { expiredBookings: expired.length, offersCreated: expiredOffers };
}
