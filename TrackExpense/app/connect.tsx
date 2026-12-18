import { router } from "expo-router";
import * as Linking from "expo-linking";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const C = {
  bg: "#F2F2F7", card: "#FFFFFF", border: "rgba(0,0,0,0.08)",
  blue: "#3A90F3", text: "#1C1C1E", textSub: "#8E8E93",
};

const STEPS = [
  "Open the Shortcuts app → Automation tab → tap +.",
  "Choose “Transaction”. Under Card, select your Chase card. Leave Merchant/Category/Amount on “Any”. Tap Next.",
  "Add the action “Open URLs” (not “Open App”).",
  "Set the URL to: trackexpense://capture?merchant=  — then tap the variable picker and insert Shortcut Input → Merchant. Type &amount= and insert Shortcut Input → Amount.",
  "Tap Next, set “Run Immediately” (turn off “Notify When Run”), and tap Done.",
];

export default function Connect() {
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
          With your Chase card in Apple Wallet, every purchase can add itself here the moment you tap to pay.
          One-time setup, about two minutes:
        </Text>

        {STEPS.map((t, i) => (
          <View key={i} style={s.step}>
            <View style={s.num}><Text style={s.numText}>{i + 1}</Text></View>
            <Text style={s.stepText}>{t}</Text>
          </View>
        ))}

        <Text style={s.note}>
          iOS opens TrackExpense briefly each time a purchase is captured. Purchases not made through Apple Wallet
          (like typing a card number online) aren’t seen by this method — add those manually with +.
        </Text>

        <TouchableOpacity style={s.btn} onPress={test}>
          <Text style={s.btnText}>Send a test transaction</Text>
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
  btnText: { color: "#FFF", fontWeight: "700", fontSize: 16 },
});
