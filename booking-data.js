// Shared booking catalogue + pricing rules.
// Imported by both the browser (booking.js) and the booking API (booking-server.js)
// so the price shown to the customer is always recomputed on the server.

export const BOOKING_TIME_ZONE = 'Asia/Kolkata';

export const SYSTEM_SIZES = Object.freeze({
  '3': { id: '3', name: 'Up to 3 kW', panels: '5–6 panels', custom: false },
  '5': { id: '5', name: '5 kW', panels: '8–9 panels', custom: false },
  '8': { id: '8', name: '8 kW', panels: '14–15 panels', custom: false },
  '10': { id: '10', name: '10 kW', panels: 'Larger homes', custom: false },
  '10plus': { id: '10plus', name: 'Above 10 kW', panels: 'Custom quote', custom: true },
});

export const PLANS = Object.freeze({
  wash: {
    id: 'wash',
    name: 'One-Time Wash',
    tagline: 'Single professional cleaning',
    price: 1300,
    unit: 'per visit',
    meta: 'Billed once · Pay after the clean',
    visits: 1,
    custom: false,
    features: ['Full panel wash', 'Before & after photographs', 'Quick visual inspection'],
  },
  care2: {
    id: 'care2',
    name: 'Care Plan · 2',
    tagline: 'Two scheduled cleanings annually',
    price: 2080,
    unit: 'per year',
    meta: '₹1,040 per visit · Billed yearly',
    visits: 2,
    custom: false,
    features: ['Two scheduled cleanings', 'Cleaning reminders', 'Before & after photographs', 'Priority booking'],
  },
  care4: {
    id: 'care4',
    name: 'Care Plan · 4',
    tagline: 'Four scheduled cleanings annually',
    price: null,
    unit: '',
    meta: 'Tailored annual care',
    visits: 4,
    custom: true,
    features: ['Four scheduled cleanings', 'Cleaning reminders', 'Before & after photographs', 'Priority booking'],
  },
});

export const TIME_SLOTS = Object.freeze([
  { id: '09:00', label: '9:00 AM – 11:00 AM', startMinutes: 9 * 60 },
  { id: '11:00', label: '11:00 AM – 1:00 PM', startMinutes: 11 * 60 },
  { id: '14:00', label: '2:00 PM – 4:00 PM', startMinutes: 14 * 60 },
  { id: '16:00', label: '4:00 PM – 6:00 PM', startMinutes: 16 * 60 },
]);

/** Price + visit count for a system/plan pair. `amount` is null when a custom quote is required. */
export function computeQuote(systemId, planId) {
  const system = SYSTEM_SIZES[systemId];
  const plan = PLANS[planId];
  if (!system || !plan) return null;
  const custom = Boolean(system.custom || plan.custom || plan.price == null);
  return {
    amount: custom ? null : plan.price,
    custom,
    visits: plan.visits,
    currency: 'INR',
  };
}

export function formatINR(amount) {
  if (amount == null || Number.isNaN(Number(amount))) return 'Price on request';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Number(amount));
}

export function visitsLabel(planId) {
  const plan = PLANS[planId];
  if (!plan) return '';
  return plan.visits === 1 ? '1 visit' : `${plan.visits} visits / year`;
}

/** Accepts 10-digit Indian mobile numbers, optionally prefixed with +91 / 91 / 0. */
export function normalizeIndianPhone(value) {
  const digits = String(value == null ? '' : value).replace(/\D/g, '');
  let local = digits;
  if (digits.length === 12 && digits.startsWith('91')) local = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0')) local = digits.slice(1);
  return /^[6-9]\d{9}$/.test(local) ? local : null;
}

/** Current wall-clock parts in the booking time zone (IST). */
export function getZonedNow(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: BOOKING_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now).reduce((acc, part) => {
    if (part.type !== 'literal') acc[part.type] = Number(part.value);
    return acc;
  }, {});
  return { year: parts.year, month: parts.month, day: parts.day, hour: parts.hour, minute: parts.minute };
}

export function pad2(value) {
  return String(value).padStart(2, '0');
}

/** Today's date in IST as YYYY-MM-DD. */
export function getTodayISO(now = new Date()) {
  const p = getZonedNow(now);
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)}`;
}

/** Minutes since midnight in IST. */
export function getNowMinutes(now = new Date()) {
  const p = getZonedNow(now);
  return p.hour * 60 + p.minute;
}
