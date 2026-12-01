// Small helpers for safe input handling, shared by all controllers.

// Make user text safe to use inside $regex / new RegExp.
// Without this, input like "(a+)+$" can freeze the server (ReDoS).
const escapeRegex = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Return the names of fields that are missing or empty in body.
const missingFields = (body, fields) =>
  fields.filter((field) => {
    const value = body?.[field];
    return value === undefined || value === null || String(value).trim() === '';
  });

// Send a 400 with the missing field names, or return false if all are present.
const rejectMissing = (res, body, fields) => {
  const missing = missingFields(body, fields);
  if (missing.length === 0) return false;
  res.status(400).json({ message: `Missing required fields: ${missing.join(', ')}` });
  return true;
};

// Send the right status for an error caught in a controller.
// Bad input (Mongoose validation, bad ObjectId) gets 400; anything else gets 500.
const sendError = (res, error) => {
  if (error.name === 'ValidationError' || error.name === 'CastError') {
    // Show only the first field's message ("Website must start with...")
    // instead of "User validation failed: website: Website must start with..."
    const first = Object.values(error.errors || {})[0];
    return res.status(400).json({ message: first?.message || error.message });
  }
  console.error(error);
  res.status(500).json({ message: 'Server error' });
};

// Same rule as the Register page: 8+ characters, 1 uppercase letter, 1 number.
const isStrongPassword = (password) =>
  typeof password === 'string' &&
  password.length >= 8 &&
  /[A-Z]/.test(password) &&
  /\d/.test(password);

// Expo dates are "YYYY-MM-DD" strings. Returns an error message, or null if OK.
const checkDateRange = (startDate, endDate) => {
  const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));
  if (!isDate(startDate) || !isDate(endDate)) return 'Dates must look like YYYY-MM-DD';
  if (endDate < startDate) return 'End date cannot be before start date';
  return null;
};

// "14:30" or "2:30 PM" → minutes after midnight, or null if not a time
const parseTime = (text) => {
  const match = /^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i.exec(String(text).trim());
  if (!match) return null;
  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  const ampm = match[3]?.toUpperCase();
  if (minutes > 59 || (ampm ? hours < 1 || hours > 12 : hours > 23)) return null;
  if (ampm === 'PM' && hours < 12) hours += 12;
  if (ampm === 'AM' && hours === 12) hours = 0;
  return hours * 60 + minutes;
};

// Session must be on a day of its expo and end after it starts. Returns an error message or null.
const checkSessionTimes = ({ date, startTime, endTime }, expo) => {
  if (date < expo.startDate || date > expo.endDate) {
    return `Session date must be between ${expo.startDate} and ${expo.endDate}`;
  }
  const start = parseTime(startTime);
  const end = parseTime(endTime);
  if (start === null || end === null) return 'Times must look like 14:30';
  if (end <= start) return 'End time must be after start time';
  return null;
};

module.exports = {
  escapeRegex, rejectMissing, sendError, isStrongPassword, checkDateRange, checkSessionTimes,
};
