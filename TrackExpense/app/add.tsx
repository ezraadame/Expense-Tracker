import { ALL_CARDS, CardId, CATEGORIES, Category, useExpenses } from "@/context/expenses";
import { C } from "@/constants/colors";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  Alert,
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

export default function AddTransaction() {
  const {
    transactions,
    ready,
    addTransaction,
    updateTransaction,
    deleteTransaction,
    suggestCardForMerchant,
  } = useExpenses();
  const { id: editId } = useLocalSearchParams<{ id?: string }>();
  const isEditing = !!editId;
  const editingTx = isEditing ? transactions.find((t) => t.id === editId) : undefined;

  const [amount, setAmount] = useState("");
  const [merchant, setMerchant] = useState("");
  const [category, setCategory] = useState<Category | null>(null);
  const [card, setCard] = useState<CardId | null>(null);
  const [cardTouched, setCardTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  const merchantRef = useRef<TextInput>(null);

  // Fill the form once the transaction being edited has loaded from storage.
  useEffect(() => {
    if (!isEditing || hydrated || !editingTx) return;
    setAmount(String(editingTx.amount));
    setMerchant(editingTx.merchant);
    setCategory(editingTx.category ?? null);
    setCard(editingTx.card ?? "unassigned");
    setCardTouched(true); // don't let auto-suggest override the loaded value
    setHydrated(true);
  }, [isEditing, editingTx, hydrated]);

  // If editing but the transaction can't be found once data has finished
  // loading (e.g. it was deleted, or all data was reset), bail back out.
  useEffect(() => {
    if (isEditing && ready && !editingTx && !hydrated) {
      Alert.alert("Not found", "This transaction couldn't be found.");
      router.back();
    }
  }, [isEditing, ready, editingTx, hydrated]);

  // Auto-fill the card based on the last time this merchant was logged,
  // unless the user has already picked a card themselves this session.
  useEffect(() => {
    if (cardTouched) return;
    const suggested = suggestCardForMerchant(merchant);
    if (suggested) setCard(suggested);
  }, [merchant, cardTouched, suggestCardForMerchant]);

  function handleCardSelect(id: CardId) {
    setCard(id);
    setCardTouched(true);
  }

  async function handleSave() {
    const parsed = parseFloat(amount.replace(/[^0-9.]/g, ""));
    if (!parsed || parsed <= 0) {
      Alert.alert("Enter an amount", "Please enter a valid dollar amount.");
      return;
    }
    if (!merchant.trim()) {
      Alert.alert("Enter a merchant", "Who did you spend this at?");
      return;
    }
    if (!card) {
      Alert.alert("Select a card", "Choose which card this went on, or pick Unassigned.");
      return;
    }

    setSaving(true);
    if (isEditing && editingTx) {
      await updateTransaction(editingTx.id, {
        merchant: merchant.trim(),
        category: category ?? undefined,
        card,
        amount: parsed,
      });
    } else {
      await addTransaction({
        merchant: merchant.trim(),
        category: category ?? undefined,
        card,
        amount: parsed,
        date: new Date().toISOString(),
      });
    }
    setSaving(false);
    router.back();
  }

  function handleDelete() {
    if (!editingTx) return;
    Alert.alert(
      "Delete Transaction",
      `Delete this $${editingTx.amount.toFixed(2)} charge at ${editingTx.merchant}? This can't be undone.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            setDeleting(true);
            await deleteTransaction(editingTx.id);
            setDeleting(false);
            router.back();
          },
        },
      ]
    );
  }

  function handleAmountChange(text: string) {
    // Only allow numbers and one decimal point
    const cleaned = text.replace(/[^0-9.]/g, "");
    const parts = cleaned.split(".");
    if (parts.length > 2) return;
    if (parts[1]?.length > 2) return;
    setAmount(cleaned);
  }

  return (
    <SafeAreaView style={s.safe} edges={["top"]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          style={s.scroll}
          contentContainerStyle={s.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Header */}
          <View style={s.header}>
            <TouchableOpacity onPress={() => router.back()} style={s.backBtn}>
              <Text style={s.backText}>← Back</Text>
            </TouchableOpacity>
            <Text style={s.title}>{isEditing ? "Edit Transaction" : "Log Transaction"}</Text>
          </View>

          {/* Amount */}
          <View style={s.amountContainer}>
            <Text style={s.currencySymbol}>$</Text>
            <TextInput
              style={s.amountInput}
              value={amount}
              onChangeText={handleAmountChange}
              placeholder="0.00"
              placeholderTextColor="rgba(15, 23, 42, 0.25)"
              keyboardType="decimal-pad"
              returnKeyType="next"
              onSubmitEditing={() => merchantRef.current?.focus()}
              autoFocus
            />
          </View>

          {/* Merchant */}
          <View style={s.field}>
            <Text style={s.fieldLabel}>Merchant</Text>
            <TextInput
              ref={merchantRef}
              style={s.input}
              value={merchant}
              onChangeText={setMerchant}
              placeholder="Merchant name"
              placeholderTextColor={C.textSub}
              returnKeyType="done"
              autoCapitalize="words"
            />
          </View>

          {/* Card */}
          <View style={s.field}>
            <Text style={s.fieldLabel}>Card</Text>
            <View style={s.categoryGrid}>
              {ALL_CARDS.map((c) => {
                const selected = card === c.id;
                return (
                  <TouchableOpacity
                    key={c.id}
                    style={[
                      s.cardChip,
                      selected && { backgroundColor: c.color + "30", borderColor: c.color },
                    ]}
                    onPress={() => handleCardSelect(c.id)}
                    activeOpacity={0.7}
                  >
                    <View style={[s.cardDot, { backgroundColor: c.color }]} />
                    <Text style={[s.catLabel, selected && { color: c.color, fontWeight: "600" }]}>
                      {c.shortLabel}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            {!cardTouched && card && (
              <Text style={s.cardHint}>
                💡 Auto-filled from last time — tap another card to change it
              </Text>
            )}
          </View>

          {/* Category */}
          <View style={s.field}>
            <Text style={s.fieldLabel}>Category <Text style={s.optional}>(optional)</Text></Text>
            <View style={s.categoryGrid}>
              {CATEGORIES.map((cat) => {
                const selected = category === cat.label;
                return (
                  <TouchableOpacity
                    key={cat.label}
                    style={[s.catChip, selected && s.catChipSelected]}
                    onPress={() => setCategory(cat.label)}
                    activeOpacity={0.7}
                  >
                    <Text style={s.catIcon}>{cat.icon}</Text>
                    <Text style={[s.catLabel, selected && s.catLabelSelected]}>
                      {cat.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Save */}
          <TouchableOpacity
            style={[s.saveBtn, (saving || deleting) && s.saveBtnDisabled]}
            onPress={handleSave}
            disabled={saving || deleting}
            activeOpacity={0.85}
          >
            <Text style={s.saveBtnText}>
              {saving ? "Saving…" : isEditing ? "Save Changes" : "Add to Unpaid"}
            </Text>
          </TouchableOpacity>

          {/* Delete — only when editing an existing transaction */}
          {isEditing && (
            <TouchableOpacity
              style={[s.deleteBtn, (saving || deleting) && s.saveBtnDisabled]}
              onPress={handleDelete}
              disabled={saving || deleting}
              activeOpacity={0.7}
            >
              <Text style={s.deleteBtnText}>
                {deleting ? "Deleting…" : "Delete Transaction"}
              </Text>
            </TouchableOpacity>
          )}

          <View style={{ height: 40 }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  scroll: { flex: 1 },
  content: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 40 },

  // Header
  header: { marginBottom: 32 },
  backBtn: { marginBottom: 16 },
  backText: { fontSize: 15, color: C.blueBright, fontWeight: "500" },
  title: { fontSize: 28, fontWeight: "800", color: C.text, letterSpacing: -0.5 },

  // Amount
  amountContainer: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 36,
    borderBottomWidth: 1,
    borderBottomColor: C.cardBorder,
    paddingBottom: 16,
  },
  currencySymbol: {
    fontSize: 40,
    fontWeight: "300",
    color: C.textSub,
    marginRight: 4,
    lineHeight: 56,
  },
  amountInput: {
    flex: 1,
    fontSize: 56,
    fontWeight: "800",
    color: C.text,
    letterSpacing: -2,
    padding: 0,
  },

  // Fields
  field: { marginBottom: 24 },
  fieldLabel: { fontSize: 13, color: C.textSub, fontWeight: "500", marginBottom: 10, letterSpacing: 0.3, textTransform: "uppercase" },
  optional: { color: C.textSub, fontWeight: "400", textTransform: "none" },
  input: {
    backgroundColor: C.inputBg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.inputBorder,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    color: C.text,
  },

  // Category grid
  categoryGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  catChip: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: C.card,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: C.cardBorder,
    gap: 6,
  },
  catChipSelected: {
    backgroundColor: C.blue + "30",
    borderColor: C.blue,
  },
  catIcon: { fontSize: 16 },
  catLabel: { fontSize: 13, color: C.textSub, fontWeight: "500" },
  catLabelSelected: { color: C.blueBright, fontWeight: "600" },

  // Card chips
  cardChip: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: C.card,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: C.cardBorder,
    gap: 8,
  },
  cardDot: { width: 8, height: 8, borderRadius: 4 },
  cardHint: { fontSize: 12, color: C.textSub, marginTop: 8 },

  // Save button
  saveBtn: {
    backgroundColor: C.blue,
    borderRadius: 16,
    paddingVertical: 16,
    alignItems: "center",
    marginTop: 8,
    shadowColor: C.blue,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 3,
  },
  saveBtnDisabled: { opacity: 0.6 },
  saveBtnText: { fontSize: 16, fontWeight: "700", color: "#FFF" },

  // Delete button
  deleteBtn: {
    borderRadius: 16,
    paddingVertical: 16,
    alignItems: "center",
    marginTop: 12,
  },
  deleteBtnText: { fontSize: 15, fontWeight: "700", color: C.red },
});
