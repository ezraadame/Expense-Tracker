import { router, type Href } from "expo-router";
import { useExpenses } from "@/context/expenses";
import * as Linking from "expo-linking";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const C = {
  bg: "#F2F2F7", card: "#FFFFFF", border: "rgba(0,0,0,0.08)",
  blue: "#3A90F3", text: "#1C1C1E", textSub: "#8E8E93",
};

const STEPS = [
  "Open Shortcuts → Automation → +. Choose “Transaction” (called “Wallet” on iOS 26). Select ONLY your Chase card, then Next.",
  "First action — your safety net: “Append to Note” (or Add to Note) with Current Date, Merchant and Amount. After a real payment, this note proves whether the trigger fired and what it provided.",
  "Add a Text action. Tap the variable bar, tap “Shortcut Input”, then tap it again in the popup and pick “Merchant”. Add a second “URL Encode” action after it.",
  "Repeat for “Amount”: a Text action containing Shortcut Input → Amount, followed by “URL Encode”.",
  "Add a Text action: trackexpense://capture?merchant=  then insert the encoded Merchant result, type &amount= and insert the encoded Amount result. Variables must appear as coloured chips, not plain text.",
  "Add “Open URLs” and pass it that Text. Tap Next, choose “Run Immediately”, and Done.",
];

export default function Connect() {
  const { captureLog } = useExpenses();
  const last = captureLog[0];
  function test() {
    Linking.openURL(Linking.createURL("capture", { queryParams: { merchant: "Test Coffee", amount: "4.75" } }));
  }

  return (
    <SafeAreaView style={s.safe} edges={["top"]}>
      <ScrollView contentContainerStyle={s.content}>
        <TouchableOpacity onPress={() => router.back()} style={{ marginBottom: 16 }}>
          <Text style={s.back}>← Back</Text>
        </TouchableOpacity>
        <Text style={s.title}>Auto-track Chase</Text>
        <Text style={s.lead}>
          With your Chase card in Apple Wallet, tap-to-pay purchases can add themselves here.
          One-time setup, about five minutes:
        </Text>

        {STEPS.map((t, i) => (
          <View key={i} style={s.step}>
            <View style={s.num}><Text style={s.numText}>{i + 1}</Text></View>
            <Text style={s.stepText}>{t}</Text>
          </View>
        ))}

        <Text style={s.note}>
          Be aware: Apple’s Wallet trigger is not fully reliable — it can fire late or not at all (a known iOS issue), and iOS may refuse to open an app while the phone is locked. Treat this as a best-effort helper. Online purchases and anything not paid through Wallet won’t be captured — add those with +. Bank-linked sync is the dependable path and is coming next.
        </Text>

        <TouchableOpacity style={s.btn} onPress={test}>
          <Text style={s.btnText}>Send a test transaction</Text>
        </TouchableOpacity>

        <Text style={s.last}>
          {last
            ? `Last capture: ${new Date(last.at).toLocaleString()} · ${last.outcome}${last.reason ? ` (${last.reason})` : ""}`
            : "No captures received yet."}
        </Text>
        <TouchableOpacity onPress={() => router.push("/diagnostics" as Href)} style={{ alignItems: "center", marginTop: 12 }}>
          <Text style={s.link}>Troubleshooting: view capture log</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  content: { padding: 20, paddingBottom: 60 },
  back: { fontSize: 15, color: C.blue, fontWeight: "500" },
  title: { fontSize: 28, fontWeight: "800", color: C.text, letterSpacing: -0.5, marginBottom: 12 },
  lead: { fontSize: 15, color: C.textSub, lineHeight: 21, marginBottom: 24 },
  step: {
    flexDirection: "row", backgroundColor: C.card, borderRadius: 14, padding: 14,
    marginBottom: 10, borderWidth: 1, borderColor: C.border, alignItems: "flex-start",
  },
  num: { width: 26, height: 26, borderRadius: 13, backgroundColor: C.blue, alignItems: "center", justifyContent: "center", marginRight: 12 },
  numText: { color: "#FFF", fontWeight: "700", fontSize: 13 },
  stepText: { flex: 1, fontSize: 14, color: C.text, lineHeight: 20 },
  note: { fontSize: 13, color: C.textSub, lineHeight: 18, marginTop: 8, marginBottom: 24 },
  btn: { backgroundColor: C.blue, borderRadius: 16, paddingVertical: 15, alignItems: "center" },
  last: { fontSize: 13, color: C.textSub, textAlign: "center", marginTop: 18 },
  link: { fontSize: 14, color: C.blue, fontWeight: "600" },
  btnText: { color: "#FFF", fontWeight: "700", fontSize: 16 },
});
