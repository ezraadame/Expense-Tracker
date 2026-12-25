import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { createContext, useContext, useEffect, useState } from "react";

export type Category =
  | "Groceries"
  | "Dining"
  | "Transport"
  | "Entertainment"
  | "Shopping"
  | "Health"
  | "Other";

export const CATEGORIES: { label: Category; icon: string }[] = [
  { label: "Groceries", icon: "🛒" },
  { label: "Dining", icon: "🍽️" },
  { label: "Transport", icon: "⛽" },
  { label: "Entertainment", icon: "🎬" },
  { label: "Shopping", icon: "🛍️" },
  { label: "Health", icon: "💊" },
  { label: "Other", icon: "📦" },
];

// "unassigned" is an explicit, selectable, stored value — NOT the absence of a
// value. Legacy transactions saved before card-tagging existed still have
// `card: undefined`; normalizeCard() folds those into "unassigned" so nothing
// is double-counted or dropped.
export type CardId =
  | "freedom-unlimited"
  | "sapphire-preferred"
  | "prime-visa"
  | "unassigned";

export type CardInfo = {
  id: CardId;
  label: string;
  shortLabel: string;
  color: string;
};

// Colors stay legible as text/icons on the app's light background, not just as
// decorative tints. No orange anywhere (see constants/colors.ts).
export const CARDS: CardInfo[] = [
  { id: "freedom-unlimited", label: "Chase Freedom Unlimited", shortLabel: "Freedom Unlimited", color: "#2563EB" },
  { id: "sapphire-preferred", label: "Chase Sapphire Preferred", shortLabel: "Sapphire Preferred", color: "#4F46E5" },
  { id: "prime-visa", label: "Chase Prime Visa", shortLabel: "Prime Visa", color: "#0891B2" },
];

// A real, first-class choice — rendered alongside the three cards everywhere.
export const UNASSIGNED_CARD: CardInfo = {
  id: "unassigned",
  label: "Unassigned",
  shortLabel: "Unassigned",
  color: "#64748B",
};

// Every selectable/groupable bucket, in display order.
export const ALL_CARDS: CardInfo[] = [...CARDS, UNASSIGNED_CARD];

/** Folds legacy `undefined` card tags into the explicit "unassigned" bucket. */
export function normalizeCard(card?: CardId): CardId {
  return card ?? "unassigned";
}

export function getCard(id?: CardId): CardInfo | undefined {
  return ALL_CARDS.find((c) => c.id === id);
}

/** Always returns something renderable — legacy/untagged resolves to Unassigned. */
export function getCardInfo(id?: CardId): CardInfo {
  return getCard(normalizeCard(id)) ?? UNASSIGNED_CARD;
}

export type Transaction = {
  id: string;
  merchant: string;
  // Optional: the Add screen no longer requires a category.
  category?: Category;
  // Optional only for backward compatibility with transactions logged before
  // card-tagging existed. New transactions always store an explicit CardId
  // (possibly "unassigned").
  card?: CardId;
  amount: number;
  date: string; // ISO string
  paid: boolean;
  // Retained on the type for stored data compatibility; no longer collected or
  // rendered anywhere in the UI.
  note?: string;
};

export type Payment = {
  id: string;
  card?: CardId;
  amount: number;
  date: string;
};

export type CardBalance = CardInfo & {
  unpaid: number;
  monthSpent: number;
};

type ContextType = {
  transactions: Transaction[];
  payments: Payment[];
  /** null when the user has no budget set (fresh install, or they removed it). */
  budget: number | null;
  setBudget: (amount: number) => Promise<void>;
  clearBudget: () => Promise<void>;
  resetAllData: () => Promise<void>;
  unpaidBalance: number;
  monthlySpent: number;
  todaySpent: number;
  /** 0..1, and always 0 when no budget is set (never NaN/Infinity). */
  budgetPct: number;
  /** false when no budget is set. */
  budgetOver: boolean;
  /** 0 when no budget is set. */
  budgetRemaining: number;
  /** 0 when no budget is set or not over. */
  budgetOverAmount: number;
  /** The three real Chase cards. */
  cardBalances: CardBalance[];
  /** The Unassigned bucket, shaped exactly like a card balance. */
  unassignedBalance: CardBalance;
  /** cardBalances + unassignedBalance — every groupable bucket, in order. */
  groupBalances: CardBalance[];
  unassignedUnpaid: number;
  unpaidTransactions: Transaction[];
  /** True once the initial AsyncStorage load has finished (success or not). */
  ready: boolean;
  addTransaction: (t: Omit<Transaction, "id" | "paid">) => Promise<void>;
  updateTransaction: (
    id: string,
    updates: Partial<Omit<Transaction, "id" | "paid" | "date">>
  ) => Promise<void>;
  deleteTransaction: (id: string) => Promise<void>;
  payCard: (card: CardId) => Promise<void>;
  suggestCardForMerchant: (merchant: string) => CardId | undefined;
};

const ExpensesContext = createContext<ContextType>(null!);

export function ExpensesProvider({ children }: { children: React.ReactNode }) {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  // No budget until the user sets one — the dashboard shows a "Set a Budget"
  // invite rather than a misleading $0 / broken progress bar.
  const [budget, setBudgetState] = useState<number | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const [txRaw, pyRaw, budgetRaw] = await Promise.all([
          AsyncStorage.getItem("transactions"),
          AsyncStorage.getItem("payments"),
          AsyncStorage.getItem("budget"),
        ]);
        if (txRaw) setTransactions(JSON.parse(txRaw));
        if (pyRaw) setPayments(JSON.parse(pyRaw));
        if (budgetRaw) {
          const parsed = JSON.parse(budgetRaw);
          setBudgetState(
            typeof parsed === "number" && parsed > 0 ? parsed : null
          );
        }
      } catch {} finally {
        setReady(true);
      }
    })();
  }, []);

  async function setBudget(amount: number) {
    setBudgetState(amount);
    await AsyncStorage.setItem("budget", JSON.stringify(amount));
  }

  async function clearBudget() {
    setBudgetState(null);
    await AsyncStorage.removeItem("budget");
  }

  // Wipes everything — transactions, payments, and the budget — back to a
  // fresh-install state. Used to clear out test data from this screen.
  async function resetAllData() {
    setTransactions([]);
    setPayments([]);
    setBudgetState(null);
    await AsyncStorage.multiRemove(["transactions", "payments", "budget"]);
  }

  async function persist(txs: Transaction[], pays: Payment[]) {
    await Promise.all([
      AsyncStorage.setItem("transactions", JSON.stringify(txs)),
      AsyncStorage.setItem("payments", JSON.stringify(pays)),
    ]);
  }

  async function addTransaction(t: Omit<Transaction, "id" | "paid">) {
    const tx: Transaction = { ...t, id: Date.now().toString(), paid: false };
    const updated = [tx, ...transactions];
    setTransactions(updated);
    await persist(updated, payments);
  }

  // Edits an existing transaction's details in place — doesn't touch its
  // original date or paid status, just corrects merchant/amount/category/card.
  async function updateTransaction(
    id: string,
    updates: Partial<Omit<Transaction, "id" | "paid" | "date">>
  ) {
    const updated = transactions.map((t) =>
      t.id === id ? { ...t, ...updates } : t
    );
    setTransactions(updated);
    await persist(updated, payments);
  }

  // Permanently removes a transaction. Only meaningful for unpaid ones in
  // practice (a paid transaction's amount already lives in a Payment record,
  // so deleting it afterward doesn't touch any settled total).
  async function deleteTransaction(id: string) {
    const updated = transactions.filter((t) => t.id !== id);
    setTransactions(updated);
    await persist(updated, payments);
  }

  // Looks at prior transactions for the most recent exact (case/whitespace
  // insensitive) merchant match and returns the bucket used that time — which
  // may legitimately be "unassigned" — so the "Add Transaction" screen can
  // auto-fill the choice without any bank sync.
  function suggestCardForMerchant(merchant: string): CardId | undefined {
    const norm = merchant.trim().toLowerCase();
    if (!norm) return undefined;
    // transactions is newest-first, so the first match is the most recent use.
    const match = transactions.find(
      (t) => t.merchant.trim().toLowerCase() === norm
    );
    return match ? normalizeCard(match.card) : undefined;
  }

  async function payCard(card: CardId) {
    const now = new Date().toISOString();
    const isTarget = (t: Transaction) => normalizeCard(t.card) === card;
    const total = transactions
      .filter((t) => !t.paid && isTarget(t))
      .reduce((s, t) => s + t.amount, 0);
    if (total === 0) return;

    const updatedTxs = transactions.map((t) =>
      !t.paid && isTarget(t) ? { ...t, paid: true } : t
    );
    const newPayment: Payment = {
      id: Date.now().toString(),
      card,
      amount: total,
      date: now,
    };
    const updatedPays = [newPayment, ...payments];
    setTransactions(updatedTxs);
    setPayments(updatedPays);
    await persist(updatedTxs, updatedPays);
  }

  const unpaidTransactions = transactions.filter((t) => !t.paid);

  const unpaidBalance = unpaidTransactions.reduce((s, t) => s + t.amount, 0);

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
  const monthlySpent = transactions
    .filter((t) => t.date >= monthStart)
    .reduce((s, t) => s + t.amount, 0);

  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
  const todaySpent = transactions
    .filter((t) => t.date >= todayStart)
    .reduce((s, t) => s + t.amount, 0);

  // Budget is tracked against the total unpaid balance, not calendar-month
  // spending — the user wants a flexible, manually-managed figure for now
  // rather than a monthly-cycle budget (that's a possible future feature).
  const budgetPct =
    budget && budget > 0 ? Math.min(unpaidBalance / budget, 1) : 0;
  const budgetOver = budget !== null && budget > 0 && unpaidBalance > budget;
  const budgetRemaining =
    budget && budget > 0 ? Math.max(budget - unpaidBalance, 0) : 0;
  const budgetOverAmount = budget !== null ? Math.max(unpaidBalance - budget, 0) : 0;

  function balanceFor(info: CardInfo): CardBalance {
    const cardTxs = transactions.filter(
      (t) => normalizeCard(t.card) === info.id
    );
    return {
      ...info,
      unpaid: cardTxs.filter((t) => !t.paid).reduce((s, t) => s + t.amount, 0),
      monthSpent: cardTxs
        .filter((t) => t.date >= monthStart)
        .reduce((s, t) => s + t.amount, 0),
    };
  }

  const cardBalances: CardBalance[] = CARDS.map(balanceFor);
  const unassignedBalance: CardBalance = balanceFor(UNASSIGNED_CARD);
  const groupBalances: CardBalance[] = [...cardBalances, unassignedBalance];
  const unassignedUnpaid = unassignedBalance.unpaid;

  return (
    <ExpensesContext.Provider
      value={{
        transactions,
        payments,
        budget,
        setBudget,
        clearBudget,
        resetAllData,
        unpaidBalance,
        monthlySpent,
        todaySpent,
        budgetPct,
        budgetOver,
        budgetRemaining,
        budgetOverAmount,
        cardBalances,
        unassignedBalance,
        groupBalances,
        unassignedUnpaid,
        unpaidTransactions,
        ready,
        addTransaction,
        updateTransaction,
        deleteTransaction,
        payCard,
        suggestCardForMerchant,
      }}
    >
      {children}
    </ExpensesContext.Provider>
  );
}

export const useExpenses = () => useContext(ExpensesContext);
