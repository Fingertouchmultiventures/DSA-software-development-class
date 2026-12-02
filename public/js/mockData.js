export const mockEvents = [
  {
    id: 'evt-lagos-tech',
    organizerId: 'org-1',
    title: 'Lagos Tech Meetup',
    city: 'Lagos',
    venue: 'Landmark Centre',
    startsAt: '2026-12-05T17:00:00.000Z',
    status: 'published',
    tiers: [
      { id: 'tier-tech-gen', eventId: 'evt-lagos-tech', name: 'General', priceCents: 250000, capacity: 100, sold: 94, guestsPerUnit: 1 },
      { id: 'tier-tech-vip', eventId: 'evt-lagos-tech', name: 'VIP', priceCents: 1500000, capacity: 20, sold: 20, guestsPerUnit: 1 },
    ],
  },
  {
    id: 'evt-abuja-design',
    organizerId: 'org-1',
    title: 'Abuja Design Summit',
    city: 'Abuja',
    venue: 'Transcorp Hilton',
    startsAt: '2027-01-16T09:00:00.000Z',
    status: 'published',
    tiers: [
      { id: 'tier-design-std', eventId: 'evt-abuja-design', name: 'Standard', priceCents: 1000000, capacity: 150, sold: 35, guestsPerUnit: 1 },
    ],
  },
  {
    id: 'evt-afrobeats',
    organizerId: 'org-2',
    title: 'Afrobeats Night',
    city: 'Lagos',
    venue: 'Eko Hotel',
    startsAt: '2026-12-19T20:00:00.000Z',
    status: 'published',
    tiers: [
      { id: 'tier-afro-reg', eventId: 'evt-afrobeats', name: 'Regular', priceCents: 800000, capacity: 300, sold: 120, guestsPerUnit: 1 },
      { id: 'tier-afro-couple', eventId: 'evt-afrobeats', name: 'Couple Pass', priceCents: 1400000, capacity: 25, sold: 5, guestsPerUnit: 2 },
    ],
  },
  {
    id: 'evt-open-mic',
    organizerId: 'org-2',
    title: 'Yaba Community Open Mic',
    city: 'Lagos',
    venue: 'CcHUB Roof',
    startsAt: '2026-12-08T18:00:00.000Z',
    status: 'published',
    tiers: [
      { id: 'tier-mic-free', eventId: 'evt-open-mic', name: 'Community Pass', priceCents: 0, capacity: 60, sold: 18, guestsPerUnit: 1 },
    ],
  },
];

export const mockBookings = new Map();
