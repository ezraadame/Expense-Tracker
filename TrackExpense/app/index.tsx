import { CardId, getCard, UNASSIGNED_CARD, useExpenses } from "@/context/expenses";
import { C } from "@/constants/colors";
import { router } from "expo-router";
import {
  Alert,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

function fmt(n: number) {
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function todayLabel() {
  return new Date().toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}

export default function Dashboard() {
  const {
    transactions,
    budget,
    setBudget,
    unpaidBalance,
    monthlySpent,
    todaySpent,
    cardBalances,
    unassignedUnpaid,
    payCard,
  } = useExpenses();

  const budgetPct = Math.min(monthlySpent / budget, 1);
  const budgetOver = monthlySpent > budget;

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const todayTxs = transactions.filter(
    (t) => new Date(t.date) >= todayStart
  );

  const recentPaid = transactions
    .filter((t) => t.paid)
    .slice(0, 3);

  function handlePayCard(id: CardId, label: string, unpaid: number) {
    if (unpaid === 0) return;
    Alert.alert(
      "Submit Payment",
      `Pay $${fmt(unpaid)} to your ${label}?\n\nThis will mark its unpaid transactions as settled.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: `Pay $${fmt(unpaid)}`,
          style: "default",
          onPress: () => payCard(id),
        },
      ]
    );
  }

  function applyBudgetInput(text?: string) {
    const parsed = parseFloat((text ?? "").replace(/[^0-9.]/g, ""));
    if (!parsed || parsed <= 0) {
      Alert.alert("Enter an amount", "Please enter a valid dollar amount.");
      return;
    }
    setBudget(parsed);
  }

  function handleEditBudget() {
    if (Platform.OS !== "ios") {
      // Alert.prompt (free-text input) is iOS-only; this app currently only
      // ships on iOS, but guard against a silent no-op if that ever changes.
      Alert.alert(
        "Not supported",
        "Editing the budget requires iOS. This app doesn't yet have an Android input screen for it."
      );
      return;
    }
    Alert.prompt(
      "Monthly Budget",
      "Enter your new monthly budget amount.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Save", onPress: applyBudgetInput },
      ],
      "plain-text",
      String(budget),
      "decimal-pad"
    );
  }

  return (
    <SafeAreaView style={s.safe} edges={["top"]}>
      <ScrollView
        style={s.scroll}
        contentContainerStyle={s.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={s.header}>
          <View>
            <Text style={s.greeting}>{todayLabel()}</Text>
            <Text style={s.title}>My Chase</Text>
          </View>
          <View style={s.avatar}>
            <Text style={s.avatarText}>E</Text>
          </View>
        </View>

        {/* Unpaid Balance — overview across all cards */}
        <View style={s.overviewRow}>
          <Text style={s.overviewLabel}>Total Unpaid</Text>
          <Text style={s.overviewAmount}>${fmt(unpaidBalance)}</Text>
        </View>
        <Text style={s.overviewSub}>${fmt(todaySpent)} added today</Text>
        {unassignedUnpaid > 0 && (
          <Text style={s.unassignedNote}>
            ${fmt(unassignedUnpaid)} unpaid isn&apos;t tagged to a card yet
          </Text>
        )}

        {/* Per-card balances — compact rows, not full hero cards */}
        <View style={s.card}>
          <Text style={s.cardLabel}>Your Cards</Text>
          {cardBalances.map((cb, i) => (
            <View key={cb.id} style={[s.cardRow, i > 0 && s.cardRowBorder]}>
              <View style={s.cardRowLeft}>
                <View style={[s.cardDotSm, { backgroundColor: cb.color }]} />
                <Text style={s.cardRowLabel}>{cb.shortLabel}</Text>
              </View>
              <View style={s.cardRowRight}>
                <Text style={s.cardRowAmount}>${fmt(cb.unpaid)}</Text>
                <TouchableOpacity
                  onPress={() => handlePayCard(cb.id, cb.label, cb.unpaid)}
                  disabled={cb.unpaid === 0}
                  hitSlop={{ top: 16, bottom: 16, left: 12, right: 12 }}
                  style={s.cardRowPayTarget}
                >
                  <Text style={[s.cardRowPay, cb.unpaid === 0 && { color: C.textSub }]}>
                    {cb.unpaid === 0 ? "Paid ✓" : "Pay"}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </View>

        {/* Monthly Budget */}
        <View style={s.card}>
          <View style={s.row}>
            <Text style={s.cardLabel}>Monthly Budget</Text>
            <View style={s.budgetValueRow}>
              <Text style={[s.cardValue, { color: budgetOver ? C.red : C.orange }]}>
                ${fmt(monthlySpent)}
              </Text>
              <TouchableOpacity
                onPress={handleEditBudget}
                hitSlop={{ top: 12, bottom: 12, left: 4, right: 12 }}
                style={s.budgetEditTarget}
              >
                <Text style={s.cardValueSub}>/ ${fmt(budget)} ✎</Text>
              </TouchableOpacity>
            </View>
          </View>
          <View style={s.track}>
            <View
              style={[
                s.trackFill,
                {
                  width: `${budgetPct * 100}%` as any,
                  backgroundColor: budgetOver ? C.red : C.orange,
                },
              ]}
            />
          </View>
          <Text style={s.budgetRemaining}>
            {budgetOver
              ? `$${fmt(monthlySpent - budget)} over budget`
              : `$${fmt(budget - monthlySpent)} remaining this month`}
          </Text>
        </View>

        {/* Today's Transactions */}
        <View style={s.section}>
          <Text style={s.sectionTitle}>Today</Text>
          {todayTxs.length === 0 ? (
            <View style={s.emptyState}>
              <Text style={s.emptyIcon}>📋</Text>
              <Text style={s.emptyText}>No transactions yet today</Text>
              <Text style={s.emptySub}>Tap + to log a charge from Chase</Text>
            </View>
          ) : (
            todayTxs.map((tx) => {
              const cardInfo = getCard(tx.card) ?? UNASSIGNED_CARD;
              return (
                <View key={tx.id} style={s.txRow}>
                  <View style={s.txLeft}>
                    <Text style={s.txMerchant}>{tx.merchant}</Text>
                    <Text style={s.txCategory}>
                      <Text style={{ color: cardInfo.color }}>● </Text>
                      {tx.category} · {cardInfo.shortLabel}
                    </Text>
                  </View>
                  <View style={s.txRight}>
                    <Text style={[s.txAmount, tx.paid && s.txAmountPaid]}>
                      ${fmt(tx.amount)}
                    </Text>
                    {tx.paid ? (
                      <Text style={s.paidBadge}>Paid</Text>
                    ) : (
                      <Text style={s.unpaidBadge}>Unpaid</Text>
                    )}
                  </View>
                </View>
              );
            })
          )}
        </View>

        {/* Recent — older unpaid + recently paid */}
        {transactions.filter((t) => new Date(t.date) < todayStart).length > 0 && (
          <View style={s.section}>
            <Text style={s.sectionTitle}>Recent</Text>
            {transactions
              .filter((t) => new Date(t.date) < todayStart)
              .slice(0, 5)
              .map((tx) => {
                const cardInfo = getCard(tx.card) ?? UNASSIGNED_CARD;
                return (
                  <View key={tx.id} style={s.txRow}>
                    <View style={s.txLeft}>
                      <Text style={s.txMerchant}>{tx.merchant}</Text>
                      <Text style={s.txCategory}>
                        <Text style={{ color: cardInfo.color }}>● </Text>
                        {cardInfo.shortLabel} · {tx.category} ·{" "}
                        {new Date(tx.date).toLocaleDateString("en-US", {
                          month: "short",
                          day: "numeric",
                        })}
                      </Text>
                    </View>
                    <View style={s.txRight}>
                      <Text style={[s.txAmount, tx.paid && s.txAmountPaid]}>
                        ${fmt(tx.amount)}
                      </Text>
                      {tx.paid ? (
                        <Text style={s.paidBadge}>Paid</Text>
                      ) : (
                        <Text style={s.unpaidBadge}>Unpaid</Text>
                      )}
                    </View>
                  </View>
                );
              })}
          </View>
        )}

        <View style={{ height: 100 }} />
      </ScrollView>

      {/* FAB */}
      <TouchableOpacity style={s.fab} onPress={() => router.push("/add")} activeOpacity={0.85}>
        <Text style={s.fabText}>+</Text>
      </TouchableOpacity>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  scroll: { flex: 1 },
  content: { paddingHorizontal: 20, paddingTop: 10 },

  // Header
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 24,
  },
  greeting: { fontSize: 13, color: C.textSub },
  title: { fontSize: 28, fontWeight: "800", color: C.text, letterSpacing: -0.5, marginTop: 2 },
  avatar: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: C.blue, justifyContent: "center", alignItems: "center",
    borderWidth: 2, borderColor: C.blueBright + "40",
  },
  avatarText: { color: "#FFF", fontWeight: "700", fontSize: 16 },

  // Overview across all cards
  overviewRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
    marginBottom: 4,
  },
  overviewLabel: { fontSize: 13, color: C.textSub, fontWeight: "500" },
  overviewAmount: { fontSize: 20, color: C.text, fontWeight: "800" },
  overviewSub: { fontSize: 12, color: C.textSub, marginBottom: 14 },
  unassignedNote: { fontSize: 12, color: C.orange, marginBottom: 14 },

  // Per-card balance rows (compact — same weight as the budget card below)
  cardRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 10,
  },
  cardRowBorder: {
    borderTopWidth: 1,
    borderTopColor: C.cardBorder,
  },
  cardRowLeft: { flexDirection: "row", alignItems: "center", gap: 8 },
  cardRowRight: { flexDirection: "row", alignItems: "center", gap: 14 },
  cardDotSm: { width: 8, height: 8, borderRadius: 4 },
  cardRowLabel: { fontSize: 14, color: C.text, fontWeight: "500" },
  cardRowAmount: { fontSize: 15, color: C.text, fontWeight: "700" },
  cardRowPay: { fontSize: 13, color: C.blue, fontWeight: "700" },
  cardRowPayTarget: { paddingVertical: 4 },

  // Budget card
  card: {
    backgroundColor: C.card,
    borderRadius: 20,
    padding: 18,
    marginBottom: 28,
    borderWidth: 1,
    borderColor: C.cardBorder,
  },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 },
  cardLabel: { fontSize: 14, color: C.textSub, fontWeight: "500" },
  cardValue: { fontSize: 16, fontWeight: "700" },
  cardValueSub: { fontSize: 13, color: C.textSub, fontWeight: "400" },
  budgetValueRow: { flexDirection: "row", alignItems: "baseline", gap: 4 },
  budgetEditTarget: { paddingVertical: 4 },
  track: {
    height: 5, backgroundColor: "#E2E8F0",
    borderRadius: 3, overflow: "hidden", marginBottom: 8,
  },
  trackFill: { height: "100%", borderRadius: 3 },
  budgetRemaining: { fontSize: 12, color: C.textSub },

  // Sections
  section: { marginBottom: 28 },
  sectionTitle: { fontSize: 17, fontWeight: "700", color: C.text, marginBottom: 12, letterSpacing: -0.2 },

  // Empty state
  emptyState: {
    backgroundColor: C.card,
    borderRadius: 16,
    padding: 28,
    alignItems: "center",
    borderWidth: 1,
    borderColor: C.cardBorder,
  },
  emptyIcon: { fontSize: 32, marginBottom: 8 },
  emptyText: { fontSize: 15, fontWeight: "600", color: C.text, marginBottom: 4 },
  emptySub: { fontSize: 13, color: C.textSub },

  // Transaction rows
  txRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: C.card,
    borderRadius: 14,
    padding: 14,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: C.cardBorder,
  },
  txLeft: { flex: 1 },
  txMerchant: { fontSize: 14, fontWeight: "600", color: C.text },
  txCategory: { fontSize: 12, color: C.textSub, marginTop: 2 },
  txRight: { alignItems: "flex-end" },
  txAmount: { fontSize: 15, fontWeight: "700", color: C.orange },
  txAmountPaid: { color: C.textSub },
  paidBadge: { fontSize: 11, color: C.green, fontWeight: "600", marginTop: 3 },
  unpaidBadge: { fontSize: 11, color: C.orange, fontWeight: "600", marginTop: 3 },

  // FAB
  fab: {
    position: "absolute", bottom: 36, right: 24,
    width: 56, height: 56, borderRadius: 28,
    backgroundColor: C.blue,
    justifyContent: "center", alignItems: "center",
    shadowColor: C.blue, shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.5, shadowRadius: 16, elevation: 12,
  },
  fabText: { color: "#FFF", fontSize: 28, fontWeight: "300", lineHeight: 32 },
});
