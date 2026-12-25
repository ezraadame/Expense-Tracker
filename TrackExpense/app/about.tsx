import { useExpenses } from "@/context/expenses";
import { C } from "@/constants/colors";
import { router } from "expo-router";
import { useState } from "react";
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function Settings() {
  const { resetAllData } = useExpenses();
  const [resetting, setResetting] = useState(false);

  function handleReset() {
    Alert.alert(
      "Reset All Data",
      "This permanently deletes every transaction, payment, and your budget. This can't be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Reset",
          style: "destructive",
          onPress: async () => {
            setResetting(true);
            await resetAllData();
            setResetting(false);
            Alert.alert("Done", "All data has been cleared.", [
              { text: "OK", onPress: () => router.back() },
            ]);
          },
        },
      ]
    );
  }

  return (
    <SafeAreaView style={s.safe} edges={["top"]}>
      <ScrollView
        style={s.scroll}
        contentContainerStyle={s.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={s.header}>
          <TouchableOpacity onPress={() => router.back()} style={s.backBtn}>
            <Text style={s.backText}>← Back</Text>
          </TouchableOpacity>
          <Text style={s.title}>Settings</Text>
        </View>

        <View style={s.card}>
          <Text style={s.cardLabel}>About</Text>
          <Text style={s.appName}>TrackExpense</Text>
          <Text style={s.appSub}>Tracks Chase card spending and payments.</Text>
        </View>

        <View style={[s.card, s.dangerCard]}>
          <Text style={[s.cardLabel, s.dangerLabel]}>Danger Zone</Text>
          <Text style={s.dangerTitle}>Reset All Data</Text>
          <Text style={s.dangerSub}>
            Permanently deletes every transaction, payment, and your budget
            — useful for clearing out test data. This can&apos;t be undone.
          </Text>
          <TouchableOpacity
            style={[s.resetBtn, resetting && s.resetBtnDisabled]}
            onPress={handleReset}
            disabled={resetting}
            activeOpacity={0.85}
          >
            <Text style={s.resetBtnText}>
              {resetting ? "Resetting…" : "Reset All Data"}
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  scroll: { flex: 1 },
  content: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 40 },

  header: { marginBottom: 32 },
  backBtn: { marginBottom: 16 },
  backText: { fontSize: 15, color: C.blueBright, fontWeight: "500" },
  title: { fontSize: 28, fontWeight: "800", color: C.text, letterSpacing: -0.5 },

  card: {
    backgroundColor: C.card,
    borderRadius: 20,
    padding: 18,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: C.cardBorder,
  },
  cardLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: C.textSub,
    letterSpacing: 0.5,
    textTransform: "uppercase",
    marginBottom: 10,
  },
  appName: { fontSize: 20, fontWeight: "800", color: C.text, letterSpacing: -0.3 },
  appSub: { fontSize: 13, color: C.textSub, marginTop: 4 },

  dangerCard: { borderColor: C.redBorder },
  dangerLabel: { color: C.redDeep },
  dangerTitle: { fontSize: 17, fontWeight: "700", color: C.text, marginBottom: 4 },
  dangerSub: { fontSize: 13, color: C.textSub, lineHeight: 18, marginBottom: 16 },
  resetBtn: {
    backgroundColor: C.red,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
  },
  resetBtnDisabled: { opacity: 0.6 },
  resetBtnText: { fontSize: 15, fontWeight: "700", color: "#FFFFFF" },
});
