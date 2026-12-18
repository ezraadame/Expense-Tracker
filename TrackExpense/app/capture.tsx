import { useExpenses } from "@/context/expenses";
import { extractCapture } from "@/lib/capture";
import { router, useLocalSearchParams, type Href } from "expo-router";
import * as Linking from "expo-linking";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

// Deep link target: trackexpense://capture?merchant=Shell&amount=$42.10
// Fired by an iOS Shortcuts "Transaction" automation on every Apple Wallet purchase.

const C = { bg: "#F2F2F7", text: "#1C1C1E", textSub: "#8E8E93", green: "#34C759", red: "#FF3B30", blue: "#3A90F3" };

// On a cold start the URL can arrive late (useURL is null on first render), so never
// conclude "invalid" before this settle window has passed.
const SETTLE_MS = 1500;

type Status = "working" | "added" | "duplicate" | "invalid";

export default function Capture() {
  const params = useLocalSearchParams();
  const { loaded, captureTransaction, logCapture } = useExpenses();
  const [status, setStatus] = useState<Status>("working");
  const [label, setLabel] = useState("");
  const [initialUrl, setInitialUrl] = useState<string | null>(null);
  const [initialResolved, setInitialResolved] = useState(false);
  const [settled, setSettled] = useState(false);
  const handled = useRef<Set<string>>(new Set()); // signatures of valid captures already processed
  const concluded = useRef(false); // an "invalid" visit was already logged
  const busy = useRef(false);

  const hookUrl = Linking.useURL();
  const rawUrl = hookUrl ?? initialUrl;

  useEffect(() => {
    let alive = true;
    Linking.getInitialURL()
      .then((u) => alive && setInitialUrl(u))
      .catch(() => {})
      .finally(() => alive && setInitialResolved(true));
    const t = setTimeout(() => alive && setSettled(true), SETTLE_MS);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, []);

  const flatParams: Record<string, string> = {};
  for (const [k, v] of Object.entries(params)) flatParams[k] = String(Array.isArray(v) ? v[0] : v ?? "");
  const paramsSig = JSON.stringify(flatParams);

  const result = extractCapture(flatParams, rawUrl);
  const valid = !result.reason && result.merchant !== null && result.amount !== null;

  useEffect(() => {
    if (!loaded || busy.current) return; // wait for saved data so we never overwrite it
    const base = { rawUrl: rawUrl ?? null, params: flatParams };

    if (valid) {
      const merchant = result.merchant as string;
      const amount = result.amount as number;
      const sig = `${merchant}|${amount}`;
      if (handled.current.has(sig)) return;
      handled.current.add(sig);
      busy.current = true;
      setStatus("working");
      setLabel(`${merchant} · $${amount.toFixed(2)}`);
      (async () => {
        try {
          const outcome = await captureTransaction(merchant, amount);
          setStatus(outcome);
          await logCapture({
            ...base,
            merchant,
            amount,
            outcome,
            reason: outcome === "duplicate" ? "same merchant+amount within 2 min" : "",
          });
          if (outcome === "added") setTimeout(() => router.replace("/"), 1200);
        } catch (e) {
          setStatus("invalid");
          await logCapture({ ...base, merchant, amount, outcome: "invalid", reason: "save_failed: " + String(e) }).catch(() => {});
        } finally {
          busy.current = false;
        }
      })();
      return;
    }

    // Not valid (yet). Only conclude once the initial URL is resolved and the settle window passed.
    if (!initialResolved || !settled || concluded.current || handled.current.size > 0) return;
    concluded.current = true;
    setStatus("invalid");
    logCapture({
      ...base,
      merchant: result.merchant,
      amount: result.amount,
      outcome: "invalid",
      reason: result.reason ?? "unknown",
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, initialResolved, settled, rawUrl, paramsSig]);

  const msg: Record<Status, string> = {
    working: "Saving…",
    added: "Transaction added",
    duplicate: "Already captured",
    invalid: "Couldn't read that transaction",
  };

  return (
    <SafeAreaView style={s.safe}>
      <View style={s.center}>
        <Text style={[s.title, status === "invalid" && { color: C.red }, status === "added" && { color: C.green }]}>
          {msg[status]}
        </Text>
        {!!label && <Text style={s.sub}>{label}</Text>}
        {status === "invalid" && (
          <Text style={s.debug} selectable>
            {"Received:\n" +
              (rawUrl ?? "(no url)") +
              "\n\nparams: " +
              paramsSig +
              "\nmerchant: " +
              JSON.stringify(result.merchant) +
              "\namount: " +
              JSON.stringify(result.amount) +
              "\nreason: " +
              (result.reason ?? "")}
          </Text>
        )}
        {status !== "working" && (
          <TouchableOpacity style={s.btn} onPress={() => router.replace("/")}>
            <Text style={s.btnText}>Open dashboard</Text>
          </TouchableOpacity>
        )}
        {status === "invalid" && (
          <TouchableOpacity onPress={() => router.replace("/diagnostics" as Href)} style={{ marginTop: 14 }}>
            <Text style={{ color: C.blue, fontWeight: "600" }}>View capture log</Text>
          </TouchableOpacity>
        )}
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  title: { fontSize: 24, fontWeight: "800", color: C.text, letterSpacing: -0.5 },
  sub: { fontSize: 16, color: C.textSub, marginTop: 8 },
  debug: { marginTop: 20, fontSize: 12, color: C.textSub, fontFamily: "Courier", alignSelf: "stretch" },
  btn: { marginTop: 28, backgroundColor: C.blue, borderRadius: 14, paddingHorizontal: 22, paddingVertical: 13 },
  btnText: { color: "#FFF", fontWeight: "700", fontSize: 16 },
});
