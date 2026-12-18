import test from "node:test";
import assert from "node:assert/strict";
import { cleanMerchant, parseChaseCsv, parseCsv, parseMoney, parseUsDate, parseYmd, toYmd } from "./chaseCsv.ts";

const H = "Transaction Date,Post Date,Description,Category,Type,Amount,Memo";
const csv = (...lines: string[]) => [H, ...lines].join("\n");

// ---- tokenizer ----
test("csv: simple rows", () => assert.deepEqual(parseCsv("a,b\nc,d"), [["a", "b"], ["c", "d"]]));
test("csv: quoted comma", () => assert.deepEqual(parseCsv('a,"b,c",d'), [["a", "b,c", "d"]]));
test("csv: escaped quotes", () => assert.deepEqual(parseCsv('"say ""hi""",x'), [['say "hi"', "x"]]));
test("csv: embedded newline in quotes", () => assert.deepEqual(parseCsv('"a\nb",c\nd,e'), [["a\nb", "c"], ["d", "e"]]));
test("csv: CRLF and lone CR", () => {
  assert.deepEqual(parseCsv("a,b\r\nc,d\r\n"), [["a", "b"], ["c", "d"]]);
  assert.deepEqual(parseCsv("a,b\rc,d"), [["a", "b"], ["c", "d"]]);
});
test("csv: BOM stripped", () => assert.deepEqual(parseCsv("\ufeffa,b"), [["a", "b"]]));
test("csv: blank lines dropped", () => assert.deepEqual(parseCsv("a\n\n  \nb\n\n"), [["a"], ["b"]]));
test("csv: empty fields kept", () => assert.deepEqual(parseCsv("a,,c,"), [["a", "", "c", ""]]));
test("csv: quoted empty field row is kept", () => assert.deepEqual(parseCsv('""'), [[""]]));
test("csv: literal quote mid-field", () => assert.deepEqual(parseCsv('5" pizza,x'), [['5" pizza', "x"]]));

// ---- money / dates ----
test("money: variants", () => {
  assert.equal(parseMoney("-12.34"), -12.34);
  assert.equal(parseMoney("$1,234.50"), 1234.5);
  assert.equal(parseMoney("(5.00)"), -5);
  assert.equal(parseMoney("7"), 7);
  assert.equal(parseMoney(".5"), 0.5);
  assert.equal(parseMoney("-$3.10"), -3.1);
});
test("money: garbage -> null", () => {
  for (const g of ["", "abc", "1.2.3", "12,34", "--5", "-", "1e5", "9".repeat(40)]) assert.equal(parseMoney(g), null, g);
});
test("date: valid and invalid", () => {
  assert.equal(parseUsDate("01/31/2024")?.ymd, "2024-01-31");
  assert.equal(parseUsDate("1/5/2024")?.ymd, "2024-01-05");
  assert.equal(parseUsDate("02/30/2024"), null);
  assert.equal(parseUsDate("13/01/2024"), null);
  assert.equal(parseUsDate("2024-01-31"), null);
  assert.equal(parseUsDate("01/31/24"), null);
});
test("date: leap day", () => {
  assert.equal(parseUsDate("02/29/2024")?.ymd, "2024-02-29");
  assert.equal(parseUsDate("02/29/2023"), null);
});
test("ymd: parse/format roundtrip and invalid", () => {
  assert.equal(toYmd(parseYmd("2024-03-10")!), "2024-03-10");
  assert.equal(parseYmd("2024-02-30"), null);
  assert.equal(parseYmd("2024-2-3"), null);
  assert.equal(parseYmd(""), null);
});

// ---- parseChaseCsv: basics ----
test("basic sale becomes positive expense", () => {
  const r = parseChaseCsv(csv("01/15/2024,01/16/2024,STARBUCKS #1234,Food & Drink,Sale,-4.75,"));
  assert.equal(r.error, undefined);
  assert.equal(r.rows.length, 1);
  assert.equal(r.rows[0].amount, 4.75);
  assert.equal(r.rows[0].description, "STARBUCKS #1234");
  assert.equal(r.rows[0].category, "Food & Drink");
  assert.equal(r.rows[0].postDate, "2024-01-16");
  assert.equal(r.rows[0].ymd, "2024-01-15");
});
test("date is local noon of the transaction date", () => {
  const r = parseChaseCsv(csv("01/15/2024,01/16/2024,X,Cat,Sale,-1.00,"));
  const d = new Date(r.rows[0].date);
  assert.equal(d.getHours(), 12);
  assert.equal(d.getDate(), 15);
  assert.equal(d.getMonth(), 0);
});
test("dates: end/start of month and year", () => {
  const r = parseChaseCsv(csv(
    "01/31/2024,02/01/2024,A,C,Sale,-1,",
    "02/01/2024,02/02/2024,B,C,Sale,-1,",
    "12/31/2023,01/02/2024,C,C,Sale,-1,",
    "02/29/2024,03/01/2024,D,C,Sale,-1,"
  ));
  assert.deepEqual(r.rows.map((x) => new Date(x.date).getDate()), [31, 1, 31, 29]);
  assert.deepEqual(r.rows.map((x) => x.ymd), ["2024-01-31", "2024-02-01", "2023-12-31", "2024-02-29"]);
});
test("dates: DST transition days keep the calendar day", () => {
  const r = parseChaseCsv(csv(
    "03/10/2024,03/11/2024,A,C,Sale,-1,",
    "11/03/2024,11/04/2024,B,C,Sale,-1,",
    "03/31/2024,04/01/2024,C,C,Sale,-1,",
    "10/27/2024,10/28/2024,D,C,Sale,-1,"
  ));
  assert.deepEqual(r.rows.map((x) => new Date(x.date).getDate()), [10, 3, 31, 27]);
  assert.deepEqual(r.rows.map((x) => toYmd(new Date(x.date))), ["2024-03-10", "2024-11-03", "2024-03-31", "2024-10-27"]);
});
test("quoted description with comma", () => {
  const r = parseChaseCsv(csv('01/15/2024,01/16/2024,"AMAZON, INC.",Shopping,Sale,-20.00,'));
  assert.equal(r.rows[0].description, "AMAZON, INC.");
  assert.equal(r.rows[0].amount, 20);
});
test("escaped quotes in description", () => {
  const r = parseChaseCsv(csv('01/15/2024,01/16/2024,"JOE ""THE"" BAR",Food,Sale,-9.99,'));
  assert.equal(r.rows[0].description, 'JOE "THE" BAR');
});
test("embedded newline in memo does not break rows", () => {
  const r = parseChaseCsv(csv('01/15/2024,01/16/2024,A,C,Sale,-1.00,"line1\nline2"', "01/16/2024,01/17/2024,B,C,Sale,-2.00,"));
  assert.equal(r.rows.length, 2);
  assert.equal(r.rows[1].amount, 2);
});
test("CRLF line endings and trailing newline", () => {
  const r = parseChaseCsv([H, "01/15/2024,01/16/2024,A,C,Sale,-1.00,", "01/16/2024,01/17/2024,B,C,Sale,-2.00,", ""].join("\r\n"));
  assert.equal(r.rows.length, 2);
  assert.equal(r.error, undefined);
});
test("BOM before header", () => {
  const r = parseChaseCsv("\ufeff" + csv("01/15/2024,01/16/2024,A,C,Sale,-1.00,"));
  assert.equal(r.rows.length, 1);
});
test("blank lines and trailing whitespace tolerated", () => {
  const r = parseChaseCsv("  \n" + H + "  \n\n01/15/2024 ,01/16/2024, A  B ,C, Sale ,-1.00 ,  \n\n   \n");
  assert.equal(r.error, undefined);
  assert.equal(r.rows.length, 1);
  assert.equal(r.rows[0].description, "A B");
  assert.equal(r.rows[0].amount, 1);
});
test("header order variations and case-insensitivity", () => {
  const text = "amount,TYPE,description,transaction date,Card\n-5.50,Sale,Shop,03/02/2024,1234\n";
  const r = parseChaseCsv(text);
  assert.equal(r.error, undefined);
  assert.equal(r.rows[0].amount, 5.5);
  assert.equal(r.rows[0].ymd, "2024-03-02");
  assert.equal(r.rows[0].description, "Shop");
});
test("header with extra Card column (older Chase format)", () => {
  const r = parseChaseCsv("Card,Transaction Date,Post Date,Description,Category,Type,Amount\n1234,01/05/2024,01/06/2024,Shop,Cat,Sale,-3.00\n");
  assert.equal(r.rows.length, 1);
});

// ---- type rules ----
test("payments are skipped and counted", () => {
  const r = parseChaseCsv(csv(
    "01/20/2024,01/20/2024,Payment Thank You-Mobile,,Payment,500.00,",
    "01/15/2024,01/16/2024,A,C,Sale,-1.00,"
  ));
  assert.equal(r.rows.length, 1);
  assert.deepEqual(r.skipped, [{ reason: "Payments", count: 1 }]);
});
test("returns become negative amounts", () => {
  const r = parseChaseCsv(csv("01/15/2024,01/16/2024,AMAZON,Shopping,Return,12.34,"));
  assert.equal(r.rows[0].amount, -12.34);
});
test("fees are expenses", () => {
  const r = parseChaseCsv(csv("01/15/2024,01/16/2024,ANNUAL MEMBERSHIP FEE,Fees & Adjustments,Fee,-95.00,"));
  assert.equal(r.rows[0].amount, 95);
});
test("adjustment that looks like a payment is skipped; other adjustment is kept as credit", () => {
  const r = parseChaseCsv(csv(
    "01/15/2024,01/16/2024,PAYMENT REVERSAL,,Adjustment,50.00,",
    "01/15/2024,01/16/2024,STATEMENT CREDIT,,Adjustment,25.00,"
  ));
  assert.equal(r.rows.length, 1);
  assert.equal(r.rows[0].amount, -25);
  assert.deepEqual(r.skipped, [{ reason: "Payments", count: 1 }]);
});
test("type is case-insensitive", () => {
  const r = parseChaseCsv(csv("01/15/2024,01/16/2024,A,C,SALE,-1.00,", "01/15/2024,01/16/2024,B,C,payment,5.00,"));
  assert.equal(r.rows.length, 1);
});
test("unknown or empty type is skipped, never guessed", () => {
  const r = parseChaseCsv(csv("01/15/2024,01/16/2024,A,C,Cash Advance,-100.00,", "01/15/2024,01/16/2024,B,C,,-1.00,"));
  assert.equal(r.rows.length, 0);
  assert.deepEqual(r.skipped, [{ reason: "Unrecognized type", count: 2 }]);
});
test("sale with positive amount and return with negative amount are skipped", () => {
  const r = parseChaseCsv(csv("01/15/2024,01/16/2024,A,C,Sale,5.00,", "01/15/2024,01/16/2024,B,C,Return,-5.00,"));
  assert.equal(r.rows.length, 0);
  assert.deepEqual(r.skipped, [{ reason: "Unexpected amount sign", count: 2 }]);
});
test("zero amount skipped", () => {
  const r = parseChaseCsv(csv("01/15/2024,01/16/2024,A,C,Fee,0.00,"));
  assert.deepEqual(r.skipped, [{ reason: "Zero amount", count: 1 }]);
});
test("amount with thousands separator in quotes", () => {
  const r = parseChaseCsv(csv('01/15/2024,01/16/2024,BIG,C,Sale,"-1,234.56",'));
  assert.equal(r.rows[0].amount, 1234.56);
});
test("float amounts are rounded to cents", () => {
  const r = parseChaseCsv(csv("01/15/2024,01/16/2024,A,C,Sale,-0.10,", "01/15/2024,01/16/2024,B,C,Sale,-0.20,"));
  assert.equal(r.rows[0].amount + r.rows[1].amount > 0.29, true);
  assert.equal(r.rows[0].amount, 0.1);
});

// ---- keys ----
test("identical rows on the same day get distinct keys", () => {
  const line = "01/15/2024,01/16/2024,COFFEE,Food,Sale,-4.00,";
  const r = parseChaseCsv(csv(line, line, line));
  assert.equal(r.rows.length, 3);
  assert.equal(new Set(r.rows.map((x) => x.key)).size, 3);
});
test("keys are stable across re-parse and CRLF/whitespace differences", () => {
  const a = parseChaseCsv(csv("01/15/2024,01/16/2024,COFFEE  SHOP,Food,Sale,-4.00,", "01/15/2024,01/16/2024,COFFEE SHOP,Food,Sale,-4.00,"));
  const b = parseChaseCsv("\ufeff" + csv("01/15/2024,01/16/2024,COFFEE  SHOP,Food,Sale,-4.00,", "01/15/2024,01/16/2024,COFFEE SHOP,Food,Sale,-4.00,").replace(/\n/g, "\r\n"));
  assert.deepEqual(a.rows.map((x) => x.key), b.rows.map((x) => x.key));
});
test("keys survive a different file containing a superset of other rows", () => {
  const dup = "01/15/2024,01/16/2024,COFFEE,Food,Sale,-4.00,";
  const a = parseChaseCsv(csv(dup, dup));
  const b = parseChaseCsv(csv("01/20/2024,01/21/2024,NEW,Food,Sale,-1.00,", dup, "01/18/2024,01/19/2024,PAY,,Payment,10.00,", dup));
  const kb = new Set(b.rows.map((x) => x.key));
  for (const row of a.rows) assert.equal(kb.has(row.key), true);
});
test("different amount or date gives different key", () => {
  const r = parseChaseCsv(csv("01/15/2024,01/16/2024,A,C,Sale,-4.00,", "01/15/2024,01/16/2024,A,C,Sale,-4.01,", "01/16/2024,01/16/2024,A,C,Sale,-4.00,"));
  assert.equal(new Set(r.rows.map((x) => x.key)).size, 3);
});

// ---- weird descriptions ----
test("weird descriptions: emoji, unicode, very long", () => {
  const long = "X".repeat(500);
  const r = parseChaseCsv(csv(`01/15/2024,01/16/2024,CAFÉ ☕ 日本,Food,Sale,-1.00,`, `01/15/2024,01/16/2024,${long},Food,Sale,-1.00,`));
  assert.equal(r.rows.length, 2);
  assert.equal(r.rows[0].description, "CAFÉ ☕ 日本");
  assert.equal(cleanMerchant(r.rows[1].description).length <= 80, true);
});
test("empty description still imports with a fallback name", () => {
  const r = parseChaseCsv(csv("01/15/2024,01/16/2024,,Food,Sale,-1.00,"));
  assert.equal(r.rows.length, 1);
  assert.equal(cleanMerchant(r.rows[0].description), "Chase transaction");
});

// ---- errors ----
test("empty input -> error", () => {
  assert.ok(parseChaseCsv("").error);
  assert.ok(parseChaseCsv("   \n\n ").error);
  assert.deepEqual(parseChaseCsv("").rows, []);
});
test("checking-account CSV is rejected with a clear error", () => {
  const r = parseChaseCsv("Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #\nDEBIT,01/15/2024,SHOP,-5.00,DEBIT_CARD,100.00,,\n");
  assert.match(r.error ?? "", /checking or savings/i);
  assert.equal(r.rows.length, 0);
});
test("random text without header -> header error", () => {
  const r = parseChaseCsv("hello world\nthis is not a csv");
  assert.match(r.error ?? "", /header/i);
});
test("data rows pasted without header -> error, nothing guessed", () => {
  const r = parseChaseCsv("01/15/2024,01/16/2024,A,C,Sale,-1.00,\n");
  assert.ok(r.error);
  assert.equal(r.rows.length, 0);
});
test("missing required column named in error", () => {
  const r = parseChaseCsv("Transaction Date,Description,Amount\n01/15/2024,A,-1\n");
  assert.match(r.error ?? "", /Type/);
});
test("header only -> error", () => assert.ok(parseChaseCsv(H + "\n").error));

// ---- malformed ----
test("malformed rows are skipped with counts, no crash", () => {
  const r = parseChaseCsv(csv(
    "01/15/2024,01/16/2024,GOOD,C,Sale,-1.00,",
    "garbage",
    "13/45/2024,01/16/2024,BADDATE,C,Sale,-1.00,",
    "01/15/2024,01/16/2024,BADAMT,C,Sale,abc,",
    ",,,,,,",
    "01/15/2024,01/16/2024"
  ));
  assert.equal(r.rows.length, 1);
  assert.equal(r.error, undefined);
  const get = (reason: string) => r.skipped.find((k) => k.reason === reason)?.count ?? 0;
  assert.equal(get("Malformed rows"), 2);
  assert.equal(get("Invalid date"), 2);
  assert.equal(get("Invalid amount"), 1);
});
test("unterminated quote does not swallow earlier rows and is reported", () => {
  const r = parseChaseCsv(csv("01/15/2024,01/16/2024,GOOD,C,Sale,-1.00,", '01/16/2024,01/17/2024,"BROKEN,C,Sale,-2.00,', "01/17/2024,01/18/2024,LOST,C,Sale,-3.00,"));
  assert.equal(r.rows.length, 1);
  assert.equal(r.skipped.some((k) => /quote/i.test(k.reason)), true);
});

// ---- performance ----
test("5000 rows parse quickly with unique keys", () => {
  const lines: string[] = [];
  for (let i = 0; i < 5000; i++) {
    const day = (i % 28) + 1;
    lines.push(`01/${String(day).padStart(2, "0")}/2024,01/${String(day).padStart(2, "0")}/2024,"MERCHANT ${i % 50}, LLC",Shopping,Sale,-${(i % 97) + 1}.25,`);
  }
  const t0 = Date.now();
  const r = parseChaseCsv(csv(...lines));
  const ms = Date.now() - t0;
  assert.equal(r.rows.length, 5000);
  assert.equal(new Set(r.rows.map((x) => x.key)).size, 5000);
  assert.ok(ms < 2000, `took ${ms}ms`);
});

// ---- cleanMerchant ----
test("clean: collapse whitespace and trim", () => assert.equal(cleanMerchant("  Foo   Bar \t"), "Foo Bar"));
test("clean: strips trailing store number only", () => {
  assert.equal(cleanMerchant("STARBUCKS #1234"), "Starbucks");
  assert.equal(cleanMerchant("Target #00123"), "Target");
  assert.equal(cleanMerchant("Shop #1"), "Shop #1");
  assert.equal(cleanMerchant("Studio #5 Lounge"), "Studio #5 Lounge");
});
test("clean: title-cases only all-caps", () => {
  assert.equal(cleanMerchant("WHOLE FOODS MARKET"), "Whole Foods Market");
  assert.equal(cleanMerchant("McDonald's"), "McDonald's");
  assert.equal(cleanMerchant("MCDONALD'S"), "Mcdonald's");
  assert.equal(cleanMerchant("WAL-MART SUPERCENTER"), "Wal-Mart Supercenter");
});
test("clean: keeps acronyms and tokens with digits", () => {
  assert.equal(cleanMerchant("CVS/PHARMACY"), "Cvs/Pharmacy");
  assert.equal(cleanMerchant("ACME LLC"), "Acme LLC");
  assert.equal(cleanMerchant("AMZN MKTP US*2K4"), "Amzn Mktp US*2K4");
});
test("clean: caps at 80 chars and handles empty", () => {
  assert.equal(cleanMerchant("a".repeat(200)).length, 80);
  assert.equal(cleanMerchant(""), "Chase transaction");
  assert.equal(cleanMerchant("#1234"), "#1234");
});
