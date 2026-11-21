/**
 * The four hostile transactions the overflow harness seeds, kept in a module
 * of their own so capture-overflow.mjs and seed-audit.mjs read one list.
 * seed.mjs is deliberately realistic, which is exactly what does not provoke
 * an overflow. These are the shapes that do: a description with no break
 * opportunity, a category name longer than the column that holds it, a
 * nine-figure foreign amount whose converted line doubles its width, and the
 * full complement of tags plus a location on one line. The dates are the
 * harness's, on seed.mjs's own July 2026; seed-audit.mjs moves them into the
 * current month.
 */
export const HOSTILE = [
  {
    id: 'ovf-001', type: 'expense', cat: 'food_groceries',
    desc: 'Weekly grocery run at the farmers market on Ferry Building Embarcadero plus household supplies and a refill of the pantry staples',
    amount: 123456789, currency: 'JPY', base: 846296.5, rate: 0.006855,
    date: '2026-07-03T10:00:00Z',
    tags: ['weekly-grocery-run', 'organic-produce', 'household-supplies', 'reimbursable', 'shared-expense'],
    location: 'Ferry Building Marketplace, One Ferry Building, San Francisco',
    note: 'Split with flatmates',
  },
  {
    id: 'ovf-002', type: 'expense', cat: 'subscriptions',
    desc: 'https://example.com/billing/invoices/2026-07-03/subscription-renewal-annual-plan-reference-A1B2C3D4E5F6',
    amount: 1499.99, currency: 'USD', date: '2026-07-03T09:30:00Z',
  },
  {
    id: 'ovf-003', type: 'income', cat: 'self_employment',
    desc: 'Q3 retainer', amount: 987654321, currency: 'JPY', base: 6770418.5, rate: 0.006855,
    date: '2026-07-03T09:00:00Z', tags: ['invoice', 'retainer', 'q3', 'net-30'],
  },
  {
    id: 'ovf-004', type: 'expense', cat: 'transport_taxiAndRideShare',
    desc: 'Airport transfer', amount: 68.4, currency: 'USD', date: '2026-07-03T08:00:00Z',
    location: 'San Francisco International Airport, International Terminal Departures Level',
    tags: ['travel', 'reimbursable', 'business-trip', 'q3'],
  },
];
