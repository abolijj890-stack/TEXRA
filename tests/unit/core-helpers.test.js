import test from "node:test";
import assert from "node:assert/strict";
import { normalizeEmail, pageSize, requiredText } from "../src/shared/validation.js";
import { normalizeError } from "../src/shared/errors.js";

test("requiredText trims and rejects empty input", () => {
  assert.equal(requiredText("  hello  ", "Body"), "hello");
  assert.throws(() => requiredText("   ", "Body"), /Body is required/);
});

test("requiredText enforces maximum length", () => {
  assert.throws(() => requiredText("abcd", "Body", 3), RangeError);
});

test("normalizeEmail lowercases and validates email", () => {
  assert.equal(normalizeEmail("  USER@Example.com "), "user@example.com");
  assert.throws(() => normalizeEmail("not-an-email"), /Email format is invalid/);
});

test("pageSize uses fallback and caps excessive values", () => {
  assert.equal(pageSize(undefined), 30);
  assert.equal(pageSize("250"), 100);
  assert.throws(() => pageSize(0), RangeError);
  assert.throws(() => pageSize("abc"), RangeError);
});

test("normalizeError maps common Supabase/Postgres failures", () => {
  assert.equal(normalizeError({ status: 401 }).code, "AUTH_REQUIRED");
  assert.equal(normalizeError({ code: "42501" }).code, "FORBIDDEN");
  assert.equal(normalizeError({ code: "23505" }).code, "CONFLICT");
  assert.equal(normalizeError({ status: 503 }).code, "INTERNAL_ERROR");
});
