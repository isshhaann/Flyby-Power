// ============================================================
// FLYBY POWER — Solar Panel Cleaning Booking
// Client logic for booking.html: stepper, selection cards,
// calendar + time slots, live summary, validation and the
// Google Apps Script submission that saves the booking to Google Sheets.
// ============================================================
import {
  SYSTEM_SIZES,
  PLANS,
  TIME_SLOTS,
  computeQuote,
  formatINR,
  visitsLabel,
  normalizeIndianPhone,
  getZonedNow,
  getTodayISO,
  getNowMinutes,
} from './booking-data.js';

// Replace with the live Flyby Power WhatsApp business number
// (country code + number, digits only) when it is available.
const WHATSAPP_NUMBER = '91XXXXXXXXXX';
const WA_BASE = `https://wa.me/${WHATSAPP_NUMBER}`;
// Google Apps Script Web App endpoint used to store bookings in the team's
// Google Sheet. Deploy the script in google-apps-script/Code.gs with access
// set to "Anyone", then replace the placeholder below with the /exec URL.
// This URL is not a secret; never put Google passwords or API keys here.
const BOOKING_ENDPOINT =
  'https://script.google.com/macros/s/AKfycbweYLyVfS7lNzrhJwWHMMwnDbvxFkU9_oYe-fpOW1S7pEWUXs-ssHDnsMfAujebmNKzVA/exec';
const BOOKING_ENDPOINT_PLACEHOLDER = 'REPLACE_WITH_YOUR_DEPLOYMENT_ID';
const BOOKING_REQUEST_TIMEOUT_MS = 30000;
const MAX_ADVANCE_DAYS = 366;
const FIELD_NAMES = ['fullName', 'phone', 'email', 'address', 'district', 'instructions'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

const el = {
  header: $('#navbar'),
  menuBtn: $('#navHamburger'),
  menuLinks: $('#navLinks'),
  overlay: $('#navOverlay'),
  card: $('#bookingCard'),
  layout: $('#bookingLayout'),
  confirmation: $('#bkConfirmation'),
  stepper: $('.bk-stepper'),
  stepBtns: $$('.bk-step'),
  panels: $$('.bk-panel'),
  sizeGrid: $('.bk-size-grid'),
  planGrid: $('.bk-plan-grid'),
  sizeError: $('#bkSizeError'),
  planError: $('#bkPlanError'),
  systemInputs: $$('input[name="systemSize"]'),
  planInputs: $$('input[name="cleaningPlan"]'),
  calendar: $('#bkCalendar'),
  calPrev: $('#bkCalPrev'),
  calNext: $('#bkCalNext'),
  calMonth: $('#bkCalMonth'),
  calDays: $('#bkCalDays'),
  dateError: $('#bkDateError'),
  slots: $('#bkTimeSlots'),
  slotButtons: $$('#bkTimeSlots .bk-slot'),
  slotHint: $('#bkSlotHint'),
  timeError: $('#bkTimeError'),
  form: $('#bkForm'),
  fullName: $('#bkFullName'),
  phone: $('#bkPhone'),
  email: $('#bkEmail'),
  address: $('#bkAddress'),
  district: $('#bkDistrict'),
  instructions: $('#bkInstructions'),
  submitError: $('#bkSubmitError'),
  submitErrorText: $('#bkSubmitErrorText'),
  submitErrorWa: $('#bkSubmitErrorWa'),
  backBtn: $('#bkBackBtn'),
  primaryBtn: $('#bkPrimaryBtn'),
  primaryLabel: $('#bkPrimaryLabel'),
  navRow: $('#bkNavRow'),
  sumSystem: $('#sumSystem'),
  sumPlan: $('#sumPlan'),
  sumVisits: $('#sumVisits'),
  sumDate: $('#sumDate'),
  sumTime: $('#sumTime'),
  sumTotal: $('#sumTotal'),
  sumTotalNote: $('#sumTotalNote'),
  waBtn: $('#bkWaBtn'),
  confirmTitle: $('#bkConfirmTitle'),
  confRef: $('#confRef'),
  confName: $('#confName'),
  confStatus: $('#confStatus'),
  confSystem: $('#confSystem'),
  confPlan: $('#confPlan'),
  confDate: $('#confDate'),
  confTime: $('#confTime'),
  confAmount: $('#confAmount'),
  confAmountNote: $('#confAmountNote'),
  privacyModal: $('#bkPrivacyModal'),
  termsModal: $('#bkTermsModal'),
  live: $('#bkLive'),
};

const inputEls = {
  fullName: el.fullName,
  phone: el.phone,
  email: el.email,
  address: el.address,
  district: el.district,
  instructions: el.instructions,
};

const errorEls = {};
FIELD_NAMES.forEach((name) => {
  errorEls[name] = $(`#err-${name}`);
});

const state = {
  step: 1,
  systemId: null,
  planId: null,
  selectedDate: '',
  selectedTime: '',
  viewYear: 0,
  viewMonth: 0,
  submitting: false,
  confirmed: false,
  attemptedStep3: false,
  idempotencyKey: null,
};

const errors = {
  systemId: '',
  planId: '',
  date: '',
  time: '',
  fullName: '',
  phone: '',
  email: '',
  address: '',
  district: '',
  instructions: '',
  submit: '',
};

const initialNow = getZonedNow();
state.viewYear = initialNow.year;
state.viewMonth = initialNow.month - 1;

/* ------------------------------------------------------------
   Small helpers
   ------------------------------------------------------------ */
const pad2 = (value) => String(value).padStart(2, '0');

function motionReduced() {
  return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

function announce(message) {
  if (!el.live) return;
  el.live.textContent = '';
  window.setTimeout(() => {
    el.live.textContent = message;
  }, 40);
}

function scrollToEl(target, offset = 130) {
  if (!target) return;
  const top = target.getBoundingClientRect().top + window.scrollY - offset;
  window.scrollTo({ top: Math.max(0, top), behavior: motionReduced() ? 'auto' : 'smooth' });
}

function scrollToCard() {
  if (!el.card) return;
  const top = el.card.getBoundingClientRect().top + window.scrollY - 92;
  window.scrollTo({ top: Math.max(0, top), behavior: motionReduced() ? 'auto' : 'smooth' });
}

function addDaysISO(iso, days) {
  const [year, month, day] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

function isoToUTCDate(iso) {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function formatDateLong(iso) {
  if (!iso) return '';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(isoToUTCDate(iso));
}

function formatDateFull(iso) {
  if (!iso) return '';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(isoToUTCDate(iso));
}

function formatMonth(year, monthIndex) {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  }).format(new Date(Date.UTC(year, monthIndex, 1)));
}

/* ------------------------------------------------------------
   Availability rules (mirrors booking-server.js / booking-data.js)
   ------------------------------------------------------------ */
function calendarBounds(now = new Date()) {
  const today = getTodayISO(now);
  const maxISO = addDaysISO(today, MAX_ADVANCE_DAYS);
  const [todayYear, todayMonth] = today.split('-').map(Number);
  const [maxYear, maxMonth] = maxISO.split('-').map(Number);
  return {
    today,
    maxISO,
    minIndex: todayYear * 12 + (todayMonth - 1),
    maxIndex: maxYear * 12 + (maxMonth - 1),
  };
}

function isDaySelectable(iso, now = new Date()) {
  if (!iso) return false;
  const { today, maxISO } = calendarBounds(now);
  if (iso < today || iso > maxISO) return false;
  if (iso === today) {
    const nowMinutes = getNowMinutes(now);
    return TIME_SLOTS.some((slot) => slot.startMinutes > nowMinutes);
  }
  return true;
}

function slotIsAvailable(iso, slotId, now = new Date()) {
  if (!iso || !slotId || !isDaySelectable(iso, now)) return false;
  const slot = TIME_SLOTS.find((item) => item.id === slotId);
  if (!slot) return false;
  if (iso === getTodayISO(now) && slot.startMinutes <= getNowMinutes(now)) return false;
  return true;
}

/* ------------------------------------------------------------
   Header: scrolled state + mobile menu
   ------------------------------------------------------------ */
let menuOpen = false;

function syncBodyScrollLock() {
  const dialogOpen = Boolean(document.querySelector('dialog[open]'));
  document.body.classList.toggle('bk-no-scroll', menuOpen || dialogOpen);
}

function setMenu(open) {
  menuOpen = Boolean(open);
  if (!el.menuBtn || !el.menuLinks || !el.overlay) return;
  el.header.classList.toggle('menu-open', menuOpen);
  el.menuBtn.classList.toggle('active', menuOpen);
  el.menuLinks.classList.toggle('active', menuOpen);
  el.overlay.classList.toggle('active', menuOpen);
  el.menuBtn.setAttribute('aria-expanded', menuOpen ? 'true' : 'false');
  el.menuBtn.setAttribute('aria-label', menuOpen ? 'Close menu' : 'Open menu');
  syncBodyScrollLock();
}

function onHeaderScroll() {
  if (!el.header) return;
  el.header.classList.toggle('scrolled', window.scrollY > 50);
}

/* ------------------------------------------------------------
   Selection cards
   ------------------------------------------------------------ */
function updateSelectedCards() {
  el.systemInputs.forEach((input) => {
    const card = input.closest('.bk-size-card');
    if (card) card.classList.toggle('is-selected', input.checked);
  });
  el.planInputs.forEach((input) => {
    const card = input.closest('.bk-plan-card');
    if (card) card.classList.toggle('is-selected', input.checked);
  });
}

/* ------------------------------------------------------------
   Booking summary + WhatsApp links
   ------------------------------------------------------------ */
function getQuoteView() {
  const system = state.systemId ? SYSTEM_SIZES[state.systemId] : null;
  const plan = state.planId ? PLANS[state.planId] : null;

  if (!plan) {
    return {
      system,
      plan,
      totalText: '',
      note: 'Select a cleaning plan to see your total.',
      custom: false,
    };
  }

  const quote = system ? computeQuote(system.id, plan.id) : null;
  const custom = quote ? quote.custom : Boolean(plan.custom);

  if (custom) {
    let note = 'Our team will confirm a custom quote before your visit.';
    if (system && system.custom && plan.custom) {
      note = 'Custom quote — we will confirm plan and pricing before your visit.';
    } else if (system && system.custom) {
      note = 'Custom quote for systems above 10 kW — confirmed before your visit.';
    } else if (system) {
      note = 'Tailored annual care — we will share your quote before your visit.';
    } else if (plan.custom) {
      note = 'Select your system size for a tailored quote.';
    }
    return { system, plan, totalText: 'Price on request', note, custom: true };
  }

  const amount = quote ? quote.amount : plan.price;
  return {
    system,
    plan,
    totalText: formatINR(amount),
    note: plan.id === 'wash' ? 'One-time visit · Pay after the clean' : 'Billed yearly · 2 scheduled visits',
    custom: false,
  };
}

function setSummaryValue(node, value) {
  if (!node) return;
  const hasValue = Boolean(value);
  node.textContent = hasValue ? value : '—';
  node.classList.toggle('is-set', hasValue);
  node.classList.toggle('is-empty', !hasValue);
}

function buildWhatsAppMessage() {
  const view = getQuoteView();
  const slot = TIME_SLOTS.find((item) => item.id === state.selectedTime) || null;
  const lines = ['Hello FLYBY POWER, I would like to book a solar panel cleaning.'];
  lines.push(
    `System size: ${view.system ? `${view.system.name} (${view.system.panels})` : 'Not selected yet'}`
  );
  lines.push(`Cleaning plan: ${view.plan ? view.plan.name : 'Not selected yet'}`);
  if (view.plan) lines.push(`Visits: ${visitsLabel(view.plan.id)}`);
  lines.push(`Preferred date: ${state.selectedDate ? formatDateLong(state.selectedDate) : 'Not selected yet'}`);
  lines.push(`Preferred time: ${slot ? slot.label : 'Not selected yet'}`);
  lines.push(`Total: ${view.totalText || 'To be confirmed'}`);
  lines.push('Please confirm availability. Thank you.');
  return lines.join('\n');
}

function updateWhatsAppLinks() {
  const href = `${WA_BASE}?text=${encodeURIComponent(buildWhatsAppMessage())}`;
  if (el.waBtn) el.waBtn.setAttribute('href', href);
  if (el.submitErrorWa) el.submitErrorWa.setAttribute('href', href);
}

function renderSummary() {
  const view = getQuoteView();
  const slot = TIME_SLOTS.find((item) => item.id === state.selectedTime) || null;

  setSummaryValue(el.sumSystem, view.system ? view.system.name : '');
  setSummaryValue(el.sumPlan, view.plan ? view.plan.name : '');
  setSummaryValue(el.sumVisits, view.plan ? visitsLabel(view.plan.id) : '');
  setSummaryValue(el.sumDate, state.selectedDate ? formatDateLong(state.selectedDate) : '');
  setSummaryValue(el.sumTime, slot ? slot.label : '');

  if (el.sumTotal) {
    el.sumTotal.textContent = view.totalText || '—';
    el.sumTotal.classList.toggle('is-custom', view.totalText === 'Price on request');
  }
  if (el.sumTotalNote) el.sumTotalNote.textContent = view.note;
  updateWhatsAppLinks();
}

/* ------------------------------------------------------------
   Calendar
   ------------------------------------------------------------ */
function renderCalendar(restoreFocus = false) {
  const bounds = calendarBounds();
  let index = state.viewYear * 12 + state.viewMonth;
  index = Math.min(Math.max(index, bounds.minIndex), bounds.maxIndex);
  state.viewYear = Math.floor(index / 12);
  state.viewMonth = index % 12;

  if (el.calMonth) el.calMonth.textContent = formatMonth(state.viewYear, state.viewMonth);
  if (el.calPrev) el.calPrev.disabled = index <= bounds.minIndex;
  if (el.calNext) el.calNext.disabled = index >= bounds.maxIndex;

  const now = new Date();
  const today = getTodayISO(now);
  const firstWeekday = new Date(Date.UTC(state.viewYear, state.viewMonth, 1)).getUTCDay();
  const leadingBlanks = (firstWeekday + 6) % 7; // Monday-first grid
  const daysInMonth = new Date(Date.UTC(state.viewYear, state.viewMonth + 1, 0)).getUTCDate();
  const fragment = document.createDocumentFragment();

  for (let i = 0; i < leadingBlanks; i += 1) {
    const blank = document.createElement('span');
    blank.className = 'bk-cal-day is-empty';
    blank.setAttribute('aria-hidden', 'true');
    fragment.appendChild(blank);
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    const iso = `${state.viewYear}-${pad2(state.viewMonth + 1)}-${pad2(day)}`;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'bk-cal-day';
    button.dataset.date = iso;
    button.textContent = String(day);

    const isToday = iso === today;
    const selectable = isDaySelectable(iso, now);
    const selected = state.selectedDate === iso;

    if (isToday) button.classList.add('is-today');
    if (selected) button.classList.add('is-selected');
    if (!selectable) button.disabled = true;
    button.setAttribute('aria-pressed', selected ? 'true' : 'false');
    let label = formatDateFull(iso);
    if (isToday) label = `Today, ${label}`;
    if (!selectable) label = `${label}, unavailable`;
    button.setAttribute('aria-label', label);
    fragment.appendChild(button);
  }

  if (!el.calDays) return;
  el.calDays.replaceChildren(fragment);

  if (restoreFocus) {
    const focusTarget =
      el.calDays.querySelector('.bk-cal-day.is-selected') ||
      el.calDays.querySelector('.bk-cal-day:not(:disabled):not(.is-empty)');
    if (focusTarget) focusTarget.focus({ preventScroll: true });
  }
}

function changeMonth(delta) {
  const bounds = calendarBounds();
  const current = state.viewYear * 12 + state.viewMonth;
  const next = Math.min(Math.max(current + delta, bounds.minIndex), bounds.maxIndex);
  if (next === current) return;
  state.viewYear = Math.floor(next / 12);
  state.viewMonth = next % 12;
  renderCalendar(false);
}

/* ------------------------------------------------------------
   Time slots
   ------------------------------------------------------------ */
function renderSlots() {
  const now = new Date();
  const today = getTodayISO(now);
  const nowMinutes = getNowMinutes(now);
  const date = state.selectedDate;
  let availableCount = 0;
  let clearedSelection = false;

  el.slotButtons.forEach((button) => {
    const slot = TIME_SLOTS.find((item) => item.id === button.dataset.slot);
    if (!slot) return;
    const available = Boolean(date) && slotIsAvailable(date, slot.id, now);
    if (available) availableCount += 1;
    if (!available && state.selectedTime === slot.id) {
      state.selectedTime = '';
      clearedSelection = true;
    }
    const selected = available && state.selectedTime === slot.id;
    button.disabled = !available;
    button.setAttribute('aria-pressed', selected ? 'true' : 'false');

    const note = $('.bk-slot-note', button);
    if (note) {
      let text = '';
      if (selected) text = 'Selected';
      else if (date && !available) {
        text = date === today && slot.startMinutes <= nowMinutes ? 'Passed' : 'Unavailable';
      }
      note.textContent = text;
    }
  });

  if (el.slotHint) {
    if (!date) {
      el.slotHint.textContent = 'Select a date first to view available times.';
    } else if (availableCount > 0) {
      el.slotHint.textContent = `${date === today ? 'Today' : formatDateLong(date)} · All times shown in IST`;
    } else {
      el.slotHint.textContent = 'No time slots are left for this date. Please choose another day.';
    }
  }

  if (el.slots) el.slots.classList.toggle('is-invalid', Boolean(errors.time));
  if (clearedSelection) renderSummary();
}

function selectDate(iso) {
  if (!isDaySelectable(iso)) return;
  const hadTimeError = Boolean(errors.time);
  state.selectedDate = iso;
  state.idempotencyKey = null;
  errors.date = '';
  if (state.selectedTime && !slotIsAvailable(iso, state.selectedTime)) {
    state.selectedTime = '';
  }
  if (hadTimeError) {
    errors.time = state.selectedTime ? '' : 'Please choose an available time slot.';
  }
  syncStep2Errors();
  renderCalendar(true);
  renderSlots();
  renderSummary();
}

function selectSlot(slotId) {
  if (!slotIsAvailable(state.selectedDate, slotId)) {
    renderSlots();
    return;
  }
  state.selectedTime = slotId;
  state.idempotencyKey = null;
  errors.time = '';
  syncStep2Errors();
  renderSlots();
  renderSummary();
}

/* ------------------------------------------------------------
   Error rendering
   ------------------------------------------------------------ */
function syncStep1Errors() {
  if (el.sizeError) {
    el.sizeError.textContent = errors.systemId || '';
    el.sizeError.hidden = !errors.systemId;
  }
  if (el.sizeGrid) {
    el.sizeGrid.classList.toggle('is-invalid', Boolean(errors.systemId));
    if (errors.systemId) el.sizeGrid.setAttribute('aria-invalid', 'true');
    else el.sizeGrid.removeAttribute('aria-invalid');
  }
  if (el.planError) {
    el.planError.textContent = errors.planId || '';
    el.planError.hidden = !errors.planId;
  }
  if (el.planGrid) {
    el.planGrid.classList.toggle('is-invalid', Boolean(errors.planId));
    if (errors.planId) el.planGrid.setAttribute('aria-invalid', 'true');
    else el.planGrid.removeAttribute('aria-invalid');
  }
}

function syncStep2Errors() {
  if (el.dateError) {
    el.dateError.textContent = errors.date || '';
    el.dateError.hidden = !errors.date;
  }
  if (el.calendar) el.calendar.classList.toggle('is-invalid', Boolean(errors.date));
  if (el.calDays) {
    if (errors.date) el.calDays.setAttribute('aria-invalid', 'true');
    else el.calDays.removeAttribute('aria-invalid');
  }
  if (el.timeError) {
    el.timeError.textContent = errors.time || '';
    el.timeError.hidden = !errors.time;
  }
  if (el.slots) {
    el.slots.classList.toggle('is-invalid', Boolean(errors.time));
    if (errors.time) el.slots.setAttribute('aria-invalid', 'true');
    else el.slots.removeAttribute('aria-invalid');
  }
}

function syncFieldErrors() {
  FIELD_NAMES.forEach((name) => {
    const input = inputEls[name];
    const message = errorEls[name];
    const error = errors[name] || '';
    if (message) {
      message.textContent = error;
      message.hidden = !error;
    }
    if (input) {
      if (error) input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
    }
  });
}

function syncSubmitError() {
  if (!el.submitError) return;
  const message = errors.submit || '';
  el.submitError.hidden = !message;
  if (message && el.submitErrorText) el.submitErrorText.textContent = message;
}

function syncAllErrors() {
  syncStep1Errors();
  syncStep2Errors();
  syncFieldErrors();
  syncSubmitError();
}

function setSubmitError(message) {
  errors.submit = message || '';
  syncSubmitError();
}

function clearSubmitError() {
  if (!errors.submit) return;
  errors.submit = '';
  syncSubmitError();
}

/* ------------------------------------------------------------
   Customer details validation
   ------------------------------------------------------------ */
function validateField(name, value) {
  const text = typeof value === 'string' ? value : '';
  switch (name) {
    case 'fullName': {
      const cleaned = text.replace(/\s+/g, ' ').trim();
      if (!cleaned) return 'Please enter your full name.';
      if (cleaned.length < 2) return 'Your name must be at least 2 characters long.';
      if (cleaned.length > 80) return 'Your name must be 80 characters or fewer.';
      return '';
    }
    case 'phone': {
      if (!text.trim()) return 'Please enter your phone number.';
      if (!normalizeIndianPhone(text)) return 'Enter a valid 10-digit Indian mobile number (starting with 6–9).';
      return '';
    }
    case 'email': {
      const cleaned = text.trim();
      if (!cleaned) return '';
      if (cleaned.length > 120) return 'Email address must be 120 characters or fewer.';
      if (!EMAIL_RE.test(cleaned)) return 'Enter a valid email address, or leave this field blank.';
      return '';
    }
    case 'address': {
      const cleaned = text.trim();
      if (!cleaned) return 'Please enter your complete address.';
      if (cleaned.length < 10) return 'Please include a little more detail (at least 10 characters).';
      if (cleaned.length > 300) return 'Address must be 300 characters or fewer.';
      return '';
    }
    case 'district': {
      const cleaned = text.replace(/\s+/g, ' ').trim();
      if (!cleaned) return 'Please enter your district or location.';
      if (cleaned.length < 2) return 'Please enter a valid district or location.';
      if (cleaned.length > 80) return 'District / location must be 80 characters or fewer.';
      return '';
    }
    case 'instructions': {
      const cleaned = text.trim();
      if (cleaned.length > 600) return 'Please keep additional instructions to 600 characters or fewer.';
      return '';
    }
    default:
      return '';
  }
}

function readCustomer() {
  return {
    fullName: el.fullName ? el.fullName.value : '',
    phone: el.phone ? el.phone.value : '',
    email: el.email ? el.email.value : '',
    address: el.address ? el.address.value : '',
    district: el.district ? el.district.value : '',
    instructions: el.instructions ? el.instructions.value : '',
  };
}

function collectAndValidateCustomer() {
  const raw = readCustomer();
  let valid = true;
  FIELD_NAMES.forEach((name) => {
    const message = validateField(name, raw[name]);
    errors[name] = message;
    if (message) valid = false;
  });
  syncFieldErrors();
  return valid;
}

/* ------------------------------------------------------------
   Step validation and navigation
   ------------------------------------------------------------ */
function validateStep1() {
  errors.systemId =
    state.systemId && SYSTEM_SIZES[state.systemId] ? '' : 'Please choose your solar system size to continue.';
  errors.planId = state.planId && PLANS[state.planId] ? '' : 'Please choose a cleaning plan to continue.';
  syncStep1Errors();
  return !errors.systemId && !errors.planId;
}

function validateStep2() {
  const now = new Date();
  const { today, maxISO } = calendarBounds(now);

  if (!state.selectedDate) {
    errors.date = 'Please choose a date for your cleaning.';
  } else if (state.selectedDate < today) {
    errors.date = 'Please choose today or a future date.';
  } else if (state.selectedDate > maxISO) {
    errors.date = 'Please choose a date within the next 12 months.';
  } else if (!isDaySelectable(state.selectedDate, now)) {
    errors.date = 'No time slots are left for this date. Please choose another day.';
  } else {
    errors.date = '';
  }

  if (!state.selectedTime) {
    errors.time = state.selectedDate
      ? 'Please choose an available time slot.'
      : 'Choose a date, then pick an available time slot.';
  } else if (!slotIsAvailable(state.selectedDate, state.selectedTime, now)) {
    errors.time = 'That time slot is no longer available. Please pick another slot.';
  } else {
    errors.time = '';
  }

  renderSlots();
  syncStep2Errors();
  return !errors.date && !errors.time;
}

function updateActionButtons() {
  const submitting = state.submitting;
  if (el.primaryBtn) {
    el.primaryBtn.disabled = submitting || state.confirmed;
    el.primaryBtn.classList.toggle('is-loading', submitting);
    el.primaryBtn.classList.toggle('is-confirm', state.step === 3 && !submitting);
    el.primaryBtn.setAttribute('aria-busy', submitting ? 'true' : 'false');
  }
  if (el.primaryLabel) {
    el.primaryLabel.textContent = submitting
      ? 'Saving Booking...'
      : state.step === 3
        ? 'Confirm Booking'
        : 'Continue';
  }
  if (el.backBtn) el.backBtn.disabled = state.step === 1 || submitting || state.confirmed;
  el.stepBtns.forEach((button) => {
    if (submitting) button.setAttribute('aria-disabled', 'true');
    else button.removeAttribute('aria-disabled');
  });
}

function goToStep(step, { focus = true, scroll = true } = {}) {
  const target = Math.min(Math.max(Number(step) || 1, 1), 3);
  state.step = target;

  el.panels.forEach((panel) => {
    const active = Number(panel.dataset.panel) === target;
    panel.hidden = !active;
    panel.classList.toggle('is-active', active);
  });

  el.stepBtns.forEach((button) => {
    const value = Number(button.dataset.step);
    button.classList.toggle('is-active', value === target);
    button.classList.toggle('is-done', value < target);
    if (value === target) button.setAttribute('aria-current', 'step');
    else button.removeAttribute('aria-current');
  });

  if (el.stepper) el.stepper.style.setProperty('--progress', `${(target - 1) * 50}%`);
  updateActionButtons();

  if (scroll) {
    if (focus) {
      const panel = el.panels.find((item) => Number(item.dataset.panel) === target);
      const heading = panel ? $('.bk-panel-title', panel) : null;
      if (heading) heading.focus({ preventScroll: true });
    }
    scrollToCard();
  }
}

function focusFirstInvalidField() {
  for (const name of FIELD_NAMES) {
    if (errors[name] && inputEls[name]) {
      inputEls[name].focus({ preventScroll: true });
      scrollToEl(inputEls[name], 140);
      return true;
    }
  }
  return false;
}

function focusStepError(step) {
  if (step === 1) {
    const target = errors.systemId ? el.sizeError : errors.planId ? el.planError : null;
    if (target && !target.hidden) {
      target.focus({ preventScroll: true });
      scrollToEl(target, 130);
    }
    return;
  }
  if (step === 2) {
    const target = errors.date ? el.dateError : errors.time ? el.timeError : null;
    if (target && !target.hidden) {
      target.focus({ preventScroll: true });
      scrollToEl(target, 130);
    }
    return;
  }
  if (!focusFirstInvalidField() && errors.submit && el.submitError) {
    el.submitError.focus({ preventScroll: true });
    scrollToEl(el.submitError, 130);
  }
}

function handlePrimary() {
  if (state.submitting || state.confirmed) return;

  if (state.step === 1) {
    if (validateStep1()) {
      goToStep(2);
    } else {
      focusStepError(1);
      announce('Please choose your system size and cleaning plan to continue.');
    }
    return;
  }

  if (state.step === 2) {
    if (validateStep2()) {
      goToStep(3);
    } else {
      focusStepError(2);
      announce('Please choose an available date and time slot to continue.');
    }
    return;
  }

  submitBooking();
}

function handleStepClick(button) {
  if (state.submitting || state.confirmed) return;
  const target = Number(button.dataset.step);
  if (!target || target === state.step) return;

  if (target < state.step) {
    goToStep(target);
    return;
  }

  for (let step = state.step; step < target; step += 1) {
    const valid = step === 1 ? validateStep1() : validateStep2();
    if (!valid) {
      if (state.step !== step) goToStep(step, { focus: false, scroll: false });
      focusStepError(step);
      announce(
        step === 1
          ? 'Please complete your system size and cleaning plan first.'
          : 'Please choose an available date and time slot first.'
      );
      return;
    }
  }
  goToStep(target);
}

/* ------------------------------------------------------------
   Booking submission + confirmation
   ------------------------------------------------------------ */
function makeIdempotencyKey() {
  try {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return `bk-${window.crypto.randomUUID()}`;
    }
    if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(16);
      window.crypto.getRandomValues(bytes);
      return `bk-${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
    }
  } catch {
    // Fall through to the timestamp-based key below.
  }
  return `bk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function buildPayload() {
  const raw = readCustomer();
  const phone = normalizeIndianPhone(raw.phone) || '';
  return {
    systemId: state.systemId,
    planId: state.planId,
    date: state.selectedDate,
    time: state.selectedTime,
    customer: {
      fullName: raw.fullName.trim(),
      phone: phone ? `+91${phone}` : '',
      email: raw.email.trim(),
      address: raw.address.trim(),
      district: raw.district.trim(),
      instructions: raw.instructions.trim(),
    },
    idempotencyKey: state.idempotencyKey,
  };
}

/* ------------------------------------------------------------
   Google Apps Script (Google Sheets) booking backend
   ------------------------------------------------------------ */
function getBookingEndpoint() {
  const override =
    typeof window !== 'undefined' && typeof window.FLYBY_BOOKING_ENDPOINT === 'string'
      ? window.FLYBY_BOOKING_ENDPOINT.trim()
      : '';
  const url = override || String(BOOKING_ENDPOINT || '').trim();
  if (
    !url ||
    url.indexOf(BOOKING_ENDPOINT_PLACEHOLDER) !== -1 ||
    !/^https:\/\/script\.google\.com\/(?:a\/)?macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url)
  ) {
    return '';
  }
  return url;
}

function buildBookingParams(payload, quote) {
  const view = getQuoteView();
  const slot = TIME_SLOTS.find((item) => item.id === payload.time) || null;
  const params = new URLSearchParams();
  const totalPrice =
    quote && !quote.custom && quote.amount != null ? String(quote.amount) : 'On Request';

  params.append('requestId', payload.idempotencyKey);
  params.append('fullName', payload.customer.fullName);
  params.append('phone', payload.customer.phone);
  params.append('email', payload.customer.email);
  params.append('district', payload.customer.district);
  params.append('address', payload.customer.address);
  params.append('instructions', payload.customer.instructions);
  params.append('systemId', payload.systemId);
  params.append('system', view.system ? view.system.name : '');
  params.append('planId', payload.planId);
  params.append('plan', view.plan ? view.plan.name : '');
  params.append('visits', quote ? String(quote.visits) : '');
  params.append('preferredDate', payload.date);
  params.append('preferredTimeId', payload.time);
  params.append('preferredTime', slot ? slot.label : payload.time);
  params.append('totalPrice', totalPrice);
  params.append('source', 'booking-page');

  return params;
}

function readBookingResponse(response) {
  return response.text().then((text) => {
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    return data;
  });
}

function handleServerFieldErrors(fields, message) {
  let step1 = false;
  let step2 = false;
  let fieldIssue = false;

  Object.keys(fields || {}).forEach((key) => {
    if (!(key in errors)) return;
    errors[key] = String(fields[key] || '');
    if (key === 'systemId' || key === 'planId') step1 = true;
    else if (key === 'date' || key === 'time') step2 = true;
    else fieldIssue = true;
  });

  if (!step1 && !step2 && !fieldIssue) {
    const fallback = message || "We couldn't record your booking. Please try again.";
    setSubmitError(fallback);
    announce(fallback);
    if (el.submitError) el.submitError.focus({ preventScroll: true });
    scrollToEl(el.submitError, 130);
    return;
  }

  syncAllErrors();

  if (step1) {
    goToStep(1, { focus: false, scroll: false });
    focusStepError(1);
    announce(message || 'Please check your system size and cleaning plan.');
    return;
  }
  if (step2) {
    renderCalendar();
    renderSlots();
    syncStep2Errors();
    goToStep(2, { focus: false, scroll: false });
    focusStepError(2);
    announce(message || 'Please choose another date or time slot.');
    return;
  }

  focusFirstInvalidField();
  announce(message || 'Please check the highlighted details and try again.');
}

function showConfirmation(booking) {
  state.confirmed = true;
  state.submitting = false;

  const bookingId = String(booking.bookingId || booking.reference || '').trim();
  const status = String(booking.status || 'Pending').trim() || 'Pending';
  const slot = TIME_SLOTS.find((item) => item.id === booking.time) || null;
  const custom = Boolean(booking.customQuote) || booking.amount == null;

  if (el.confRef) el.confRef.textContent = bookingId;
  if (el.confStatus) el.confStatus.textContent = status;
  if (el.confName) el.confName.textContent = booking.customerName || readCustomer().fullName.trim();
  if (el.confSystem) el.confSystem.textContent = booking.systemSize || '—';
  if (el.confPlan) el.confPlan.textContent = booking.plan || '—';
  if (el.confDate) el.confDate.textContent = formatDateLong(booking.date || state.selectedDate);
  if (el.confTime) {
    el.confTime.textContent =
      booking.timeLabel || (slot ? slot.label : state.selectedTime ? state.selectedTime : '—');
  }
  if (el.confAmount) el.confAmount.textContent = custom ? 'Price on request' : formatINR(booking.amount);
  if (el.confAmountNote) el.confAmountNote.hidden = !custom;

  if (el.layout) el.layout.hidden = true;
  if (el.confirmation) el.confirmation.hidden = false;
  updateActionButtons();

  announce(`Booking confirmed. Your booking ID is ${bookingId}. Status: ${status}.`);
  if (el.confirmTitle) el.confirmTitle.focus({ preventScroll: true });
  scrollToCard();
}

async function submitBooking() {
  if (state.submitting || state.confirmed) return;
  state.attemptedStep3 = true;

  const step1Ok = validateStep1();
  const step2Ok = validateStep2();
  const step3Ok = collectAndValidateCustomer();

  if (!step1Ok) {
    goToStep(1, { focus: false, scroll: false });
    focusStepError(1);
    announce('Please choose your system size and cleaning plan.');
    return;
  }
  if (!step2Ok) {
    goToStep(2, { focus: false, scroll: false });
    focusStepError(2);
    announce('Please choose an available date and time slot.');
    return;
  }
  if (!step3Ok) {
    focusFirstInvalidField();
    announce('Please check the highlighted fields and try again.');
    return;
  }

  clearSubmitError();

  const endpoint = getBookingEndpoint();
  if (!endpoint) {
    const message =
      'Online booking is temporarily unavailable. Please try again shortly or send us a message on WhatsApp.';
    setSubmitError(message);
    announce(message);
    if (el.submitError) el.submitError.focus({ preventScroll: true });
    scrollToEl(el.submitError, 130);
    return;
  }

  if (!state.idempotencyKey) state.idempotencyKey = makeIdempotencyKey();
  const payload = buildPayload();
  const quote = computeQuote(payload.systemId, payload.planId);
  const requestBody = buildBookingParams(payload, quote);

  state.submitting = true;
  updateActionButtons();

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), BOOKING_REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      body: requestBody,
      signal: controller.signal,
      redirect: 'follow',
    });

    const data = await readBookingResponse(response);

    if (!response.ok) {
      const serverMessage =
        data && typeof data.error === 'string' && data.error.trim() ? data.error.trim() : '';
      const error = new Error(
        response.status >= 500
          ? "We couldn't save your booking right now. Your details are still here — please try again in a moment."
          : serverMessage || 'Please check your details and try again.'
      );
      error.status = response.status;
      error.fields =
        data && data.fields && typeof data.fields === 'object' && !Array.isArray(data.fields)
          ? data.fields
          : null;
      throw error;
    }

    if (!data || typeof data !== 'object') {
      const error = new Error('The booking service returned an unreadable response. Please try again.');
      error.status = response.status;
      throw error;
    }

    if (data.ok !== true) {
      const serverMessage =
        typeof data.error === 'string' && data.error.trim() ? data.error.trim() : '';
      const error = new Error(serverMessage || 'Please check your details and try again.');
      error.status = response.status;
      error.fields =
        data.fields && typeof data.fields === 'object' && !Array.isArray(data.fields)
          ? data.fields
          : null;
      throw error;
    }

    // Only a structured acknowledgement from the web app counts as a saved
    // booking. HTML error/login pages or empty bodies are treated as failures.
    const booking = data.booking;
    const bookingId =
      booking && typeof booking.bookingId === 'string' && booking.bookingId.trim()
        ? booking.bookingId.trim()
        : booking && typeof booking.reference === 'string'
          ? booking.reference.trim()
          : '';
    if (!booking || !bookingId) {
      const error = new Error('The booking service did not confirm a saved booking ID.');
      error.status = response.status;
      throw error;
    }

    if (!booking.bookingId) booking.bookingId = bookingId;
    if (!booking.reference) booking.reference = bookingId;

    showConfirmation(booking);
  } catch (error) {
    if (error && error.fields) {
      handleServerFieldErrors(error.fields, error.message);
    } else {
      let message;
      if (error && error.name === 'AbortError') {
        message =
          'Your booking request timed out. Your details are still here — please try again, or send us a message on WhatsApp.';
      } else if (error && typeof error.status === 'number' && error.status < 500) {
        message = error.message || 'Please check your details and try again.';
      } else {
        message =
          "We couldn't confirm your booking right now. Your details are still here — please try again, or send us a message on WhatsApp.";
      }
      setSubmitError(message);
      announce(message);
      if (el.submitError) el.submitError.focus({ preventScroll: true });
      scrollToEl(el.submitError, 130);
    }
  } finally {
    window.clearTimeout(timeoutId);
    state.submitting = false;
    updateActionButtons();
  }
}

/* ------------------------------------------------------------
   Legal dialogs
   ------------------------------------------------------------ */
function openDialog(dialog) {
  if (!dialog) return;
  if (typeof dialog.showModal === 'function') {
    if (!dialog.open) dialog.showModal();
  } else {
    dialog.setAttribute('open', '');
  }
  syncBodyScrollLock();
}

function closeDialog(dialog) {
  if (!dialog) return;
  if (typeof dialog.close === 'function') {
    if (dialog.open) dialog.close();
  } else {
    dialog.removeAttribute('open');
    syncBodyScrollLock();
  }
}

/* ------------------------------------------------------------
   Event wiring
   ------------------------------------------------------------ */
function wireEvents() {
  window.addEventListener('scroll', onHeaderScroll, { passive: true });

  if (el.menuBtn) {
    el.menuBtn.addEventListener('click', () => setMenu(!menuOpen));
  }
  if (el.overlay) {
    el.overlay.addEventListener('click', () => {
      if (menuOpen) setMenu(false);
    });
  }
  if (el.menuLinks) {
    $$('a', el.menuLinks).forEach((link) => {
      link.addEventListener('click', () => {
        if (menuOpen) setMenu(false);
      });
    });
  }
  document.addEventListener('click', (event) => {
    if (menuOpen && el.header && !el.header.contains(event.target)) setMenu(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && menuOpen) {
      setMenu(false);
      if (el.menuBtn) el.menuBtn.focus();
    }
  });
  window.addEventListener('resize', () => {
    if (menuOpen && window.innerWidth > 960) setMenu(false);
  });

  el.systemInputs.forEach((input) => {
    input.addEventListener('change', () => {
      if (!input.checked) return;
      state.systemId = input.value;
      state.idempotencyKey = null;
      errors.systemId = '';
      syncStep1Errors();
      updateSelectedCards();
      renderSummary();
    });
  });

  el.planInputs.forEach((input) => {
    input.addEventListener('change', () => {
      if (!input.checked) return;
      state.planId = input.value;
      state.idempotencyKey = null;
      errors.planId = '';
      syncStep1Errors();
      updateSelectedCards();
      renderSummary();
    });
  });

  if (el.calPrev) el.calPrev.addEventListener('click', () => changeMonth(-1));
  if (el.calNext) el.calNext.addEventListener('click', () => changeMonth(1));
  if (el.calDays) {
    el.calDays.addEventListener('click', (event) => {
      const button = event.target.closest('button.bk-cal-day');
      if (!button || button.disabled || !button.dataset.date) return;
      selectDate(button.dataset.date);
    });
  }
  el.slotButtons.forEach((button) => {
    button.addEventListener('click', () => {
      if (button.disabled) return;
      selectSlot(button.dataset.slot);
    });
  });

  if (el.primaryBtn) el.primaryBtn.addEventListener('click', handlePrimary);
  if (el.backBtn) {
    el.backBtn.addEventListener('click', () => {
      if (state.submitting || state.confirmed) return;
      if (state.step > 1) goToStep(state.step - 1);
    });
  }
  el.stepBtns.forEach((button) => {
    button.addEventListener('click', () => handleStepClick(button));
  });

  if (el.form) {
    el.form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (state.step === 3) submitBooking();
    });
  }

  FIELD_NAMES.forEach((name) => {
    const input = inputEls[name];
    if (!input) return;
    input.addEventListener('input', () => {
      state.idempotencyKey = null;
      if (errors.submit) clearSubmitError();
      if (errors[name]) {
        errors[name] = validateField(name, input.value);
        syncFieldErrors();
      }
    });
    input.addEventListener('blur', () => {
      if (state.attemptedStep3 || input.value.trim() !== '') {
        const next = validateField(name, input.value);
        if (next || errors[name]) {
          errors[name] = next;
          syncFieldErrors();
        }
      }
    });
  });

  $$('[data-legal]').forEach((button) => {
    button.addEventListener('click', (event) => {
      event.preventDefault();
      const dialog = button.dataset.legal === 'privacy' ? el.privacyModal : el.termsModal;
      openDialog(dialog);
    });
  });

  [el.privacyModal, el.termsModal].forEach((dialog) => {
    if (!dialog) return;
    $$('[data-close-dialog]', dialog).forEach((button) => {
      button.addEventListener('click', () => closeDialog(dialog));
    });
    dialog.addEventListener('click', (event) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const inside =
        event.clientX >= rect.left &&
        event.clientX <= rect.right &&
        event.clientY >= rect.top &&
        event.clientY <= rect.bottom;
      if (!inside) closeDialog(dialog);
    });
    dialog.addEventListener('close', syncBodyScrollLock);
  });
}

function init() {
  if (el.sizeGrid) el.sizeGrid.setAttribute('aria-describedby', 'bkSizeError');
  if (el.planGrid) el.planGrid.setAttribute('aria-describedby', 'bkPlanError');
  if (el.slots) el.slots.setAttribute('aria-describedby', 'bkSlotHint bkTimeError');

  updateSelectedCards();
  syncAllErrors();
  goToStep(1, { focus: false, scroll: false });
  renderCalendar();
  renderSlots();
  renderSummary();
  onHeaderScroll();
}

wireEvents();
init();

