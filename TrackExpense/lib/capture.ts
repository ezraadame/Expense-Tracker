// Pure, dependency-free helpers for parsing the trackexpense://capture deep link.
// No React / React Native imports here so this file can be unit tested with plain Node.

export type CaptureResult = {
  merchant: string | null;
  amount: number | null;
  /** Machine code explaining why the capture is not usable. Absent when valid. */
  reason?: "no_params" | "empty_merchant" | "bad_amount" | "non_positive_amount";
};

const MERCHANT_KEYS = ["merchant", "name", "store", "payee"];
const AMOUNT_KEYS = ["amount", "total", "price"];
const MAX_MERCHANT = 80;
const MAX_AMOUNT_CHARS = 40;

/** Parse an amount keeping its sign. Returns null if no number can be read. */
export function parseSignedAmount(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "number") {
    return Number.isFinite(raw) ? roundCents(raw) : null;
  }
  if (typeof raw !== "string") return null;
  let s = raw.replace(/[\s   ]+/g, "");
  if (!s || s.length > 200) return null;

  // Negative: leading/trailing minus (incl. unicode minus), or accounting parentheses.
  let negative = false;
  if (/^\(.*\)$/.test(s)) negative = true;
  const firstDigit = s.search(/[0-9]/);
  if (firstDigit !== -1 && /[-−–]/.test(s.slice(0, firstDigit))) negative = true;
  if (/[0-9][-−–]$/.test(s)) negative = true;

  // Keep only digits and separators.
  s = s.replace(/[^0-9.,]/g, "");
  if (!s || !/[0-9]/.test(s) || s.length > MAX_AMOUNT_CHARS) return null;

  const lastDot = s.lastIndexOf(".");
  const lastComma = s.lastIndexOf(",");
  let normalized: string;
  if (lastDot !== -1 && lastComma !== -1) {
    // Both present: whichever comes last is the decimal separator.
    const dec = lastDot > lastComma ? "." : ",";
    const thou = dec === "." ? "," : ".";
    normalized = s.split(thou).join("");
    if (dec === ",") normalized = normalized.replace(",", ".");
    if ((normalized.match(/\./g) ?? []).length > 1) return null;
  } else if (lastComma !== -1) {
    const commas = (s.match(/,/g) ?? []).length;
    const after = s.length - lastComma - 1;
    if (commas === 1 && (after === 1 || after === 2)) {
      normalized = s.replace(",", "."); // European decimal comma
    } else {
      normalized = s.split(",").join(""); // thousands separators
    }
  } else if (lastDot !== -1) {
    const dots = (s.match(/\./g) ?? []).length;
    if (dots === 1) {
      normalized = s;
    } else {
      // 1.234.567 -> thousands; anything else is ambiguous
      if (!/^\d{1,3}(\.\d{3})+$/.test(s)) return null;
      normalized = s.split(".").join("");
    }
  } else {
    normalized = s;
  }

  if (normalized.startsWith(".")) normalized = "0" + normalized;
  if (normalized.endsWith(".")) normalized = normalized.slice(0, -1);
  const n = Number(normalized);
  if (!Number.isFinite(n)) return null;
  return roundCents(negative ? -n : n);
}

/** Parse an amount; returns null unless it is a positive number (refunds/negatives are rejected). */
export function parseAmount(raw: unknown): number | null {
  const n = parseSignedAmount(raw);
  return n !== null && n > 0 ? n : null;
}

function roundCents(n: number): number {
  const r = Math.round((Math.abs(n) + Number.EPSILON) * 100) / 100;
  return n < 0 ? -r : r;
}

/** Trim, collapse whitespace, strip control chars, cap length. */
export function sanitizeMerchant(raw: unknown): string {
  if (raw === null || raw === undefined) return "";
  const s = String(raw)
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001F\u007F-\u009F​-‍﻿]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const chars = Array.from(s);
  return chars.length > MAX_MERCHANT ? chars.slice(0, MAX_MERCHANT).join("").trim() : s;
}

function safeDecode(s: string): string {
  const spaced = s.replace(/\+/g, " ");
  try {
    return decodeURIComponent(spaced);
  } catch {
    return spaced;
  }
}

/** Manually parse the query string of a URL ('+' is a space, bad escapes tolerated). */
export function parseQuery(rawUrl: string | null | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!rawUrl || typeof rawUrl !== "string") return out;
  const qIdx = rawUrl.indexOf("?");
  if (qIdx === -1) return out;
  let query = rawUrl.slice(qIdx + 1);
  const hash = query.indexOf("#");
  if (hash !== -1) query = query.slice(0, hash);
  for (const part of query.split("&")) {
    if (!part) continue;
    const eq = part.indexOf("=");
    const k = safeDecode(eq === -1 ? part : part.slice(0, eq)).trim().toLowerCase();
    const v = eq === -1 ? "" : safeDecode(part.slice(eq + 1));
    if (k && !(k in out)) out[k] = v;
  }
  return out;
}

function normalizeParams(params: Record<string, unknown> | null | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!params || typeof params !== "object") return out;
  for (const [k, v] of Object.entries(params)) {
    const val = Array.isArray(v) ? v[0] : v;
    const key = k.trim().toLowerCase();
    if (!key || key in out) continue;
    out[key] = val === null || val === undefined ? "" : String(val);
  }
  return out;
}

function pick(map: Record<string, string>, keys: string[]): string | undefined {
  for (const k of keys) {
    if (k in map && map[k].trim() !== "") return map[k];
  }
  return undefined;
}

/** Try to read merchant/amount out of a single blob: JSON or "Merchant: X, Amount: $4.75". */
function parseBlob(text: string): { merchant?: string; amount?: string } | null {
  const t = text.trim();
  if (!t) return null;
  if (t.startsWith("{")) {
    try {
      const obj = JSON.parse(t);
      if (obj && typeof obj === "object" && !Array.isArray(obj)) {
        const m = normalizeParams(obj as Record<string, unknown>);
        const merchant = pick(m, MERCHANT_KEYS);
        const amount = pick(m, AMOUNT_KEYS);
        if (merchant !== undefined || amount !== undefined) return { merchant, amount };
      }
    } catch {
      /* fall through to text parsing */
    }
  }
  const mk = MERCHANT_KEYS.join("|");
  const ak = AMOUNT_KEYS.join("|");
  const aMatch = new RegExp(`(?:^|[\\s,;{])(?:${ak})\\s*[:=]\\s*([^,;\\n}]+)`, "i").exec(t);
  const mMatch = new RegExp(
    `(?:^|[\\s,;{])(?:${mk})\\s*[:=]\\s*(.+?)(?=\\s*[,;\\n]\\s*(?:${ak})\\s*[:=]|\\s*[,;\\n]\\s*(?:${mk})\\s*[:=]|\\s*}?\\s*$)`,
    "is"
  ).exec(t);
  if (!aMatch && !mMatch) return null;
  return { merchant: mMatch?.[1]?.trim(), amount: aMatch?.[1]?.trim() };
}

/**
 * Extract a capture from router params and/or the raw URL.
 * The raw URL query (decoded manually) is preferred for keys it contains, since it handles '+' spaces;
 * router params are the fallback. If neither has merchant/amount keys, any single param is tried as a
 * JSON / "Key: value" blob (e.g. data, text, input).
 */
export function extractCapture(
  paramsRecord: Record<string, unknown> | null | undefined,
  rawUrl?: string | null
): CaptureResult {
  const fromParams = normalizeParams(paramsRecord);
  const fromUrl = parseQuery(rawUrl);
  const merged: Record<string, string> = { ...fromParams, ...fromUrl };
  // Prefer URL values only when non-empty; otherwise keep param value.
  for (const k of Object.keys(fromUrl)) if (fromUrl[k] === "" && fromParams[k]) merged[k] = fromParams[k];

  if (Object.keys(merged).length === 0) {
    return { merchant: null, amount: null, reason: "no_params" };
  }

  let merchantRaw = pick(merged, MERCHANT_KEYS);
  let amountRaw = pick(merged, AMOUNT_KEYS);

  if (merchantRaw === undefined || amountRaw === undefined) {
    for (const [k, v] of Object.entries(merged)) {
      if (MERCHANT_KEYS.includes(k) || AMOUNT_KEYS.includes(k)) continue;
      const blob = parseBlob(v);
      if (!blob) continue;
      if (merchantRaw === undefined && blob.merchant !== undefined) merchantRaw = blob.merchant;
      if (amountRaw === undefined && blob.amount !== undefined) amountRaw = blob.amount;
    }
  }

  const merchant = sanitizeMerchant(merchantRaw);
  const signed = parseSignedAmount(amountRaw);
  const amount = signed !== null && signed > 0 ? signed : null;

  if (!merchant) return { merchant: null, amount, reason: "empty_merchant" };
  if (signed === null) return { merchant, amount: null, reason: "bad_amount" };
  if (amount === null) return { merchant, amount: null, reason: "non_positive_amount" };
  return { merchant, amount };
}
