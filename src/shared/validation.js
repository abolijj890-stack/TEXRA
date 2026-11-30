const DEFAULT_MAX_TEXT_LENGTH = 4000;

export function requiredText(value, fieldName, maxLength = DEFAULT_MAX_TEXT_LENGTH) {
  const normalized = String(value ?? "").trim();
  if (!normalized) throw new TypeError(`${fieldName} is required`);
  if (normalized.length > maxLength) {
    throw new RangeError(`${fieldName} must be at most ${maxLength} characters`);
  }
  return normalized;
}

export function normalizeEmail(value) {
  const email = requiredText(value, "Email", 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new TypeError("Email format is invalid");
  }
  return email;
}

export function pageSize(value, fallback = 30, maximum = 100) {
  if (value === undefined || value === null || value === "") return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new RangeError("Page size must be a positive integer");
  }
  return Math.min(parsed, maximum);
}
