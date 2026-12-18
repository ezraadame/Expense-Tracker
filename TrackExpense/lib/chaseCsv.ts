// Pure helpers for importing a Chase credit card CSV. No React / React Native imports so this runs under node:test.

export type ChaseRow = {
  /** ISO string of local noon on the Transaction Date (noon avoids day shifts across time zones / DST). */
  date: string;
  /** Transaction Date as YYYY-MM-DD (local calendar date, no time zone involved). */
  ymd: string;
  /** Post Date as YYYY-MM-DD, or "" if missing/invalid. */
  postDate: string;
  description: string;
  category: string;
  type: string;
  /** Positive = money spent. Negative = money back (return / credit). */
  amount: number;
  /** Stable dedupe key: transactionDate|description|amountCents|occurrenceIndex. */
  key: string;
};

export type SkipCount = { reason: string; count: number };

export type ChaseParseResult = {
  rows: ChaseRow[];
  skipped: SkipCount[];
  error?: string;
};

// ---------------------------------------------------------------------------
// CSV tokenizer (RFC 4180 style, tolerant)
// ---------------------------------------------------------------------------

/**
 * Splits CSV text into records of fields. Handles quoted fields containing commas, newlines and
 * escaped quotes (""), plus \r\n, \n and lone \r line endings and a leading BOM. A quote only opens a
 * quoted field at the very start of a field; elsewhere it is literal text.
 * Fully blank lines are dropped. `unterminated` is true if a quoted field never closed.
 */
export function tokenizeCsv(input: string): { rows: string[][]; unterminated: boolean } {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let fieldStart = true; // at the start of a field (nothing consumed yet)
  let afterClose = false; // just closed a quoted field
  let rowHasContent = false;
  const n = text.length;

  const endField = () => {
    row.push(field);
    field = "";
    fieldStart = true;
    afterClose = false;
  };
  const endRow = () => {
    endField();
    // Drop fully blank lines (a single empty field).
    if (!(row.length === 1 && row[0].trim() === "" && !rowHasContent)) rows.push(row);
    row = [];
    rowHasContent = false;
  };

  for (let i = 0; i < n; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
          afterClose = true;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"' && fieldStart) {
      inQuotes = true;
      fieldStart = false;
      rowHasContent = true;
    } else if (ch === ",") {
      rowHasContent = true;
      endField();
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      endRow();
    } else {
      if (afterClose && (ch === " " || ch === "\t")) {
        // whitespace after a closing quote is ignored
      } else {
        field += ch;
        if (ch !== " " && ch !== "\t") rowHasContent = true;
      }
      fieldStart = false;
    }
  }

  const unterminated = inQuotes;
  if (unterminated) {
    // Never keep the half-read final record: it would swallow the rest of the file into one field.
    return { rows, unterminated };
  }
  if (field !== "" || row.length > 0 || rowHasContent) endRow();
  return { rows, unterminated };
}

export function parseCsv(text: string): string[][] {
  return tokenizeCsv(text).rows;
}

// ---------------------------------------------------------------------------
// Dates / amounts
// ---------------------------------------------------------------------------

const pad2 = (n: number) => (n < 10 ? `0${n}` : String(n));

/** Parses YYYY-MM-DD into a local-midnight Date; null if not a real calendar date. */
export function parseYmd(s: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const y = +m[1], mo = +m[2], d = +m[3];
  const dt = new Date(y, mo - 1, d, 0, 0, 0, 0);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  return dt;
}

/** Local calendar date of a Date as YYYY-MM-DD. */
export function toYmd(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** MM/DD/YYYY (or M/D/YYYY) -> { ymd, iso (local noon) }, or null when invalid (e.g. 02/30/2024). */
export function parseUsDate(s: string): { ymd: string; iso: string } | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s.trim());
  if (!m) return null;
  const mo = +m[1], d = +m[2], y = +m[3];
  if (y < 1970 || y > 2200) return null;
  const dt = new Date(y, mo - 1, d, 12, 0, 0, 0);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  return { ymd: `${y}-${pad2(mo)}-${pad2(d)}`, iso: dt.toISOString() };
}

/** Parses a signed money string like "-12.34", "$1,234.50", "(5.00)". Returns null if not a number. */
export function parseMoney(s: string): number | null {
  let t = s.trim().replace(/\u2212/g, "-");
  if (t === "" || t.length > 20) return null;
  let neg = false;
  if (/^\(.*\)$/.test(t)) {
    neg = true;
    t = t.slice(1, -1);
  }
  t = t.replace(/[$\s]/g, "");
  if (/^-/.test(t)) {
    neg = !neg;
    t = t.slice(1);
  } else if (/^\+/.test(t)) {
    t = t.slice(1);
  }
  if (!/^(\d{1,3}(,\d{3})+|\d+)?(\.\d+)?$/.test(t) || t === "" || t === ".") return null;
  const v = Number(t.replace(/,/g, ""));
  if (!Number.isFinite(v)) return null;
  const rounded = Math.round(v * 100) / 100;
  return neg ? -rounded : rounded;
}

// ---------------------------------------------------------------------------
// Merchant cleanup
// ---------------------------------------------------------------------------

const KEEP_UPPER = new Set([
  "LLC", "INC", "LTD", "USA", "US", "UK", "ATM", "CVS", "BP", "KFC", "HBO", "USPS", "UPS", "TV",
  "DMV", "IRS", "NYC", "LA", "DC", "AMC", "IHOP", "GNC", "TJ", "HEB", "AT&T", "H&M", "BJ", "BJS", "II", "III",
]);

function titleToken(tok: string): string {
  if (!/[A-Z]/.test(tok)) return tok;
  if (/[0-9&]/.test(tok)) return tok;
  if (KEEP_UPPER.has(tok)) return tok;
  // Capitalize after start and after - / * ( separators; leave apostrophes alone (MCDONALD'S -> Mcdonald's).
  return tok.toLowerCase().replace(/(^|[-/*(])([a-z])/g, (_m, p: string, c: string) => p + c.toUpperCase());
}

/**
 * Conservative tidy of a Chase description: collapse whitespace, drop a trailing "#1234" store number,
 * Title Case if (and only if) the text is entirely upper case, cap at 80 chars.
 */
export function cleanMerchant(description: string): string {
  const original = (description ?? "")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f\u200b\ufeff]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  let s = original;
  // Only a store-number-looking suffix at the very end: "#1234", "# 1234", "#04567".
  const stripped = s.replace(/\s*#\s*\d{2,}\s*$/, "").trim();
  if (stripped.length > 0) s = stripped;
  if (/[A-Z]/.test(s) && !/[a-z]/.test(s)) {
    s = s.split(" ").map(titleToken).join(" ");
  }
  if (s.length > 80) s = s.slice(0, 80).trimEnd();
  return s === "" ? "Chase transaction" : s;
}

// ---------------------------------------------------------------------------
// Chase CSV parsing
// ---------------------------------------------------------------------------

const normHeader = (h: string) => h.replace(/^\ufeff/, "").trim().toLowerCase().replace(/\s+/g, " ");

const PAYMENT_LIKE = /\b(payment|autopay|auto pay|thank you|pymt)\b/i;

/**
 * Rules (type compared case-insensitively):
 *  - Sale: imported as an expense. Must be negative in the file (money out); a positive Sale is skipped as unexpected.
 *  - Fee: imported as an expense (negative in file); a positive Fee (fee reversal) becomes a negative amount.
 *  - Return: imported as a NEGATIVE amount (positive in file). A negative Return is skipped as unexpected.
 *  - Payment: skipped (paying the card is not spending).
 *  - Adjustment: skipped if the description looks like a payment (payment, autopay, thank you...);
 *    otherwise imported (credit -> negative amount, charge -> positive).
 *  - Any other / empty type (e.g. Cash Advance): skipped as "Unrecognized type", never guessed.
 *  - Zero amounts, invalid dates, invalid amounts and too-short rows are skipped and counted.
 */
export function parseChaseCsv(text: string): ChaseParseResult {
  const empty = (error: string): ChaseParseResult => ({ rows: [], skipped: [], error });
  if (typeof text !== "string" || text.trim() === "") {
    return empty("Nothing to import yet. Paste the contents of your Chase CSV file.");
  }

  const { rows: records, unterminated } = tokenizeCsv(text);
  if (records.length === 0) {
    return empty("Nothing to import yet. Paste the contents of your Chase CSV file.");
  }

  const header = records[0].map(normHeader);
  const idx = (name: string) => header.indexOf(name);
  const iDate = idx("transaction date");
  const iPost = idx("post date");
  const iDesc = idx("description");
  const iCat = idx("category");
  const iType = idx("type");
  const iAmt = idx("amount");

  if (iDate < 0) {
    const looksChecking =
      header.includes("details") || header.includes("posting date") || header.includes("balance") ||
      header.some((h) => h.startsWith("check or slip"));
    if (looksChecking) {
      return empty(
        "This looks like a Chase checking or savings export (it has Details / Posting Date / Balance columns). " +
          "Only credit card CSVs are supported. Download the activity for your credit card account instead."
      );
    }
    if (header.includes("date") && header.includes("amount")) {
      return empty(
        "This CSV does not look like a Chase credit card export (no “Transaction Date” column). " +
          "Nothing was imported because the columns can’t be matched safely."
      );
    }
    return empty(
      "Couldn’t find the header row. Make sure you copied the whole file, including the first line: " +
        "Transaction Date, Post Date, Description, Category, Type, Amount, Memo."
    );
  }
  const missing: string[] = [];
  if (iDesc < 0) missing.push("Description");
  if (iAmt < 0) missing.push("Amount");
  if (iType < 0) missing.push("Type");
  if (missing.length > 0) {
    return empty(`The CSV is missing a required column: ${missing.join(", ")}. Nothing was imported.`);
  }

  const maxIdx = Math.max(iDate, iDesc, iAmt, iType);
  const skippedMap = new Map<string, number>();
  const skip = (reason: string) => skippedMap.set(reason, (skippedMap.get(reason) ?? 0) + 1);
  const out: ChaseRow[] = [];
  const seen = new Map<string, number>();

  for (let r = 1; r < records.length; r++) {
    const f = records[r];
    if (f.length <= maxIdx) {
      skip("Malformed rows");
      continue;
    }
    const type = f[iType].trim();
    const typeKey = type.toLowerCase();
    const description = f[iDesc].replace(/\s+/g, " ").trim();

    const date = parseUsDate(f[iDate]);
    if (!date) {
      skip("Invalid date");
      continue;
    }
    const raw = parseMoney(f[iAmt]);
    if (raw === null) {
      skip("Invalid amount");
      continue;
    }

    let amount: number;
    if (typeKey === "payment") {
      skip("Payments");
      continue;
    } else if (typeKey === "adjustment") {
      if (PAYMENT_LIKE.test(description)) {
        skip("Payments");
        continue;
      }
      amount = -raw;
    } else if (typeKey === "sale") {
      if (raw > 0) {
        skip("Unexpected amount sign");
        continue;
      }
      amount = -raw;
    } else if (typeKey === "return") {
      if (raw < 0) {
        skip("Unexpected amount sign");
        continue;
      }
      amount = -raw;
    } else if (typeKey === "fee") {
      amount = -raw;
    } else {
      skip("Unrecognized type");
      continue;
    }
    if (amount === 0) {
      skip("Zero amount");
      continue;
    }
    amount = Math.round(amount * 100) / 100;

    const post = iPost >= 0 ? parseUsDate(f[iPost] ?? "") : null;
    const cents = Math.round(amount * 100);
    const base = `${date.ymd}|${description.toLowerCase()}|${cents}`;
    const occ = seen.get(base) ?? 0;
    seen.set(base, occ + 1);

    out.push({
      date: date.iso,
      ymd: date.ymd,
      postDate: post ? post.ymd : "",
      description,
      category: iCat >= 0 ? (f[iCat] ?? "").trim() : "",
      type,
      amount,
      key: `${base}|${occ}`,
    });
  }

  if (unterminated) skip("Unclosed quote (rest of file ignored)");

  const skipped: SkipCount[] = [...skippedMap.entries()].map(([reason, count]) => ({ reason, count }));
  if (out.length === 0 && skipped.length === 0) {
    return { rows: [], skipped, error: "The file has a header but no transactions." };
  }
  return { rows: out, skipped };
}
