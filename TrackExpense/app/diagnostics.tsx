import { CaptureLogEntry, useExpenses } from "@/context/expenses";
import { router } from "expo-router";
import { Alert, ScrollView, Share, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const C = {
  bg: "#F2F2F7", card: "#FFFFFF", border: "rgba(0,0,0,0.08)",
  blue: "#3A90F3", text: "#1C1C1E", textSub: "#8E8E93", green: "#34C759", red: "#FF3B30", orange: "#FF9500",
};

const OUTCOME_COLOR: Record<CaptureLogEntry["outcome"], string> = {
  added: C.green,
  duplicate: C.orange,
  invalid: C.red,
};

function formatEntry(e: CaptureLogEntry): string {
  return [
    `${new Date(e.at).toLocaleString()}  ${e.outcome.toUpperCase()}${e.reason ? ` (${e.reason})` : ""}`,
    `url: ${e.rawUrl ?? "(none)"}`,
    `params: ${JSON.stringify(e.params)}`,
    `merchant: ${JSON.stringify(e.merchant)}  amount: ${JSON.stringify(e.amount)}`,
  ].join("\n");
}

export default function Diagnostics() {
  const { captureLog, clearCaptureLog } = useExpenses();
  const text = captureLog.map(formatEntry).join("\n\n");

  // expo-clipboard is not installed, so the log text is selectable and can be shared via the system sheet.
  function share() {
    Share.share({ message: text || "(capture log is empty)" }).catch(() => {});
  }

  function clear() {
    Alert.alert("Clear capture log?", "This only removes the log, not your transactions.", [
      { text: "Cancel", style: "cancel" },
      { text: "Clear", style: "destructive", onPress: () => clearCaptureLog() },
    ]);
  }

  return (
    <SafeAreaView style={s.safe} edges={["top"]}>
      <ScrollView contentContainerStyle={s.content}>
        <TouchableOpacity onPress={() => router.back()} style={{ marginBottom: 16 }}>
          <Text style={s.back}>← Back</Text>
        </TouchableOpacity>
        <Text style={s.title}>Capture log</Text>
        <Text style={s.lead}>
          Every time the Shortcut opens TrackExpense, what it sent is recorded here (latest 30). Long-press the text to
          select it.
        </Text>

        <View style={s.row}>
          <TouchableOpacity style={[s.btn, !captureLog.length && s.disabled]} onPress={share} disabled={!captureLog.length}>
            <Text style={s.btnText}>Copy / Share</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[s.btn, s.btnRed, !captureLog.length && s.disabled]} onPress={clear} disabled={!captureLog.length}>
            <Text style={s.btnText}>Clear log</Text>
          </TouchableOpacity>
        </View>

        {captureLog.length === 0 && <Text style={s.empty}>No captures recorded yet.</Text>}

        {captureLog.map((e) => (
          <View key={e.id} style={s.card}>
            <View style={s.head}>
              <Text style={[s.outcome, { color: OUTCOME_COLOR[e.outcome] }]}>{e.outcome.toUpperCase()}</Text>
              <Text style={s.time}>{new Date(e.at).toLocaleString()}</Text>
            </View>
            {!!e.reason && <Text style={s.mono} selectable>reason: {e.reason}</Text>}
            <Text style={s.mono} selectable>url: {e.rawUrl ?? "(none)"}</Text>
            <Text style={s.mono} selectable>params: {JSON.stringify(e.params)}</Text>
            <Text style={s.mono} selectable>
              merchant: {JSON.stringify(e.merchant)}  amount: {JSON.stringify(e.amount)}
            </Text>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  content: { padding: 20, paddingBottom: 60 },
  back: { fontSize: 15, color: C.blue, fontWeight: "500" },
  title: { fontSize: 28, fontWeight: "800", color: C.text, letterSpacing: -0.5, marginBottom: 12 },
  lead: { fontSize: 14, color: C.textSub, lineHeight: 20, marginBottom: 16 },
  row: { flexDirection: "row", gap: 10, marginBottom: 16 },
  btn: { flex: 1, backgroundColor: C.blue, borderRadius: 14, paddingVertical: 13, alignItems: "center" },
  btnRed: { backgroundColor: C.red },
  disabled: { opacity: 0.4 },
  btnText: { color: "#FFF", fontWeight: "700", fontSize: 15 },
  empty: { fontSize: 14, color: C.textSub, textAlign: "center", marginTop: 24 },
  card: { backgroundColor: C.card, borderRadius: 14, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: C.border },
  head: { flexDirection: "row", justifyContent: "space-between", marginBottom: 6 },
  outcome: { fontSize: 13, fontWeight: "800", letterSpacing: 0.5 },
  time: { fontSize: 12, color: C.textSub },
  mono: { fontSize: 12, color: C.text, fontFamily: "Courier", marginTop: 3 },
});
