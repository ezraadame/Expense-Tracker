import { useExpenses } from "@/context/expenses";
import { router, useLocalSearchParams } from "expo-router";
import * as Linking from "expo-linking";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

// Deep link target: trackexpense://capture?merchant=Shell&amount=$42.10
// Fired by an iOS Shortcuts "Transaction" automation on every Apple Wallet purchase.

const C = { bg: "#F2F2F7", text: "#1C1C1E", textSub: "#8E8E93", green: "#34C759", red: "#FF3B30", blue: "#3A90F3" };

export function parseAmount(raw: string | undefined): number | null {
  if (!raw) return null;
  const n = parseFloat(raw.replace(/[^0-9.]/g, ""));
  return isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
}

type Status = "working" | "added" | "duplicate" | "invalid";

export default function Capture() {
  const params = useLocalSearchParams<{ merchant?: string; amount?: string }>();
  const { loaded, captureTransaction } = useExpenses();
  const [status, setStatus] = useState<Status>("working");
  const [label, setLabel] = useState("");
  const ran = useRef(false);

  const rawUrl = Linking.useURL();

  // Case-insensitive lookup across router params, with a fallback to the raw URL.
  const all: Record<string, string> = {};
  for (const [k, v] of Object.entries(params)) all[k.toLowerCase()] = String(Array.isArray(v) ? v[0] : v ?? "");
  if (rawUrl && rawUrl.includes("?")) {
    for (const [k, v] of new URLSearchParams(rawUrl.split("?")[1].split("#")[0])) {
      if (!(k.toLowerCase() in all)) all[k.toLowerCase()] = v;
    }
  }
  const merchant = (all.merchant ?? all.name ?? all.store)?.trim();
  const amount = parseAmount(all.amount ?? all.total ?? all.price);

  useEffect(() => {
    if (!loaded || ran.current) return; // wait for saved data so we never overwrite it
    ran.current = true;
    (async () => {
      if (!merchant || amount === null) {
        setStatus("invalid");
        return;
      }
      setLabel(`${merchant} · $${amount.toFixed(2)}`);
      const result = await captureTransaction(merchant, amount);
      setStatus(result);
      if (result === "added") setTimeout(() => router.replace("/"), 1200);
    })();
  }, [loaded]);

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
            {"Received:\n" + (rawUrl ?? "(no url)") + "\n\nmerchant: " + JSON.stringify(merchant ?? null) + "\namount: " + JSON.stringify(all.amount ?? null)}
          </Text>
        )}
        {status !== "working" && (
          <TouchableOpacity style={s.btn} onPress={() => router.replace("/")}>
            <Text style={s.btnText}>Open dashboard</Text>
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
  btnText: { color: "#FFF", fontWeight: "700", fontSize: 15 },
});
