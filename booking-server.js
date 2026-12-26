// Booking API used by the Vite dev and preview servers.
//
//   POST /api/bookings   – validates, prices and records a solar cleaning booking
//
// Records are appended to ~/.flyby-power/bookings.jsonl (override with BOOKING_DATA_FILE).
// The file lives outside the web root so customer details are never served as a static asset.
// The browser only displays the confirmation screen after this endpoint returns a stored reference.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  SYSTEM_SIZES,
  PLANS,
  TIME_SLOTS,
  computeQuote,
  normalizeIndianPhone,
  getTodayISO,
  getNowMinutes,
} from './booking-data.js';

const MAX_BODY_BYTES = 32 * 1024;
const RATE_WINDOW_MS = 60 * 1000;
const RATE_MAX_REQUESTS = 20;
const REFERENCE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const rateBuckets = new Map();

export function getBookingStorePath() {
  const configured = process.env.BOOKING_DATA_FILE;
  return configured ? path.resolve(configured) : path.join(os.homedir(), '.flyby-power', 'bookings.jsonl');
}

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function sendJson(res, status, body) {
  if (res.writableEnded) return;
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(body));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let tooLarge = false;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        tooLarge = true;
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (tooLarge) return reject(httpError(413, 'Request body is too large.'));
      const text = Buffer.concat(chunks).toString('utf8');
      if (!text.trim()) return reject(httpError(400, 'Request body is required.'));
      try {
        const parsed = JSON.parse(text);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          return reject(httpError(400, 'Invalid request body.'));
        }
        resolve(parsed);
      } catch {
        reject(httpError(400, 'Invalid JSON body.'));
      }
    });
    req.on('error', () => reject(httpError(400, 'Could not read the request body.')));
  });
}

function isRateLimited(key) {
  const now = Date.now();
  const hits = (rateBuckets.get(key) || []).filter((time) => now - time < RATE_WINDOW_MS);
  if (hits.length >= RATE_MAX_REQUESTS) {
    rateBuckets.set(key, hits);
    return true;
  }
  hits.push(now);
  rateBuckets.set(key, hits);
  if (rateBuckets.size > 500) {
    for (const [bucketKey, bucket] of rateBuckets) {
      if (!bucket.length || now - bucket[bucket.length - 1] > RATE_WINDOW_MS) rateBuckets.delete(bucketKey);
    }
  }
  return false;
}

function cleanLine(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function cleanMultiline(value) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/\r\n/g, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function isRealISODate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function addDaysISO(iso, days) {
  const [year, month, day] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

function validateBooking(payload, now = new Date()) {
  const errors = {};
  const rawCustomer = payload.customer && typeof payload.customer === 'object' && !Array.isArray(payload.customer)
    ? payload.customer
    : {};

  const systemId = typeof payload.systemId === 'string' ? payload.systemId.trim() : '';
  const planId = typeof payload.planId === 'string' ? payload.planId.trim() : '';
  const date = typeof payload.date === 'string' ? payload.date.trim() : '';
  const time = typeof payload.time === 'string' ? payload.time.trim() : '';
  const idempotencyKey = typeof payload.idempotencyKey === 'string' ? payload.idempotencyKey.trim() : '';

  if (!SYSTEM_SIZES[systemId]) errors.systemId = 'Choose a valid system size.';
  if (!PLANS[planId]) errors.planId = 'Choose a valid cleaning plan.';
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(idempotencyKey)) errors.idempotencyKey = 'Missing or invalid booking request key.';

  const today = getTodayISO(now);
  if (!isRealISODate(date)) errors.date = 'Choose a valid preferred date.';
  else if (date < today) errors.date = 'The preferred date cannot be in the past.';
  else if (date > addDaysISO(today, 366)) errors.date = 'Choose a date within the next 12 months.';

  const slot = TIME_SLOTS.find((item) => item.id === time);
  if (!slot) errors.time = 'Choose an available time slot.';
  else if (date === today && slot.startMinutes <= getNowMinutes(now)) errors.time = 'That time slot has already passed. Choose another slot.';

  const fullName = cleanLine(rawCustomer.fullName);
  const rawPhone = typeof rawCustomer.phone === 'string' ? rawCustomer.phone.trim() : '';
  const phone = normalizeIndianPhone(rawPhone);
  const email = cleanLine(rawCustomer.email).toLowerCase();
  const address = cleanMultiline(rawCustomer.address);
  const district = cleanLine(rawCustomer.district);
  const instructions = cleanMultiline(rawCustomer.instructions);

  if (fullName.length < 2 || fullName.length > 80) errors.fullName = 'Enter your full name (2–80 characters).';
  if (!phone) errors.phone = 'Enter a valid 10-digit Indian mobile number.';
  if (email && (email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email))) errors.email = 'Enter a valid email address or leave it blank.';
  if (address.length < 10 || address.length > 300) errors.address = 'Enter your complete address (10–300 characters).';
  if (district.length < 2 || district.length > 80) errors.district = 'Enter your district or location.';
  if (instructions.length > 600) errors.instructions = 'Additional instructions must be 600 characters or fewer.';

  return {
    errors,
    data: {
      systemId,
      planId,
      date,
      time,
      slot,
      idempotencyKey,
      customer: {
        fullName,
        phone: phone ? `+91${phone}` : '',
        email,
        address,
        district,
        instructions,
      },
    },
  };
}

function readRecords(file) {
  let raw;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch (error) {
    if (error && error.code === 'ENOENT') return [];
    throw error;
  }
  const records = [];
  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      records.push(JSON.parse(trimmed));
    } catch {
      // Ignore a damaged trailing line rather than failing every future booking.
    }
  }
  return records;
}

function toPublicBooking(record) {
  const system = SYSTEM_SIZES[record.systemId];
  const plan = PLANS[record.planId];
  const slot = TIME_SLOTS.find((item) => item.id === record.time);
  const customer = record.customer || {};
  return {
    reference: record.reference,
    customerName: customer.fullName || '',
    systemSize: system ? system.name : record.systemSize || '',
    plan: plan ? plan.name : record.plan || '',
    visits: record.visits,
    date: record.date,
    time: record.time,
    timeLabel: slot ? slot.label : record.timeLabel || '',
    amount: record.amount == null ? null : record.amount,
    customQuote: Boolean(record.customQuote),
    currency: 'INR',
  };
}

function makeReference(today, existingReferences) {
  const prefix = `FP-${today.slice(2).replace(/-/g, '')}-`;
  for (let attempt = 0; attempt < 25; attempt += 1) {
    const bytes = crypto.randomBytes(4);
    let suffix = '';
    for (let i = 0; i < 4; i += 1) suffix += REFERENCE_ALPHABET[bytes[i] % REFERENCE_ALPHABET.length];
    const reference = `${prefix}${suffix}`;
    if (!existingReferences.has(reference)) return reference;
  }
  throw new Error('Could not generate a unique booking reference.');
}

/**
 * Validates and stores one booking. Returns { status, body } for the HTTP layer.
 * Exported separately so it can be reused by a custom server or serverless wrapper.
 */
export function processBooking(payload, now = new Date()) {
  const { errors, data } = validateBooking(payload, now);
  if (Object.keys(errors).length > 0) {
    return {
      status: 400,
      body: { ok: false, error: 'Please check the highlighted details and try again.', fields: errors },
    };
  }

  const quote = computeQuote(data.systemId, data.planId);
  const system = SYSTEM_SIZES[data.systemId];
  const plan = PLANS[data.planId];
  const storePath = getBookingStorePath();
  const records = readRecords(storePath);

  const existing = records.find((record) => record && record.idempotencyKey === data.idempotencyKey);
  if (existing) {
    return { status: 200, body: { ok: true, booking: toPublicBooking(existing), duplicate: true } };
  }

  const today = getTodayISO(now);
  const existingReferences = new Set(records.map((record) => record && record.reference).filter(Boolean));
  const reference = makeReference(today, existingReferences);
  const createdAt = now.toISOString();

  const record = {
    idempotencyKey: data.idempotencyKey,
    reference,
    status: 'received',
    createdAt,
    systemId: data.systemId,
    planId: data.planId,
    visits: quote.visits,
    amount: quote.amount,
    customQuote: quote.custom,
    currency: 'INR',
    date: data.date,
    time: data.time,
    timeLabel: data.slot.label,
    customer: data.customer,
    source: 'booking-page',
  };

  fs.mkdirSync(path.dirname(storePath), { recursive: true, mode: 0o700 });
  fs.appendFileSync(storePath, `${JSON.stringify(record)}\n`, { encoding: 'utf8', mode: 0o600 });

  return {
    status: 201,
    body: {
      ok: true,
      booking: {
        ...toPublicBooking(record),
        systemSize: system.name,
        plan: plan.name,
      },
    },
  };
}

async function handleBookingRequest(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendJson(res, 405, { ok: false, error: 'Method not allowed. Use POST.' });
  }

  const clientKey = (req.socket && req.socket.remoteAddress) || 'unknown';
  if (isRateLimited(clientKey)) {
    return sendJson(res, 429, { ok: false, error: 'Too many booking attempts. Please wait a minute and try again.' });
  }

  const contentType = String(req.headers['content-type'] || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    return sendJson(res, 415, { ok: false, error: 'Content-Type must be application/json.' });
  }

  let payload;
  try {
    payload = await readJsonBody(req);
  } catch (error) {
    return sendJson(res, error.status || 400, { ok: false, error: error.message || 'Invalid request.' });
  }

  try {
    const result = processBooking(payload);
    return sendJson(res, result.status, result.body);
  } catch (error) {
    console.error('[booking-api] Failed to record booking:', error && error.message ? error.message : error);
    return sendJson(res, 500, {
      ok: false,
      error: 'We could not record your booking right now. Please try again in a moment.',
    });
  }
}

function middleware(req, res, next) {
  let pathname = '';
  try {
    pathname = new URL(req.url || '/', 'http://localhost').pathname;
  } catch {
    pathname = (req.url || '').split('?')[0];
  }
  if (pathname !== '/api/bookings' && pathname !== '/api/bookings/') {
    next();
    return;
  }
  handleBookingRequest(req, res).catch((error) => {
    console.error('[booking-api] Unexpected error:', error && error.message ? error.message : error);
    sendJson(res, 500, { ok: false, error: 'We could not record your booking right now. Please try again in a moment.' });
  });
}

export function bookingApiPlugin() {
  return {
    name: 'flyby-booking-api',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}
