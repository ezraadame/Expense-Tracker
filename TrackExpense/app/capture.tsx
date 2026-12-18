import { useExpenses } from "@/context/expenses";
import { router, useLocalSearchParams } from "expo-router";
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

  const merchant = (Array.isArray(params.merchant) ? params.merchant[0] : params.merchant)?.trim();
  const amount = parseAmount(Array.isArray(params.amount) ? params.amount[0] : params.amount);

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
  btn: { marginTop: 28, backgroundColor: C.blue, borderRadius: 14, paddingHorizontal: 22, paddingVertical: 13 },
  btnText: { color: "#FFF", fontWeight: "700", fontSize: 15 },
});
