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

export type CardId = "freedom-unlimited" | "sapphire-preferred" | "prime-visa";

// Colors are chosen to stay legible as text/icons on the app's light
// background, not just as decorative tints.
export const CARDS: { id: CardId; label: string; shortLabel: string; color: string }[] = [
  { id: "freedom-unlimited", label: "Chase Freedom Unlimited", shortLabel: "Freedom Unlimited", color: "#2563EB" },
  { id: "sapphire-preferred", label: "Chase Sapphire Preferred", shortLabel: "Sapphire Preferred", color: "#4F46E5" },
  { id: "prime-visa", label: "Chase Prime Visa", shortLabel: "Prime Visa", color: "#B45309" },
];

export function getCard(id?: CardId) {
  return CARDS.find((c) => c.id === id);
}

// Transactions logged before card-tagging existed (or never tagged) fall back
// to this label in the UI instead of crashing or disappearing.
export const UNASSIGNED_CARD = {
  label: "Unassigned",
  shortLabel: "Unassigned",
  color: "#475569",
};

export type Transaction = {
  id: string;
  merchant: string;
  category: Category;
  // Optional for backward compatibility with transactions logged before
  // card-tagging was added.
  card?: CardId;
  amount: number;
  date: string; // ISO string
  paid: boolean;
  note?: string;
};

export type Payment = {
  id: string;
  card?: CardId;
  amount: number;
  date: string;
};

export type CardBalance = {
  id: CardId;
  label: string;
  shortLabel: string;
  color: string;
  unpaid: number;
  monthSpent: number;
};

type ContextType = {
  transactions: Transaction[];
  payments: Payment[];
  budget: number;
  setBudget: (amount: number) => Promise<void>;
  unpaidBalance: number;
  monthlySpent: number;
  todaySpent: number;
  cardBalances: CardBalance[];
  unassignedUnpaid: number;
  addTransaction: (t: Omit<Transaction, "id" | "paid">) => Promise<void>;
  payCard: (card: CardId) => Promise<void>;
  suggestCardForMerchant: (merchant: string) => CardId | undefined;
};

const ExpensesContext = createContext<ContextType>(null!);

const DEFAULT_BUDGET = 500;

export function ExpensesProvider({ children }: { children: React.ReactNode }) {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [budget, setBudgetState] = useState<number>(DEFAULT_BUDGET);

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
        if (budgetRaw) setBudgetState(JSON.parse(budgetRaw));
      } catch {}
    })();
  }, []);

  async function setBudget(amount: number) {
    setBudgetState(amount);
    await AsyncStorage.setItem("budget", JSON.stringify(amount));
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

  // Looks at prior transactions for the most recent exact (case/whitespace
  // insensitive) merchant match and returns the card used that time, so the
  // "Add Transaction" screen can auto-fill the card without any bank sync.
  function suggestCardForMerchant(merchant: string): CardId | undefined {
    const norm = merchant.trim().toLowerCase();
    if (!norm) return undefined;
    // transactions is newest-first, so the first match is the most recent use.
    const match = transactions.find(
      (t) => t.card && t.merchant.trim().toLowerCase() === norm
    );
    return match?.card;
  }

  async function payCard(card: CardId) {
    const now = new Date().toISOString();
    const unpaid = transactions.filter((t) => !t.paid && t.card === card);
    const total = unpaid.reduce((s, t) => s + t.amount, 0);
    if (total === 0) return;

    const updatedTxs = transactions.map((t) =>
      t.card === card && !t.paid ? { ...t, paid: true } : t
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

  const unpaidBalance = transactions
    .filter((t) => !t.paid)
    .reduce((s, t) => s + t.amount, 0);

  const unassignedUnpaid = transactions
    .filter((t) => !t.paid && !t.card)
    .reduce((s, t) => s + t.amount, 0);

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
  const monthlySpent = transactions
    .filter((t) => t.date >= monthStart)
    .reduce((s, t) => s + t.amount, 0);

  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
  const todaySpent = transactions
    .filter((t) => t.date >= todayStart)
    .reduce((s, t) => s + t.amount, 0);

  const cardBalances: CardBalance[] = CARDS.map((c) => {
    const cardTxs = transactions.filter((t) => t.card === c.id);
    const unpaid = cardTxs
      .filter((t) => !t.paid)
      .reduce((s, t) => s + t.amount, 0);
    const monthSpent = cardTxs
      .filter((t) => t.date >= monthStart)
      .reduce((s, t) => s + t.amount, 0);
    return { ...c, unpaid, monthSpent };
  });

  return (
    <ExpensesContext.Provider
      value={{
        transactions,
        payments,
        budget,
        setBudget,
        unpaidBalance,
        monthlySpent,
        todaySpent,
        cardBalances,
        unassignedUnpaid,
        addTransaction,
        payCard,
        suggestCardForMerchant,
      }}
    >
      {children}
    </ExpensesContext.Provider>
  );
}

export const useExpenses = () => useContext(ExpensesContext);
