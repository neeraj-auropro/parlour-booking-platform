// THE PARLOUR'S REAL DETAILS for launch day (go-live P1), written to the real Firebase project ONCE by
//   node scripts/launch-seed.mjs --project <id>          (docs/GO-LIVE.md, step 4)
//
// Fill it in from the DETAILS FORM (the go-live review's one-page form; docs/GO-LIVE.md "Before starting").
// The numbers in [brackets] below are that form's item numbers.
//
// ┌──────────────────────────────────────────────────────────────────────────────────────────────────────┐
// │ EVERY VALUE BELOW IS STILL A PLACEHOLDER, copied from sample-data.mjs. The seed refuses a real project │
// │ until READY is true. Set it to true only when every value comes from the filled-in form.             │
// └──────────────────────────────────────────────────────────────────────────────────────────────────────┘
//
// The repository is PUBLIC: write only what customers will see anyway (the parlour's name, area, public
// number, services and prices). Never a password, a key, a home address or a customer's details.
// The checks are the same as on the owner's screens (firestore.rules); `--dry-run` runs them with no sign-in.
// Fixed IDs: the owner's screens add their own documents beside these and the seed never touches those.
import { readBranding } from './branding.mjs'

/** Set to true only when every value below comes from the filled-in details form. */
export const READY = false

// [1] The name comes from branding.json, so the app's title, its icon label and the home page agree (go-live P2).
const branding = readBranding()

// One day in YYYY-MM-DD, `days` from today: only for the PLACEHOLDER offer, so it never goes stale. A real
// offer's last day is a fixed date from the form.
const daysFromToday = (days) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)

export const settings = {
  name: branding.name, // [1] PLACEHOLDER — change it in branding.json
  tagline: 'Beauty care, by appointment', // [2] PLACEHOLDER, at most 40 characters
  area: 'Sample Area, Hyderabad', // [3] PLACEHOLDER, "Locality, City" (Get directions, C-049)
  whatsapp: '+91 90000 00000', // [5] PLACEHOLDER, +91 and the 10-digit number; shown to customers
  timezone: 'Asia/Kolkata',
  // [12] PLACEHOLDER opening hours: 24-hour times; null = closed that day (weekly off)
  hours: {
    mon: { open: '10:00', close: '20:00' },
    tue: null,
    wed: { open: '10:00', close: '20:00' },
    thu: { open: '10:00', close: '20:00' },
    fri: { open: '10:00', close: '20:00' },
    sat: { open: '09:00', close: '21:00' },
    sun: { open: '09:00', close: '14:00' },
  },
  breaks: [{ start: '13:30', end: '14:30' }], // [13] PLACEHOLDER; [] = no break
  // [15] PLACEHOLDER booking rules
  rules: {
    windowDays: 14, // book up to N days ahead, 1–60
    minNoticeHours: 2, // at least N hours' notice, 0–72
    slotStepMinutes: 15, // 5, 10, 15, 20, 30 or 60; every service's minutes is a multiple of it
    requestExpiryHours: 4, // an unanswered request expires after N hours, 1–72
    cancelCutoffHours: 3, // she can cancel up to N hours before, 0–72
  },
  capacity: 1, // [16] PLACEHOLDER: customers served at the same time, 1–20 (C-001)
}

// [9] PLACEHOLDER categories, in menu order; names at most 40 characters
export const categories = [
  { id: 'threading', name: 'Threading', order: 1 },
  { id: 'waxing', name: 'Waxing', order: 2 },
  { id: 'facial', name: 'Facial', order: 3 },
  { id: 'hair', name: 'Hair', order: 4 },
  { id: 'bridal', name: 'Bridal', order: 5 },
]

// [8] PLACEHOLDER services: name at most 60 characters, whole rupees, minutes a multiple of the slot step,
// description optional (at most 120 characters), order within its category.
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

// [10] PLACEHOLDER packages: 2–10 of the services above (by id) at one price
export const packages = [
  { id: 'p1', name: 'Bridal glow', price: 3200, serviceIds: ['s6', 's3', 's4', 's1', 's7'], order: 1 },
  { id: 'p2', name: 'Festival ready', price: 1900, serviceIds: ['s5', 's1', 's2', 's7'], order: 2 },
].map((p) => ({ ...p, visible: true }))

// [11] PLACEHOLDER offer: a title (at most 60 characters) and its last day, YYYY-MM-DD; it runs to the end of
// that day in parlour time (C-074). [] = no offer.
export const offers = [{ id: 'o1', title: 'Festive offer: 15% off facials', lastDay: daysFromToday(7) }]
