import test from "node:test";
import assert from "node:assert/strict";
import { extractCapture, parseAmount, parseSignedAmount, parseQuery, sanitizeMerchant } from "./capture.ts";

// ---- parseAmount ----
test("amount: dollar with thousands", () => assert.equal(parseAmount("$1,234.56"), 1234.56));
test("amount: plain decimal", () => assert.equal(parseAmount("1234.56"), 1234.56));
test("amount: USD prefix", () => assert.equal(parseAmount("USD 4.75"), 4.75));
test("amount: USD suffix", () => assert.equal(parseAmount("4.75 USD"), 4.75));
test("amount: euro comma decimal", () => assert.equal(parseAmount("€4,75"), 4.75));
test("amount: comma thousands only", () => assert.equal(parseAmount("1,234"), 1234));
test("amount: european 1.234,56", () => assert.equal(parseAmount("1.234,56"), 1234.56));
test("amount: nbsp and whitespace", () => assert.equal(parseAmount("\u00A0$ 4.75\u00A0 "), 4.75));
test("amount: integer", () => assert.equal(parseAmount("12"), 12));
test("amount: leading dot", () => assert.equal(parseAmount(".99"), 0.99));
test("amount: rounds to cents", () => assert.equal(parseAmount("4.756"), 4.76));
test("amount: empty/undefined/null -> null", () => {
  assert.equal(parseAmount(""), null);
  assert.equal(parseAmount(undefined), null);
  assert.equal(parseAmount(null), null);
  assert.equal(parseAmount("   "), null);
});
test("amount: garbage -> null", () => assert.equal(parseAmount("abc"), null));
test("amount: zero -> null", () => assert.equal(parseAmount("0.00"), null));
test("amount: negative -> null from parseAmount, signed from parseSignedAmount", () => {
  assert.equal(parseAmount("-4.75"), null);
  assert.equal(parseSignedAmount("-4.75"), -4.75);
  assert.equal(parseSignedAmount("-$4.75"), -4.75);
  assert.equal(parseSignedAmount("$-4.75"), -4.75);
  assert.equal(parseSignedAmount("(4.75)"), -4.75);
  assert.equal(parseSignedAmount("\u22124.75"), -4.75);
});
test("amount: numeric input", () => assert.equal(parseAmount(4.75), 4.75));
test("amount: huge string does not hang or parse", () => {
  assert.equal(parseAmount("9".repeat(100000)), null);
  assert.equal(parseAmount("1".repeat(50)), null);
});

// ---- sanitizeMerchant ----
test("merchant: trim, collapse whitespace, strip control chars", () =>
  assert.equal(sanitizeMerchant("  Joe's \n\t Pizza\u0000\u0007 "), "Joe's Pizza"));
test("merchant: capped at 80 chars", () => assert.equal(sanitizeMerchant("a".repeat(500)).length, 80));
test("merchant: cap does not split surrogate pairs", () => {
  const s = sanitizeMerchant("😀".repeat(200));
  assert.equal(Array.from(s).length, 80);
  assert.ok(!/[\uD800-\uDBFF]$/.test(s));
});

// ---- parseQuery ----
test("query: plus is space, percent decoded, hash dropped", () =>
  assert.deepEqual(parseQuery("trackexpense://capture?Merchant=Joe+Pizza&amount=4.75#frag"), {
    merchant: "Joe Pizza",
    amount: "4.75",
  }));
test("query: malformed percent escape does not throw", () =>
  assert.equal(parseQuery("trackexpense://capture?merchant=100%&amount=1")["merchant"], "100%"));

// ---- extractCapture ----
test("extract: simple params", () =>
  assert.deepEqual(extractCapture({ merchant: "Shell", amount: "$42.10" }), { merchant: "Shell", amount: 42.1 }));
test("extract: encoded apostrophe in URL", () =>
  assert.deepEqual(extractCapture({}, "trackexpense://capture?merchant=Joe%27s%20Pizza&amount=4.75"), {
    merchant: "Joe's Pizza",
    amount: 4.75,
  }));
test("extract: plus as space in URL", () =>
  assert.equal(extractCapture({}, "trackexpense://capture?merchant=Joe's+Pizza&amount=4.75").merchant, "Joe's Pizza"));
test("extract: ampersand encoded as %26 stays in merchant", () => {
  const r = extractCapture({}, "trackexpense://capture?merchant=AT%26T&amount=60");
  assert.deepEqual(r, { merchant: "AT&T", amount: 60 });
});
test("extract: URL preferred so '+' becomes space even if router left it", () =>
  assert.equal(extractCapture({ merchant: "Joe+Pizza", amount: "4" }, "x://capture?merchant=Joe+Pizza&amount=4").merchant, "Joe Pizza"));
test("extract: literal plus via %2B preserved", () =>
  assert.equal(extractCapture({}, "x://capture?merchant=C%2B%2B+Shop&amount=4").merchant, "C++ Shop"));
test("extract: case-insensitive keys", () =>
  assert.deepEqual(extractCapture({ Merchant: "Target", AMOUNT: "10" }), { merchant: "Target", amount: 10 }));
test("extract: alias keys name/total", () =>
  assert.deepEqual(extractCapture({ name: "Costco", total: "99.99" }), { merchant: "Costco", amount: 99.99 }));
test("extract: alias keys store/price and payee", () => {
  assert.deepEqual(extractCapture({ store: "Cafe", price: "3" }), { merchant: "Cafe", amount: 3 });
  assert.deepEqual(extractCapture({ payee: "Bob", amount: "3" }), { merchant: "Bob", amount: 3 });
});
test("extract: array param uses first value", () =>
  assert.deepEqual(extractCapture({ merchant: ["A", "B"], amount: ["1", "2"] }), { merchant: "A", amount: 1 }));
test("extract: no params at all", () => {
  assert.equal(extractCapture({}).reason, "no_params");
  assert.equal(extractCapture(undefined, null).reason, "no_params");
  assert.equal(extractCapture({}, "trackexpense://capture").reason, "no_params");
});
test("extract: empty merchant", () => {
  const r = extractCapture({ merchant: "   ", amount: "4" });
  assert.equal(r.reason, "empty_merchant");
  assert.equal(r.merchant, null);
});
test("extract: missing amount -> bad_amount", () =>
  assert.equal(extractCapture({ merchant: "Shell" }).reason, "bad_amount"));
test("extract: unparsable amount -> bad_amount", () =>
  assert.equal(extractCapture({ merchant: "Shell", amount: "free" }).reason, "bad_amount"));
test("extract: negative amount -> non_positive_amount", () => {
  const r = extractCapture({ merchant: "Refund Co", amount: "-4.75" });
  assert.equal(r.reason, "non_positive_amount");
  assert.equal(r.amount, null);
});
test("extract: JSON in single 'data' param", () =>
  assert.deepEqual(extractCapture({ data: '{"merchant":"X","amount":"4.75"}' }), { merchant: "X", amount: 4.75 }));
test("extract: JSON with numeric amount and mixed-case keys", () =>
  assert.deepEqual(extractCapture({ text: '{"Merchant":"X","Amount":4.75}' }), { merchant: "X", amount: 4.75 }));
test("extract: 'Merchant: X, Amount: $4.75' text blob", () =>
  assert.deepEqual(extractCapture({ input: "Merchant: Joe's Cafe, Amount: $4.75" }), { merchant: "Joe's Cafe", amount: 4.75 }));
test("extract: text blob on newlines", () =>
  assert.deepEqual(extractCapture({ text: "Merchant: Shell\nAmount: 12.30" }), { merchant: "Shell", amount: 12.3 }));
test("extract: JSON blob only in raw URL", () => {
  const url = "trackexpense://capture?data=" + encodeURIComponent('{"merchant":"X","amount":"4.75"}');
  assert.deepEqual(extractCapture({}, url), { merchant: "X", amount: 4.75 });
});
test("extract: invalid JSON blob is not valid capture and does not throw", () => {
  const r = extractCapture({ data: "{not json" });
  assert.ok(r.reason);
});
test("extract: unicode merchant", () =>
  assert.deepEqual(extractCapture({}, "x://capture?merchant=Caf%C3%A9%20Z%C3%BCrich%20%E5%AF%BF%E5%8F%B8&amount=5"), {
    merchant: "Café Zürich 寿司",
    amount: 5,
  }));
test("extract: huge merchant is capped", () => {
  const r = extractCapture({ merchant: "m".repeat(100000), amount: "1" });
  assert.equal(r.merchant?.length, 80);
});
test("extract: huge junk amount does not hang", () =>
  assert.equal(extractCapture({ merchant: "A", amount: "9".repeat(100000) }).reason, "bad_amount"));
test("extract: dedupe normalization yields identical merchant/amount across encodings", () => {
  const a = extractCapture({}, "x://capture?merchant=Joe%27s%20Pizza&amount=$4.75");
  const b = extractCapture({}, "x://capture?merchant=%20Joe's+++Pizza%20&amount=4.750");
  const c = extractCapture({ merchant: "Joe's\u00A0Pizza", amount: "USD 4.75" });
  assert.deepEqual(a, b);
  assert.deepEqual(a, c);
});
test("extract: empty URL value falls back to router param", () =>
  assert.deepEqual(extractCapture({ merchant: "Shell", amount: "5" }, "x://capture?merchant=&amount=5"), { merchant: "Shell", amount: 5 }));
