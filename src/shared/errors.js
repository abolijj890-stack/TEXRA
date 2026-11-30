const ERROR_MAP = [
  { test: error => error?.status === 401 || error?.code === "PGRST301", code: "AUTH_REQUIRED" },
  { test: error => error?.status === 403 || error?.code === "42501", code: "FORBIDDEN" },
  { test: error => error?.code === "PGRST116", code: "NOT_FOUND" },
  { test: error => error?.code === "23505", code: "CONFLICT" },
  { test: error => error?.status === 429, code: "RATE_LIMITED" },
  { test: error => !error?.status && !error?.code, code: "NETWORK_ERROR" }
];

export function normalizeError(error) {
  const match = ERROR_MAP.find(entry => entry.test(error));
  return {
    code: match?.code || "INTERNAL_ERROR",
    message: match ? match.code : "The request could not be completed",
    cause: error || null
  };
}
