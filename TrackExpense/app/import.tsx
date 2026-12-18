import { useExpenses } from "@/context/expenses";
import { cleanMerchant, parseChaseCsv, parseYmd, toYmd } from "@/lib/chaseCsv";
import { router, type Href } from "expo-router";
import { useMemo, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const C = {
  bg: "#F2F2F7", card: "#FFFFFF", border: "rgba(0,0,0,0.08)",
  blue: "#3A90F3", text: "#1C1C1E", textSub: "#8E8E93", green: "#34C759", red: "#FF3B30", orange: "#FF9500",
};

const STEPS = [
  "On a computer, go to chase.com and sign in. (As far as we know the Chase mobile app does not offer CSV download; we could not verify this.)",
  "Open your credit card account, then choose Account activity → Download account activity.",
  "Pick file type CSV and choose a date range, then download.",
  "Open the file on your phone (Files app or Preview) or send it to yourself, select all the text, and copy it.",
  "Come back here, tap the box below, long-press and choose Paste.",
];

function fmt(n: number) {
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtYmd(ymd: string) {
  const d = parseYmd(ymd);
  return d ? d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : ymd;
}

export default function ImportChase() {
  const { transactions, history, cycle, loaded, importTransactions } = useExpenses();
  const [text, setText] = useState("");
  const [sinceText, setSinceText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ added: number; duplicates: number } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const defaultSince = useMemo(() => {
    if (history.length > 0 && history[0].date) {
      const d = new Date(history[0].date);
      if (!Number.isNaN(d.getTime())) return toYmd(d);
    }
    if (cycle?.startDate) {
      const d = new Date(cycle.startDate);
      if (!Number.isNaN(d.getTime())) return toYmd(d);
    }
    return toYmd(new Date(Date.now() - 30 * 24 * 60 * 60 * 1000));
  }, [history, cycle]);
  const since = sinceText ?? defaultSince;
  const sinceValid = parseYmd(since) !== null;

  const parsed = useMemo(() => (text.trim() === "" ? null : parseChaseCsv(text)), [text]);

  const known = useMemo(() => {
    const set = new Set<string>();
    for (const t of transactions) if (t.externalId) set.add(t.externalId);
    for (const rec of history) for (const t of rec.transactions ?? []) if (t.externalId) set.add(t.externalId);
    return set;
  }, [transactions, history]);

  const preview = useMemo(() => {
    if (!parsed || parsed.error) return null;
    const inRange = sinceValid ? parsed.rows.filter((r) => r.ymd >= since) : [];
    const olderCount = sinceValid ? parsed.rows.length - inRange.length : 0;
    const items = inRange.map((r) => ({
      name: cleanMerchant(r.description),
      amount: r.amount,
      date: r.date,
      ymd: r.ymd,
      externalId: `chase:${r.key}`,
    }));
    const fresh = items.filter((i) => !known.has(i.externalId));
    const total = Math.round(fresh.reduce((s, i) => s + i.amount, 0) * 100) / 100;
    const dates = fresh.map((i) => i.ymd).sort();
    return {
      fresh,
      total,
      alreadyImported: items.length - fresh.length,
      olderCount,
      refunds: fresh.filter((i) => i.amount < 0).length,
      first: dates[0],
      last: dates[dates.length - 1],
    };
  }, [parsed, since, sinceValid, known]);

  const skippedTotal = parsed ? parsed.skipped.reduce((s, k) => s + k.count, 0) : 0;
  const canImport = loaded && !busy && sinceValid && !!preview && preview.fresh.length > 0;

  function confirm() {
    if (!preview || !canImport) return;
    // No Alert.alert confirmation: it is a silent no-op on web, and the preview above the
    // button already shows the count, total and date range being imported.
    run(preview.fresh);
  }

  async function run(items: NonNullable<typeof preview>["fresh"]) {
    setBusy(true);
    setFailure(null);
    try {
      const res = await importTransactions(
        items.map(({ name, amount, date, externalId }) => ({ name, amount, date, externalId }))
      );
      setResult(res);
      setText("");
    } catch {
      setFailure("Saving failed, so nothing was changed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setResult(null);
    setText("");
    setSinceText(null);
    setFailure(null);
  }

  return (
    <SafeAreaView style={s.safe} edges={["top"]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
          <TouchableOpacity onPress={() => router.back()} style={{ marginBottom: 16 }}>
            <Text style={s.back}>← Back</Text>
          </TouchableOpacity>
          <Text style={s.title}>Import Chase activity</Text>

          {result ? (
            <View style={s.card}>
              <Text style={s.resultTitle}>Done</Text>
              <Text style={s.resultText}>
                Added {result.added}, skipped {result.duplicates} duplicate{result.duplicates === 1 ? "" : "s"}.
              </Text>
              <TouchableOpacity style={[s.btn, { marginTop: 16 }]} onPress={() => router.replace("/" as Href)}>
                <Text style={s.btnText}>Back to dashboard</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={reset} style={{ alignItems: "center", marginTop: 14 }}>
                <Text style={s.link}>Import another file</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <>
              <Text style={s.lead}>
                Paste the text of a Chase credit card CSV to add your purchases. Payments are ignored, and anything
                already imported is skipped, so it is safe to import overlapping date ranges.
              </Text>

              <View style={s.card}>
                <Text style={s.cardTitle}>How to get the CSV</Text>
                {STEPS.map((t, i) => (
                  <View key={i} style={s.step}>
                    <View style={s.num}><Text style={s.numText}>{i + 1}</Text></View>
                    <Text style={s.stepText}>{t}</Text>
                  </View>
                ))}
              </View>

              <TextInput
                style={s.input}
                value={text}
                onChangeText={setText}
                multiline
                placeholder="Long-press here and choose Paste"
                placeholderTextColor={C.textSub}
                autoCapitalize="none"
                autoCorrect={false}
                spellCheck={false}
                textAlignVertical="top"
              />
              {text !== "" && (
                <TouchableOpacity onPress={() => setText("")} style={{ alignSelf: "flex-end", marginTop: 6 }}>
                  <Text style={s.link}>Clear</Text>
                </TouchableOpacity>
              )}

              {parsed?.error ? (
                <View style={[s.card, { borderColor: C.red, marginTop: 14 }]}>
                  <Text style={[s.cardTitle, { color: C.red }]}>Can’t import this</Text>
                  <Text style={s.body}>{parsed.error}</Text>
                </View>
              ) : null}

              {parsed && !parsed.error && preview ? (
                <View style={[s.card, { marginTop: 14 }]}>
                  <Text style={s.cardTitle}>Preview</Text>
                  <Text style={s.body}>
                    Found {parsed.rows.length} purchase{parsed.rows.length === 1 ? "" : "s"} in the file
                    {skippedTotal > 0 ? ` (${skippedTotal} other row${skippedTotal === 1 ? "" : "s"} skipped)` : ""}.
                  </Text>
                  {parsed.skipped.map((k) => (
                    <Text key={k.reason} style={s.sub}>• {k.count} skipped: {k.reason}</Text>
                  ))}

                  <Text style={s.label}>Only import transactions since (YYYY-MM-DD)</Text>
                  <TextInput
                    style={[s.dateInput, !sinceValid && { borderColor: C.red }]}
                    value={since}
                    onChangeText={setSinceText}
                    placeholder="2025-01-31"
                    placeholderTextColor={C.textSub}
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="numbers-and-punctuation"
                    maxLength={10}
                  />
                  {!sinceValid && <Text style={[s.sub, { color: C.red }]}>Enter a real date like 2025-01-31.</Text>}
                  {sinceValid && (
                    <Text style={s.sub}>
                      Default is your last payment date (or budget start, or 30 days ago). Transactions on that day are included.
                    </Text>
                  )}

                  {sinceValid && (
                    <View style={s.stats}>
                      <Text style={s.statMain}>
                        {preview.fresh.length} to import · {preview.total < 0 ? "-" : ""}${fmt(Math.abs(preview.total))}
                      </Text>
                      {preview.fresh.length > 0 && (
                        <Text style={s.sub}>
                          {fmtYmd(preview.first)} – {fmtYmd(preview.last)}
                          {preview.refunds > 0 ? ` · includes ${preview.refunds} refund${preview.refunds === 1 ? "" : "s"}` : ""}
                        </Text>
                      )}
                      <Text style={s.sub}>{preview.alreadyImported} already imported</Text>
                      {preview.olderCount > 0 && <Text style={s.sub}>{preview.olderCount} older than the date above (not imported)</Text>}
                    </View>
                  )}

                  {sinceValid && preview.fresh.slice(0, 10).map((r) => (
                    <View key={r.externalId} style={s.prow}>
                      <Text style={s.pdate}>{r.ymd.slice(5)}</Text>
                      <Text style={s.pname} numberOfLines={1}>{r.name}</Text>
                      <Text style={[s.pamt, r.amount < 0 && { color: C.green }]}>
                        {r.amount < 0 ? "-" : ""}${fmt(Math.abs(r.amount))}
                      </Text>
                    </View>
                  ))}
                  {sinceValid && preview.fresh.length > 10 && (
                    <Text style={s.sub}>…and {preview.fresh.length - 10} more</Text>
                  )}
                  {sinceValid && preview.fresh.length === 0 && (
                    <Text style={[s.sub, { color: C.orange }]}>Nothing new to import for this date range.</Text>
                  )}
                </View>
              ) : null}

              {failure && <Text style={[s.sub, { color: C.red, marginTop: 12 }]}>{failure}</Text>}

              {preview && !parsed?.error && (
                <TouchableOpacity
                  style={[s.btn, { marginTop: 16 }, !canImport && s.btnDisabled]}
                  onPress={confirm}
                  disabled={!canImport}
                >
                  <Text style={s.btnText}>
                    {busy ? "Importing…" : `Import ${preview.fresh.length} transaction${preview.fresh.length === 1 ? "" : "s"}`}
                  </Text>
                </TouchableOpacity>
              )}
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  content: { padding: 20, paddingBottom: 80 },
  back: { fontSize: 15, color: C.blue, fontWeight: "500" },
  title: { fontSize: 28, fontWeight: "800", color: C.text, letterSpacing: -0.5, marginBottom: 12 },
  lead: { fontSize: 15, color: C.textSub, lineHeight: 21, marginBottom: 18 },
  card: { backgroundColor: C.card, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: C.border, marginBottom: 14 },
  cardTitle: { fontSize: 16, fontWeight: "700", color: C.text, marginBottom: 10 },
  step: { flexDirection: "row", alignItems: "flex-start", marginBottom: 10 },
  num: { width: 24, height: 24, borderRadius: 12, backgroundColor: C.blue, alignItems: "center", justifyContent: "center", marginRight: 10 },
  numText: { color: "#FFF", fontWeight: "700", fontSize: 12 },
  stepText: { flex: 1, fontSize: 14, color: C.text, lineHeight: 20 },
  input: {
    backgroundColor: C.card, borderRadius: 14, borderWidth: 1, borderColor: C.border,
    minHeight: 140, maxHeight: 220, padding: 12, fontSize: 13, color: C.text,
  },
  body: { fontSize: 14, color: C.text, lineHeight: 20 },
  sub: { fontSize: 12, color: C.textSub, lineHeight: 17, marginTop: 4 },
  label: { fontSize: 13, fontWeight: "600", color: C.text, marginTop: 16, marginBottom: 6 },
  dateInput: {
    borderWidth: 1, borderColor: C.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10,
    fontSize: 16, color: C.text, backgroundColor: C.bg,
  },
  stats: { marginTop: 14, marginBottom: 8, paddingTop: 12, borderTopWidth: 1, borderTopColor: C.border },
  statMain: { fontSize: 18, fontWeight: "800", color: C.text },
  prow: { flexDirection: "row", alignItems: "center", paddingVertical: 6 },
  pdate: { width: 46, fontSize: 12, color: C.textSub },
  pname: { flex: 1, fontSize: 13, color: C.text, marginRight: 8 },
  pamt: { fontSize: 13, fontWeight: "700", color: C.red },
  resultTitle: { fontSize: 20, fontWeight: "800", color: C.text, marginBottom: 6 },
  resultText: { fontSize: 16, color: C.text },
  btn: { backgroundColor: C.blue, borderRadius: 16, paddingVertical: 15, alignItems: "center" },
  btnDisabled: { opacity: 0.4 },
  btnText: { color: "#FFF", fontWeight: "700", fontSize: 16 },
  link: { fontSize: 14, color: C.blue, fontWeight: "600" },
});
