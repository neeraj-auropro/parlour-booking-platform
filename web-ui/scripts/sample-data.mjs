// SAMPLE parlour data for the emulators (C-008): placeholders copied from the personas prototype's
// SAMPLE object until the owner answers C-001…C-003. Fixed IDs keep `npm run seed` idempotent.

export const settings = {
  name: 'Parlour',
  tagline: 'Beauty care, by appointment',
  area: 'Sample Area, Hyderabad',
  whatsapp: '+91 90000 00000',
  timezone: 'Asia/Kolkata',
  // 24-hour local times; null = closed (weekly off)
  hours: {
    mon: { open: '10:00', close: '20:00' },
    tue: null,
    wed: { open: '10:00', close: '20:00' },
    thu: { open: '10:00', close: '20:00' },
    fri: { open: '10:00', close: '20:00' },
    sat: { open: '09:00', close: '21:00' },
    sun: { open: '09:00', close: '14:00' },
  },
  breaks: [{ start: '13:30', end: '14:30' }],
  rules: {
    windowDays: 14,
    minNoticeHours: 2,
    slotStepMinutes: 15, // placeholder (C-021): every sample duration is a multiple of it
    requestExpiryHours: 4,
    cancelCutoffHours: 3,
  },
  // customers served at the same time (C-001, default 1); top-level as in specs/architecture.md
  capacity: 1,
}

export const categories = [
  { id: 'threading', name: 'Threading', order: 1 },
  { id: 'waxing', name: 'Waxing', order: 2 },
  { id: 'facial', name: 'Facial', order: 3 },
  { id: 'hair', name: 'Hair', order: 4 },
  { id: 'bridal', name: 'Bridal', order: 5 },
]

// CX-002 (C-079): some services carry the owner's short description (at most 120 characters); others have none.
export const services = [
  {
    id: 's1',
    categoryId: 'threading',
    name: 'Eyebrow threading',
    minutes: 15,
    price: 60,
    order: 1,
    description: 'Clean, defined brows shaped to suit your face.',
  },
  { id: 's2', categoryId: 'threading', name: 'Upper lip', minutes: 15, price: 40, order: 2 },
  { id: 's3', categoryId: 'waxing', name: 'Full arms (honey wax)', minutes: 30, price: 350, order: 1 },
  { id: 's4', categoryId: 'waxing', name: 'Full legs (honey wax)', minutes: 45, price: 550, order: 2 },
  {
    id: 's5',
    categoryId: 'facial',
    name: 'Fruit facial',
    minutes: 60,
    price: 900,
    order: 1,
    description: 'Fresh fruit cleanse and massage for a natural glow.',
  },
  {
    id: 's6',
    categoryId: 'facial',
    name: 'Gold facial',
    minutes: 75,
    price: 1500,
    order: 2,
    description: 'Gold-leaf pack for a festive glow.',
  },
  { id: 's7', categoryId: 'hair', name: 'Hair spa', minutes: 60, price: 1200, order: 1 },
  { id: 's8', categoryId: 'hair', name: 'Haircut (trim)', minutes: 30, price: 400, order: 2 },
].map((s) => ({ ...s, visible: true }))

// SET-005: a package bundles existing services (by id) at a price below their full price. Placeholders (C-008).
export const packages = [
  { id: 'p1', name: 'Bridal glow', price: 3200, serviceIds: ['s6', 's3', 's4', 's1', 's7'], order: 1 },
  { id: 'p2', name: 'Festival ready', price: 1900, serviceIds: ['s5', 's1', 's2', 's7'], order: 2 },
].map((p) => ({ ...p, visible: true }))

// CX-004: an offer is a title and an end (C-074); the seed sets the end `daysLeft` days from now.
export const offers = [{ id: 'o1', title: 'Festive offer: 15% off facials', daysLeft: 7 }]

// ACC-007: public availability — busy counts per start time only, never names or numbers.
// Holds by booking id (C-040): times and lengths only, never names or numbers.
export const slots = [
  {
    id: '2026-12-20',
    holds: { sample1: { start: '10:00', minutes: 30 }, sample2: { start: '11:30', minutes: 60 } },
  },
]
