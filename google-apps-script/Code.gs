/**
 * FLYBY POWER — Solar Panel Cleaning Booking API
 * Google Apps Script Web App backend for the Flyby Power booking page.
 *
 * SETUP (short version):
 *   1. Open your Google Sheet → Extensions → Apps Script.
 *   2. Replace Code.gs with this file and save.
 *   3. Deploy → New deployment → Web app.
 *        Execute as: Me
 *        Who has access: Anyone
 *   4. Copy the Web App URL ending in /exec and paste it into BOOKING_ENDPOINT
 *      at the top of booking.js.
 *
 * The script creates a "Bookings" tab with headers automatically. It validates
 * every field, recomputes the price, generates a unique Booking ID, sets the
 * status to "Pending", prevents duplicate submissions with an idempotency key,
 * and appends one row per confirmed booking.
 */

var SHEET_NAME = 'Bookings';
var SPREADSHEET_ID = ''; // Leave blank when this script is bound to the spreadsheet.
var TIME_ZONE = 'Asia/Kolkata';
var DEFAULT_STATUS = 'Pending';
var MAX_ADVANCE_DAYS = 366;
var LOCK_TIMEOUT_MS = 30000;

var HEADERS = [
  'Timestamp (IST)',
  'Booking ID',
  'Status',
  'Full Name',
  'Phone',
  'Email',
  'System Size (kW)',
  'Cleaning Plan',
  'Number of Visits',
  'Preferred Date',
  'Preferred Time',
  'Total Price (INR)',
  'District / Location',
  'Complete Address',
  'Additional Instructions',
  'Request ID',
  'Source'
];

var COL = {};
HEADERS.forEach(function (header, index) {
  COL[header] = index;
});

// Keep these three maps in sync with booking-data.js on the website.
var SYSTEM_SIZES = {
  '3': { name: 'Up to 3 kW', custom: false },
  '5': { name: '5 kW', custom: false },
  '8': { name: '8 kW', custom: false },
  '10': { name: '10 kW', custom: false },
  '10plus': { name: 'Above 10 kW', custom: true }
};

var PLANS = {
  wash: { name: 'One-Time Wash', price: 1300, visits: 1, custom: false },
  care2: { name: 'Care Plan · 2', price: 2080, visits: 2, custom: false },
  care4: { name: 'Care Plan · 4', price: null, visits: 4, custom: true }
};

var TIME_SLOTS = {
  '09:00': { label: '9:00 AM – 11:00 AM', startMinutes: 9 * 60 },
  '11:00': { label: '11:00 AM – 1:00 PM', startMinutes: 11 * 60 },
  '14:00': { label: '2:00 PM – 4:00 PM', startMinutes: 14 * 60 },
  '16:00': { label: '4:00 PM – 6:00 PM', startMinutes: 16 * 60 }
};

/* ------------------------------------------------------------
   HTTP endpoints
   ------------------------------------------------------------ */

function doGet() {
  return json_({
    ok: true,
    service: 'Flyby Power booking API',
    message: 'This endpoint accepts booking submissions via POST.'
  });
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  var locked = false;

  try {
    locked = lock.tryLock(LOCK_TIMEOUT_MS);
    if (!locked) {
      return json_({
        ok: false,
        error: 'The booking service is busy right now. Please try again in a moment.'
      });
    }

    var input = readInput_(e);
    var requestId = cleanLine_(input.requestId);
    if (!/^[A-Za-z0-9_-]{8,80}$/.test(requestId)) {
      return json_({
        ok: false,
        error: 'Please check your details and try again.',
        fields: { requestId: 'Missing or invalid booking request key.' }
      });
    }

    var sheet = getSheet_();
    var now = new Date();
    var lastRow = sheet.getLastRow();
    var rows = lastRow >= 2
      ? sheet.getRange(2, 1, lastRow - 1, HEADERS.length).getValues()
      : [];

    var requestCol = COL['Request ID'];
    var bookingIdCol = COL['Booking ID'];
    var existingIds = {};
    var existingBooking = null;

    for (var i = rows.length - 1; i >= 0; i -= 1) {
      var rowBookingId = String(rows[i][bookingIdCol] == null ? '' : rows[i][bookingIdCol]).trim();
      if (rowBookingId) existingIds[rowBookingId] = true;

      var rowRequestId = String(rows[i][requestCol] == null ? '' : rows[i][requestCol]).trim();
      if (!existingBooking && rowRequestId === requestId) {
        existingBooking = bookingFromRow_(rows[i]);
      }
    }

    // A repeated click or retry with the same requestId returns the already
    // saved booking instead of adding a duplicate row.
    if (existingBooking) {
      return json_({ ok: true, duplicate: true, booking: existingBooking });
    }

    var checked = validateInput_(input, now);
    if (Object.keys(checked.errors).length > 0) {
      return json_({
        ok: false,
        error: 'Please check the highlighted details and try again.',
        fields: checked.errors
      });
    }

    var data = checked.data;
    var quote = quoteFor_(data);
    var bookingId = makeBookingId_(existingIds, now);

    appendBooking_(sheet, data, quote, bookingId, now);
    SpreadsheetApp.flush();

    return json_({
      ok: true,
      duplicate: false,
      booking: {
        bookingId: bookingId,
        reference: bookingId,
        status: DEFAULT_STATUS,
        customerName: data.fullName,
        systemSize: data.system.name,
        systemId: data.systemId,
        plan: data.plan.name,
        planId: data.planId,
        visits: quote.visits,
        date: data.date,
        time: data.slotId,
        timeLabel: data.slot.label,
        amount: quote.amount,
        customQuote: quote.custom,
        currency: 'INR'
      }
    });
  } catch (error) {
    console.error('Booking failed: ' + (error && error.message ? error.message : error));
    return json_({
      ok: false,
      error: "We couldn't save your booking right now. Please try again in a moment."
    });
  } finally {
    if (locked) {
      try {
        lock.releaseLock();
      } catch (releaseError) {
        // Ignore release errors; the lock expires automatically.
      }
    }
  }
}

/* ------------------------------------------------------------
   Input parsing and validation
   ------------------------------------------------------------ */

function readInput_(e) {
  var out = {};
  var params = e && e.parameter ? e.parameter : {};

  Object.keys(params).forEach(function (key) {
    out[key] = params[key];
  });

  var raw = e && e.postData && typeof e.postData.contents === 'string'
    ? e.postData.contents
    : '';
  var trimmed = raw.replace(/^\uFEFF/, '').trim();
  if (!trimmed) return out;

  if (trimmed.charAt(0) === '{') {
    try {
      var parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        Object.keys(parsed).forEach(function (key) {
          if (parsed[key] != null && typeof parsed[key] !== 'object') out[key] = parsed[key];
        });
        if (parsed.customer && typeof parsed.customer === 'object') {
          Object.keys(parsed.customer).forEach(function (key) {
            if (parsed.customer[key] != null && typeof parsed.customer[key] !== 'object') {
              out[key] = parsed.customer[key];
            }
          });
        }
      }
    } catch (parseError) {
      // Ignore malformed JSON; validation below reports the missing fields.
    }
    return out;
  }

  // URL-encoded form body (fetch with URLSearchParams or a plain HTML form
  // post). Merge it on top of any query-string parameters.
  trimmed.split('&').forEach(function (pair) {
    if (!pair) return;
    var eq = pair.indexOf('=');
    var key = eq === -1 ? pair : pair.slice(0, eq);
    var value = eq === -1 ? '' : pair.slice(eq + 1);
    try {
      key = decodeURIComponent(key.replace(/\+/g, ' '));
      value = decodeURIComponent(value.replace(/\+/g, ' '));
    } catch (decodeError) {
      // Keep the raw pair if it is not valid percent-encoding.
    }
    if (key) out[key] = value;
  });

  return out;
}

function validateInput_(input, now) {
  var errors = {};

  var fullName = cleanLine_(input.fullName);
  if (fullName.length < 2 || fullName.length > 80) {
    errors.fullName = 'Enter your full name (2–80 characters).';
  }

  var phone = normalizeIndianPhone_(input.phone);
  if (!phone) {
    errors.phone = 'Enter a valid 10-digit Indian mobile number.';
  }

  var email = cleanLine_(input.email).toLowerCase();
  if (email && (email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email))) {
    errors.email = 'Enter a valid email address or leave it blank.';
  }

  var district = cleanLine_(input.district);
  if (district.length < 2 || district.length > 80) {
    errors.district = 'Enter your district or location.';
  }

  var address = cleanMultiline_(input.address);
  if (address.length < 10 || address.length > 300) {
    errors.address = 'Enter your complete address (10–300 characters).';
  }

  var instructions = cleanMultiline_(input.instructions);
  if (instructions.length > 600) {
    errors.instructions = 'Additional instructions must be 600 characters or fewer.';
  }

  var systemId = cleanLine_(input.systemId);
  var system = SYSTEM_SIZES[systemId] || null;
  if (!system) errors.systemId = 'Choose a valid system size.';

  var planId = cleanLine_(input.planId);
  var plan = PLANS[planId] || null;
  if (!plan) errors.planId = 'Choose a valid cleaning plan.';

  var date = cleanLine_(input.preferredDate);
  var slotId = cleanLine_(input.preferredTimeId);
  var slot = TIME_SLOTS[slotId] || null;
  var today = Utilities.formatDate(now, TIME_ZONE, 'yyyy-MM-dd');

  if (!isRealISODate_(date)) {
    errors.date = 'Choose a valid preferred date.';
  } else if (date < today) {
    errors.date = 'The preferred date cannot be in the past.';
  } else if (date > addDaysISO_(today, MAX_ADVANCE_DAYS)) {
    errors.date = 'Choose a date within the next 12 months.';
  }

  if (!slot) {
    errors.time = 'Choose an available time slot.';
  } else if (!errors.date && date === today) {
    var parts = Utilities.formatDate(now, TIME_ZONE, 'HH:mm').split(':');
    var nowMinutes = Number(parts[0]) * 60 + Number(parts[1]);
    if (slot.startMinutes <= nowMinutes) {
      errors.time = 'That time slot has already passed. Choose another slot.';
    }
  }

  return {
    errors: errors,
    data: {
      requestId: cleanLine_(input.requestId),
      fullName: fullName,
      phone: phone ? '+91' + phone : '',
      email: email,
      district: district,
      address: address,
      instructions: instructions,
      systemId: systemId,
      system: system,
      planId: planId,
      plan: plan,
      date: date,
      slotId: slotId,
      slot: slot,
      source: cleanLine_(input.source).slice(0, 60) || 'booking-page'
    }
  };
}

function quoteFor_(data) {
  var custom = Boolean(data.system.custom || data.plan.custom || data.plan.price == null);
  return {
    amount: custom ? null : data.plan.price,
    custom: custom,
    visits: data.plan.visits,
    currency: 'INR'
  };
}

function normalizeIndianPhone_(value) {
  var digits = String(value == null ? '' : value).replace(/\D/g, '');
  var local = digits;
  if (digits.length === 12 && digits.indexOf('91') === 0) local = digits.slice(2);
  else if (digits.length === 11 && digits.charAt(0) === '0') local = digits.slice(1);
  return /^[6-9]\d{9}$/.test(local) ? local : null;
}

function cleanLine_(value) {
  return String(value == null ? '' : value)
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanMultiline_(value) {
  return String(value == null ? '' : value)
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function isRealISODate_(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  var parts = value.split('-').map(Number);
  var date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return (
    date.getUTCFullYear() === parts[0] &&
    date.getUTCMonth() + 1 === parts[1] &&
    date.getUTCDate() === parts[2]
  );
}

function addDaysISO_(iso, days) {
  var parts = iso.split('-').map(Number);
  var date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + days));
  return Utilities.formatDate(date, 'UTC', 'yyyy-MM-dd');
}

/* ------------------------------------------------------------
   Booking ID and sheet helpers
   ------------------------------------------------------------ */

function makeBookingId_(existingIds, now) {
  var day = Utilities.formatDate(now, TIME_ZONE, 'yyMMdd');
  var alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

  for (var attempt = 0; attempt < 30; attempt += 1) {
    var hex = Utilities.getUuid().replace(/-/g, '');
    var suffix = '';
    for (var i = 0; i < 4; i += 1) {
      suffix += alphabet.charAt(parseInt(hex.slice(i * 2, i * 2 + 2), 16) % alphabet.length);
    }
    var id = 'FP-' + day + '-' + suffix;
    if (!existingIds[id]) return id;
  }

  throw new Error('Could not generate a unique booking ID.');
}

function getSheet_() {
  var spreadsheet = SPREADSHEET_ID
    ? SpreadsheetApp.openById(SPREADSHEET_ID)
    : SpreadsheetApp.getActiveSpreadsheet();

  if (!spreadsheet) {
    throw new Error('No spreadsheet found. Bind this script to a Google Sheet or set SPREADSHEET_ID.');
  }

  var sheet = spreadsheet.getSheetByName(SHEET_NAME);
  if (!sheet) sheet = spreadsheet.insertSheet(SHEET_NAME);

  if (sheet.getLastRow() === 0) {
    var headerRange = sheet.getRange(1, 1, 1, HEADERS.length);
    headerRange.setValues([HEADERS]);
    headerRange.setFontWeight('bold');
    headerRange.setBackground('#10243A');
    headerRange.setFontColor('#FFFFFF');
    sheet.setFrozenRows(1);
    return sheet;
  }

  var actual = sheet.getRange(1, 1, 1, HEADERS.length).getValues()[0].map(function (value) {
    return String(value).trim();
  });
  if (actual.join('|') !== HEADERS.join('|')) {
    throw new Error(
      'Sheet "' + SHEET_NAME + '" has unexpected headers. Use a new empty tab named "' +
      SHEET_NAME + '" or restore the headers created by this script.'
    );
  }

  return sheet;
}

function appendBooking_(sheet, data, quote, bookingId, now) {
  var rowIndex = sheet.getLastRow() + 1;
  var row = new Array(HEADERS.length).fill('');

  row[COL['Timestamp (IST)']] = Utilities.formatDate(now, TIME_ZONE, 'yyyy-MM-dd HH:mm:ss');
  row[COL['Booking ID']] = bookingId;
  row[COL['Status']] = DEFAULT_STATUS;
  row[COL['Full Name']] = data.fullName;
  row[COL['Phone']] = data.phone;
  row[COL['Email']] = data.email;
  row[COL['System Size (kW)']] = data.system.name;
  row[COL['Cleaning Plan']] = data.plan.name;
  row[COL['Number of Visits']] = quote.visits;
  row[COL['Preferred Date']] = data.date;
  row[COL['Preferred Time']] = data.slot.label;
  row[COL['Total Price (INR)']] = quote.amount == null ? 'On Request' : quote.amount;
  row[COL['District / Location']] = data.district;
  row[COL['Complete Address']] = data.address;
  row[COL['Additional Instructions']] = data.instructions;
  row[COL['Request ID']] = data.requestId;
  row[COL['Source']] = data.source;

  var priceIndex = COL['Total Price (INR)'];
  var phoneIndex = COL['Phone'];
  var range = sheet.getRange(rowIndex, 1, 1, HEADERS.length);
  // Plain-text format keeps the leading "+" on phone numbers, ISO dates and
  // slot labels exactly as sent, and neutralises formula-looking input.
  range.setNumberFormat('@');

  var values = row.map(function (value, index) {
    if (typeof value === 'number') return value;
    if (index === phoneIndex) return String(value == null ? '' : value);
    return safeCell_(value);
  });
  range.setValues([values]);

  if (typeof row[priceIndex] === 'number') {
    sheet.getRange(rowIndex, priceIndex + 1).setNumberFormat('₹#,##0');
  }
}

function bookingFromRow_(row) {
  var totalRaw = row[COL['Total Price (INR)']];
  var totalText = String(totalRaw == null ? '' : totalRaw).trim();
  var custom = totalText === '' || /^on request$/i.test(totalText);
  var amount = custom ? null : Number(totalRaw);
  if (!custom && !isFinite(amount)) {
    custom = true;
    amount = null;
  }

  var timeLabel = String(row[COL['Preferred Time']] || '').trim();
  var timeId = '';
  Object.keys(TIME_SLOTS).forEach(function (id) {
    if (!timeId && TIME_SLOTS[id].label === timeLabel) timeId = id;
  });

  var dateRaw = row[COL['Preferred Date']];
  var dateText = Object.prototype.toString.call(dateRaw) === '[object Date]' && !isNaN(dateRaw.getTime())
    ? Utilities.formatDate(dateRaw, TIME_ZONE, 'yyyy-MM-dd')
    : String(dateRaw || '').trim();

  var visits = Number(row[COL['Number of Visits']]);
  var bookingId = String(row[COL['Booking ID']] || '').trim();
  var status = String(row[COL['Status']] || '').trim() || DEFAULT_STATUS;

  return {
    bookingId: bookingId,
    reference: bookingId,
    status: status,
    customerName: String(row[COL['Full Name']] || '').trim(),
    systemSize: String(row[COL['System Size (kW)']] || '').trim(),
    systemId: '',
    plan: String(row[COL['Cleaning Plan']] || '').trim(),
    planId: '',
    visits: isFinite(visits) ? visits : 0,
    date: dateText,
    time: timeId,
    timeLabel: timeLabel,
    amount: amount,
    customQuote: custom,
    currency: 'INR'
  };
}

// Prefix user-entered text that a spreadsheet could treat as a formula.
// The row is also formatted as plain text before writing; this is a second
// layer of protection for names, addresses and notes.
function safeCell_(value) {
  var text = String(value == null ? '' : value);
  return /^[=+\-@\t\r]/.test(text) ? "'" + text : text;
}

function json_(body) {
  return ContentService
    .createTextOutput(JSON.stringify(body))
    .setMimeType(ContentService.MimeType.JSON);
}
