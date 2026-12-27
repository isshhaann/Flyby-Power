/**
 * FLYBY POWER — Customer Enquiries API
 * Google Apps Script Web App backend for the Flyby Power Contact Us form.
 *
 * Connected Spreadsheet: "Flyby Power – Customer Enquiries"
 */

var SHEET_NAME = 'Enquiries';
var SPREADSHEET_ID = ''; // Leave blank when this script is bound to the spreadsheet.
var TIME_ZONE = 'Asia/Kolkata';
var DEFAULT_STATUS = 'New';
var LOCK_TIMEOUT_MS = 30000;

var HEADERS = [
  'Enquiry ID',
  'Submission Date & Time',
  'Full Name',
  'Phone Number',
  'Email Address',
  'Service Required',
  'Message',
  'Enquiry Status',
  'Request ID'
];

var COL = {};
HEADERS.forEach(function (header, index) {
  COL[header] = index;
});

function doGet() {
  return json_({
    ok: true,
    service: 'Flyby Power Customer Enquiries API',
    message: 'This endpoint accepts contact form submissions via POST.'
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
        error: 'The service is busy right now. Please try again in a moment.'
      });
    }

    var input = readInput_(e);
    var requestId = cleanLine_(input.requestId);
    if (!/^[A-Za-z0-9_-]{8,80}$/.test(requestId)) {
      return json_({
        ok: false,
        error: 'Missing or invalid request key. Please refresh and try again.'
      });
    }

    var name = cleanLine_(input.name);
    var phone = cleanLine_(input.phone);
    var email = cleanLine_(input.email);
    var service = cleanLine_(input.service);
    var message = cleanText_(input.message);

    if (!name || !phone || !email || !service || !message) {
      return json_({
        ok: false,
        error: 'Please fill in all required fields before submitting.'
      });
    }

    var phoneDigits = phone.replace(/\D/g, '');
    if (phoneDigits.length < 7 || phoneDigits.length > 15) {
      return json_({
        ok: false,
        error: 'Please enter a valid phone number.'
      });
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      return json_({
        ok: false,
        error: 'Please enter a valid email address.'
      });
    }

    var sheet = getSheet_();
    var now = new Date();
    var lastRow = sheet.getLastRow();
    var rows = lastRow >= 2
      ? sheet.getRange(2, 1, lastRow - 1, HEADERS.length).getValues()
      : [];

    var requestCol = COL['Request ID'];
    var enquiryIdCol = COL['Enquiry ID'];
    var existingIds = {};

    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      var rowId = String(row[enquiryIdCol] || '').trim();
      if (rowId) existingIds[rowId] = true;

      if (String(row[requestCol] || '').trim() === requestId) {
        return json_({
          ok: true,
          duplicate: true,
          inquiry: {
            inquiryId: rowId,
            status: String(row[COL['Enquiry Status']] || DEFAULT_STATUS)
          }
        });
      }
    }

    var enquiryId = generateEnquiryId_(now, existingIds);
    var timestamp = Utilities.formatDate(now, TIME_ZONE, 'yyyy-MM-dd HH:mm:ss');

    var newRow = [
      enquiryId,
      timestamp,
      name,
      phone,
      email,
      service,
      message,
      DEFAULT_STATUS,
      requestId
    ];

    sheet.appendRow(newRow);

    return json_({
      ok: true,
      inquiry: {
        inquiryId: enquiryId,
        status: DEFAULT_STATUS
      }
    });
  } catch (err) {
    return json_({
      ok: false,
      error: 'Unable to save your enquiry right now. Please try again shortly.'
    });
  } finally {
    if (locked) {
      lock.releaseLock();
    }
  }
}

function getSheet_() {
  var ss = SPREADSHEET_ID
    ? SpreadsheetApp.openById(SPREADSHEET_ID)
    : SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) {
    throw new Error('No active spreadsheet found.');
  }

  var sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
  }

  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }

  return sheet;
}

function readInput_(e) {
  if (!e) return {};
  if (e.parameter && Object.keys(e.parameter).length > 0) {
    return e.parameter;
  }
  if (e.postData && e.postData.contents) {
    try {
      return JSON.parse(e.postData.contents);
    } catch (err) {
      return {};
    }
  }
  return {};
}

function generateEnquiryId_(date, existingIds) {
  var datePart = Utilities.formatDate(date, TIME_ZONE, 'yyyyMMdd');
  var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (var attempt = 0; attempt < 10; attempt++) {
    var suffix = '';
    for (var i = 0; i < 4; i++) {
      suffix += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    var candidate = 'FBP-ENQ-' + datePart + '-' + suffix;
    if (!existingIds[candidate]) return candidate;
  }
  return 'FBP-ENQ-' + datePart + '-' + Date.now().toString().slice(-4);
}

function cleanLine_(val) {
  return String(val == null ? '' : val).replace(/[\r\n]+/g, ' ').trim();
}

function cleanText_(val) {
  return String(val == null ? '' : val).trim();
}

function json_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
