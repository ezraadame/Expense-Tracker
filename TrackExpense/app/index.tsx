import { Ionicons } from "@expo/vector-icons";
import { C } from "@/constants/colors";
import {
  CardId,
  Transaction,
  getCardInfo,
  normalizeCard,
  useExpenses,
} from "@/context/expenses";
import { router } from "expo-router";
import { useState } from "react";
import {
  Alert,
  DimensionValue,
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

function shortDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

export default function Dashboard() {
  const {
    payments,
    budget,
    setBudget,
    clearBudget,
    unpaidBalance,
    todaySpent,
    budgetPct,
    budgetOver,
    budgetRemaining,
    budgetOverAmount,
    cardBalances,
    groupBalances,
    unassignedUnpaid,
    unpaidTransactions,
    payCard,
  } = useExpenses();

  // Accordion overrides. Default (no entry) is "expanded" — and because groups
  // with zero unpaid transactions aren't rendered at all, the effective default
  // is "every group that has unpaid activity is open". Keyed overrides (rather
  // than a seeded map) keep this correct when transactions hydrate from storage
  // after the first render.
  const [collapsedOverrides, setCollapsedOverrides] = useState<
    Partial<Record<CardId, boolean>>
  >({});

  function toggleGroup(id: CardId) {
    setCollapsedOverrides((prev) => ({ ...prev, [id]: !(prev[id] ?? false) }));
  }

  // unpaidTransactions arrives newest-first, so each bucket keeps that order.
  const groupedUnpaid = new Map<CardId, Transaction[]>();
  for (const t of unpaidTransactions) {
    const key = normalizeCard(t.card);
    const bucket = groupedUnpaid.get(key);
    if (bucket) bucket.push(t);
    else groupedUnpaid.set(key, [t]);
  }

  const activeGroups = groupBalances.filter(
    (g) => (groupedUnpaid.get(g.id)?.length ?? 0) > 0
  );

  const paymentLog = [...payments].sort((a, b) => b.date.localeCompare(a.date));

  function handlePayCard(id: CardId, label: string, unpaid: number) {
    if (unpaid === 0) return;
    // Untagged charges were really on *some* card — the user just never said
    // which. Without this they could never be cleared, so "Total Unpaid" would
    // stay permanently inflated.
    const untagged = id === "unassigned";
    Alert.alert(
      untagged ? "Mark as Settled" : "Submit Payment",
      untagged
        ? `Mark $${fmt(unpaid)} of untagged charges as settled?\n\nThis clears them from your unpaid total.`
        : `Pay $${fmt(unpaid)} to your ${label}?\n\nThis will mark its unpaid transactions as settled.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: untagged ? "Mark Settled" : `Pay $${fmt(unpaid)}`,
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
      "Enter your monthly budget amount.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Save", onPress: applyBudgetInput },
      ],
      "plain-text",
      budget === null ? "" : String(budget),
      "decimal-pad"
    );
  }

  function handleRemoveBudget() {
    Alert.alert(
      "Remove Budget",
      "Your monthly budget will be removed. Spending will still be tracked.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: () => clearBudget(),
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
        {/* Header */}
        <View style={s.headerRow}>
          <View>
            <Text style={s.greeting}>{todayLabel()}</Text>
            <Text style={s.title}>TrackExpense</Text>
          </View>
          <TouchableOpacity
            onPress={() => router.push("/about")}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            style={s.settingsBtn}
          >
            <Ionicons name="settings-outline" size={18} color={C.textSub} />
          </TouchableOpacity>
        </View>

        {/* Hero — total unpaid across every bucket */}
        <View style={s.hero}>
          <Text style={s.heroLabel}>TOTAL UNPAID</Text>
          <Text style={s.heroAmount}>${fmt(unpaidBalance)}</Text>
          <Text style={s.heroCaption}>Amount due across your cards</Text>
          <View style={s.heroDivider} />
          <Text style={s.heroMeta}>${fmt(todaySpent)} added today</Text>
          {unassignedUnpaid > 0 && (
            <Text style={s.heroMeta}>
              ${fmt(unassignedUnpaid)} not tagged to a card yet
            </Text>
          )}
        </View>

        {/* Budget — a flexible figure you manage yourself, tracked against
            your total unpaid balance (not a calendar-month cycle, for now) */}
        {budget === null ? (
          <TouchableOpacity
            style={s.card}
            onPress={handleEditBudget}
            activeOpacity={0.8}
          >
            <Text style={s.cardLabel}>Budget</Text>
            <Text style={s.budgetInviteTitle}>Set a Budget</Text>
            <Text style={s.budgetInviteSub}>
              Set a target to track against your unpaid balance. Edit or
              remove it anytime.
            </Text>
            <View style={s.budgetInviteCta}>
              <Text style={s.budgetInviteCtaText}>Set Budget</Text>
            </View>
          </TouchableOpacity>
        ) : (
          <View style={s.card}>
            <View style={s.cardHeaderRow}>
              <Text style={s.cardLabel}>Budget</Text>
              <View style={s.budgetActions}>
                <TouchableOpacity
                  onPress={handleEditBudget}
                  hitSlop={{ top: 12, bottom: 12, left: 8, right: 8 }}
                  style={s.budgetActionTarget}
                >
                  <Text style={s.budgetActionEdit}>Edit</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={handleRemoveBudget}
                  hitSlop={{ top: 12, bottom: 12, left: 8, right: 8 }}
                  style={s.budgetActionTarget}
                >
                  <Text style={s.budgetActionRemove}>Remove</Text>
                </TouchableOpacity>
              </View>
            </View>

            <View style={s.budgetValueRow}>
              <Text style={[s.budgetSpent, budgetOver && { color: C.red }]}>
                ${fmt(unpaidBalance)}
              </Text>
              <Text style={s.budgetOf}>/ ${fmt(budget)}</Text>
            </View>

            <View style={s.track}>
              <View
                style={[
                  s.trackFill,
                  {
                    width: `${budgetPct * 100}%` as DimensionValue,
                    backgroundColor: budgetOver ? C.red : C.blue,
                  },
                ]}
              />
            </View>

            <Text style={[s.budgetRemaining, budgetOver && { color: C.red }]}>
              {budgetOver
                ? `$${fmt(budgetOverAmount)} over budget`
                : `$${fmt(budgetRemaining)} remaining`}
            </Text>
          </View>
        )}

        {/* Your Cards — the three real Chase cards */}
        <View style={s.section}>
          <Text style={s.sectionTitle}>Your Cards</Text>
          {cardBalances.map((cb) => {
            const settled = cb.unpaid === 0;
            return (
              <View key={cb.id} style={s.miniCard}>
                <View style={s.miniTopRow}>
                  <View style={s.miniNameRow}>
                    <View style={[s.dot, { backgroundColor: cb.color }]} />
                    <Text style={s.miniName}>{cb.shortLabel}</Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => handlePayCard(cb.id, cb.label, cb.unpaid)}
                    disabled={settled}
                    hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                    style={[s.payPill, settled && s.payPillDone]}
                  >
                    <Text style={[s.payPillText, settled && s.payPillTextDone]}>
                      {settled ? "Paid ✓" : "Pay"}
                    </Text>
                  </TouchableOpacity>
                </View>

                <View style={s.miniStatsRow}>
                  <View style={s.miniStat}>
                    <Text style={s.miniStatLabel}>Unpaid</Text>
                    <Text style={s.miniStatPrimary}>${fmt(cb.unpaid)}</Text>
                  </View>
                  <View style={[s.miniStat, s.miniStatRight]}>
                    <Text style={s.miniStatLabel}>This month</Text>
                    <Text style={s.miniStatSecondary}>${fmt(cb.monthSpent)}</Text>
                  </View>
                </View>
              </View>
            );
          })}
        </View>

        {/* Unpaid transactions, grouped by card */}
        <View style={s.section}>
          <Text style={s.sectionTitle}>Unpaid Transactions</Text>
          {activeGroups.length === 0 ? (
            <View style={s.emptyState}>
              <Text style={s.emptyIcon}>🎉</Text>
              <Text style={s.emptyText}>Nothing unpaid</Text>
              <Text style={s.emptySub}>Tap + to log a charge</Text>
            </View>
          ) : (
            activeGroups.map((g) => {
              const txs = groupedUnpaid.get(g.id) ?? [];
              const total = txs.reduce((sum, t) => sum + t.amount, 0);
              const collapsed = collapsedOverrides[g.id] ?? false;
              return (
                <View key={g.id} style={s.group}>
                  <TouchableOpacity
                    onPress={() => toggleGroup(g.id)}
                    activeOpacity={0.7}
                    style={s.groupHeader}
                  >
                    <View style={s.groupHeaderLeft}>
                      <View style={[s.dot, { backgroundColor: g.color }]} />
                      <View>
                        <Text style={s.groupName}>{g.shortLabel}</Text>
                        <Text style={s.groupCount}>
                          {txs.length} unpaid {txs.length === 1 ? "charge" : "charges"}
                        </Text>
                      </View>
                    </View>
                    <View style={s.groupHeaderRight}>
                      {g.id === "unassigned" && (
                        <TouchableOpacity
                          onPress={() => handlePayCard(g.id, g.label, total)}
                          hitSlop={{ top: 12, bottom: 12, left: 8, right: 8 }}
                          style={s.settlePill}
                        >
                          <Text style={s.settlePillText}>Settle</Text>
                        </TouchableOpacity>
                      )}
                      <Text style={s.groupTotal}>${fmt(total)}</Text>
                      <Ionicons
                        name={collapsed ? "chevron-forward" : "chevron-down"}
                        size={16}
                        color={C.textMuted}
                      />
                    </View>
                  </TouchableOpacity>

                  {!collapsed &&
                    txs.map((tx) => {
                      const meta = [
                        tx.category,
                        shortDate(tx.date),
                      ].filter(Boolean) as string[];
                      return (
                        <TouchableOpacity
                          key={tx.id}
                          style={s.txRow}
                          onPress={() => router.push(`/add?id=${tx.id}`)}
                          activeOpacity={0.7}
                        >
                          <View style={s.txLeft}>
                            <Text style={s.txMerchant}>{tx.merchant}</Text>
                            <Text style={s.txMeta}>{meta.join(" · ")}</Text>
                          </View>
                          <View style={s.txRight}>
                            <Text style={s.txAmount}>${fmt(tx.amount)}</Text>
                            <View style={s.editPill}>
                              <Text style={s.editPillText}>Edit</Text>
                            </View>
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                </View>
              );
            })
          )}
        </View>

        {/* Payment History */}
        <View style={s.section}>
          <Text style={s.sectionTitle}>Payment History</Text>

          {budgetOver && (
            <View style={[s.statusPill, s.statusPillOver]}>
              <Text style={[s.statusPillText, { color: C.redDeep }]}>
                ${fmt(budgetOverAmount)} over budget
              </Text>
            </View>
          )}

          {paymentLog.length === 0 ? (
            <View style={s.emptyState}>
              <Text style={s.emptyIcon}>🧾</Text>
              <Text style={s.emptyText}>No payments yet</Text>
              <Text style={s.emptySub}>Paying off a card will log it here</Text>
            </View>
          ) : (
            paymentLog.map((p) => (
              <View key={p.id} style={s.payRow}>
                <View style={s.payRowLeft}>
                  <Text style={s.payCheck}>✓</Text>
                  <View>
                    <Text style={s.payMerchant}>
                      {getCardInfo(p.card).shortLabel}
                    </Text>
                    <Text style={s.payMeta}>Paid · {shortDate(p.date)}</Text>
                  </View>
                </View>
                <Text style={s.payAmount}>${fmt(p.amount)}</Text>
              </View>
            ))
          )}
        </View>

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
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 20,
  },
  greeting: { fontSize: 13, color: C.textSub },
  title: { fontSize: 28, fontWeight: "800", color: C.text, letterSpacing: -0.5, marginTop: 2 },
  settingsBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.cardBorder,
    justifyContent: "center",
    alignItems: "center",
  },

  // Hero — total unpaid
  hero: {
    backgroundColor: C.blueDeep,
    borderRadius: 20,
    padding: 22,
    marginBottom: 28,
    shadowColor: C.blueDeep,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.22,
    shadowRadius: 18,
    elevation: 8,
  },
  heroLabel: {
    fontSize: 13,
    fontWeight: "700",
    letterSpacing: 1.2,
    color: "rgba(255,255,255,0.72)",
  },
  heroAmount: {
    fontSize: 42,
    fontWeight: "800",
    color: "#FFFFFF",
    letterSpacing: -1.5,
    marginTop: 6,
  },
  heroCaption: { fontSize: 14, color: "rgba(255,255,255,0.78)", marginTop: 2 },
  heroDivider: {
    height: 1,
    backgroundColor: "rgba(255,255,255,0.18)",
    marginVertical: 14,
  },
  heroMeta: { fontSize: 13, color: "rgba(255,255,255,0.70)", marginTop: 2 },

  // Generic card container (budget)
  card: {
    backgroundColor: C.card,
    borderRadius: 20,
    padding: 18,
    marginBottom: 28,
    borderWidth: 1,
    borderColor: C.cardBorder,
  },
  cardHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  cardLabel: { fontSize: 14, color: C.textSub, fontWeight: "500" },

  // Budget — set state
  budgetActions: { flexDirection: "row", alignItems: "center", gap: 14 },
  budgetActionTarget: { paddingVertical: 2 },
  budgetActionEdit: { fontSize: 13, color: C.blue, fontWeight: "700" },
  budgetActionRemove: { fontSize: 13, color: C.textSub, fontWeight: "600" },
  budgetValueRow: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 6,
    marginTop: 10,
    marginBottom: 12,
  },
  budgetSpent: { fontSize: 24, fontWeight: "800", color: C.text, letterSpacing: -0.6 },
  budgetOf: { fontSize: 14, color: C.textSub, fontWeight: "500" },
  track: {
    height: 6,
    backgroundColor: C.track,
    borderRadius: 3,
    overflow: "hidden",
    marginBottom: 8,
  },
  trackFill: { height: "100%", borderRadius: 3 },
  budgetRemaining: { fontSize: 12, color: C.textSub },

  // Budget — invite state
  budgetInviteTitle: {
    fontSize: 20,
    fontWeight: "800",
    color: C.text,
    letterSpacing: -0.4,
    marginTop: 8,
  },
  budgetInviteSub: { fontSize: 13, color: C.textSub, marginTop: 4, lineHeight: 18 },
  budgetInviteCta: {
    alignSelf: "flex-start",
    backgroundColor: C.blue,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 9,
    marginTop: 14,
  },
  budgetInviteCtaText: { fontSize: 14, fontWeight: "700", color: "#FFFFFF" },

  // Sections
  section: { marginBottom: 28 },
  sectionTitle: {
    fontSize: 17,
    fontWeight: "700",
    color: C.text,
    marginBottom: 12,
    letterSpacing: -0.2,
  },

  // Shared card-color dot
  dot: { width: 9, height: 9, borderRadius: 5 },

  // Card mini-cards
  miniCard: {
    backgroundColor: C.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.cardBorder,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 10,
  },
  miniTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  miniNameRow: { flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 1 },
  miniName: { fontSize: 14, fontWeight: "600", color: C.text },
  payPill: {
    backgroundColor: C.blueSoft,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  payPillDone: { backgroundColor: C.greenSoft },
  payPillText: { fontSize: 13, fontWeight: "700", color: C.blue },
  payPillTextDone: { color: C.green },
  miniStatsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    marginTop: 10,
  },
  miniStat: { gap: 2 },
  miniStatRight: { alignItems: "flex-end" },
  miniStatLabel: { fontSize: 11, color: C.textMuted, fontWeight: "600", letterSpacing: 0.3 },
  miniStatPrimary: { fontSize: 20, fontWeight: "800", color: C.text, letterSpacing: -0.4 },
  miniStatSecondary: { fontSize: 14, fontWeight: "600", color: C.textSub },

  // Accordion groups
  group: { marginBottom: 10 },
  groupHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: C.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.cardBorder,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  groupHeaderLeft: { flexDirection: "row", alignItems: "center", gap: 10, flexShrink: 1 },
  groupHeaderRight: { flexDirection: "row", alignItems: "center", gap: 10 },
  groupName: { fontSize: 14, fontWeight: "600", color: C.text },
  groupCount: { fontSize: 12, color: C.textSub, marginTop: 1 },
  groupTotal: { fontSize: 15, fontWeight: "700", color: C.text },
  settlePill: {
    backgroundColor: C.blueSoft,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  settlePillText: { fontSize: 12, fontWeight: "700", color: C.blue },

  // Transaction rows (inside a group)
  txRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: C.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.cardBorder,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginTop: 8,
    marginLeft: 12,
  },
  txLeft: { flex: 1, paddingRight: 12 },
  txMerchant: { fontSize: 14, fontWeight: "600", color: C.text },
  txMeta: { fontSize: 12, color: C.textSub, marginTop: 2 },
  txRight: { alignItems: "flex-end", gap: 5 },
  txAmount: { fontSize: 15, fontWeight: "700", color: C.text },
  editPill: {
    backgroundColor: C.blueSoft,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  editPillText: { fontSize: 11, fontWeight: "700", color: C.blue },

  // Payment history
  statusPill: {
    alignSelf: "flex-start",
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginBottom: 12,
  },
  statusPillOver: { backgroundColor: C.redSoft, borderColor: C.redBorder },
  statusPillText: { fontSize: 12, fontWeight: "700" },
  payRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: C.greenSoft,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.greenBorder,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 8,
  },
  payRowLeft: { flexDirection: "row", alignItems: "center", gap: 10, flexShrink: 1 },
  payCheck: { fontSize: 14, fontWeight: "800", color: C.green },
  payMerchant: { fontSize: 14, fontWeight: "600", color: C.text },
  payMeta: { fontSize: 12, color: C.textSub, marginTop: 2 },
  payAmount: { fontSize: 15, fontWeight: "700", color: C.greenDeep },

  // Empty state
  emptyState: {
    backgroundColor: C.card,
    borderRadius: 14,
    padding: 28,
    alignItems: "center",
    borderWidth: 1,
    borderColor: C.cardBorder,
  },
  emptyIcon: { fontSize: 32, marginBottom: 8 },
  emptyText: { fontSize: 15, fontWeight: "600", color: C.text, marginBottom: 4 },
  emptySub: { fontSize: 13, color: C.textSub },

  // FAB
  fab: {
    position: "absolute", bottom: 36, right: 24,
    width: 56, height: 56, borderRadius: 28,
    backgroundColor: C.blue,
    justifyContent: "center", alignItems: "center",
    shadowColor: C.blue, shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15, shadowRadius: 10, elevation: 4,
  },
  fabText: { color: "#FFF", fontSize: 28, fontWeight: "300", lineHeight: 32 },
});
