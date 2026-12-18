import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { createContext, useContext, useEffect, useRef, useState } from "react";

export type Transaction = {
  id: string;
  name: string;
  amount: number;
  date: string;
  source?: "manual" | "wallet" | "chase_csv";
  externalId?: string;
};

export type PaymentRecord = {
  id: string;
  date: string;
  total: number;
  transactions: Transaction[];
  appliedToBudget: boolean;
};

export type BudgetCycle = {
  id: string;
  budgetAmount: number;
  startDate: string;
  endDate?: string;
  cycleSpent: number;
};

export type CaptureOutcome = "added" | "duplicate" | "invalid";

export type CaptureLogEntry = {
  id: string;
  at: string;
  rawUrl: string | null;
  params: Record<string, string>;
  merchant: string | null;
  amount: number | null;
  outcome: CaptureOutcome;
  reason: string;
};

export type ImportItem = { name: string; amount: number; date: string; externalId: string };

const CAPTURE_LOG_MAX = 30;

type ContextType = {
  captureLog: CaptureLogEntry[];
  logCapture: (entry: Omit<CaptureLogEntry, "id" | "at">) => Promise<void>;
  clearCaptureLog: () => Promise<void>;
  transactions: Transaction[];
  history: PaymentRecord[];
  cycle: BudgetCycle | null;
  cycleHistory: BudgetCycle[];
  total: number;
  loaded: boolean;
  addTransaction: (name: string, amount: number) => Promise<void>;
  captureTransaction: (name: string, amount: number) => Promise<"added" | "duplicate">;
  importTransactions: (items: ImportItem[]) => Promise<{ added: number; duplicates: number }>;
  editTransaction: (id: string, name: string, amount: number) => Promise<void>;
  deleteTransaction: (id: string) => Promise<void>;
  payAll: (applyToBudget: boolean) => Promise<void>;
  startCycle: (amount: number) => Promise<void>;
  endCycle: () => Promise<void>;
};

const ExpensesContext = createContext<ContextType>(null!);

export function ExpensesProvider({ children }: { children: React.ReactNode }) {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [history, setHistory] = useState<PaymentRecord[]>([]);
  const [cycle, setCycle] = useState<BudgetCycle | null>(null);
  const [cycleHistory, setCycleHistory] = useState<BudgetCycle[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [captureLog, setCaptureLog] = useState<CaptureLogEntry[]>([]);
  // Source of truth for the log between renders; only usable once the initial load finished.
  const logRef = useRef<CaptureLogEntry[]>([]);
  const readyResolve = useRef<() => void>(() => {});
  const ready = useRef<Promise<void>>(new Promise<void>((r) => { readyResolve.current = r; }));
  const logWrite = useRef<Promise<void>>(Promise.resolve());
  // Latest committed data for importTransactions (which awaits the initial load and must not use stale closures).
  const txRef = useRef<Transaction[]>([]);
  const historyRef = useRef<PaymentRecord[]>([]);
  const importLock = useRef<Promise<unknown>>(Promise.resolve());
  if (loaded) {
    txRef.current = transactions;
    historyRef.current = history;
  }

  useEffect(() => {
    (async () => {
      try {
        const [txRaw, histRaw, cycleRaw, cycleHistRaw, logRaw] = await Promise.all([
          AsyncStorage.getItem("transactions"),
          AsyncStorage.getItem("history"),
          AsyncStorage.getItem("cycle"),
          AsyncStorage.getItem("cycleHistory"),
          AsyncStorage.getItem("captureLog"),
        ]);
        if (txRaw) {
          const parsed = JSON.parse(txRaw);
          txRef.current = parsed;
          setTransactions(parsed);
        }
        if (histRaw) {
          const parsed = JSON.parse(histRaw);
          historyRef.current = parsed;
          setHistory(parsed);
        }
        if (cycleRaw) setCycle(JSON.parse(cycleRaw));
        if (cycleHistRaw) setCycleHistory(JSON.parse(cycleHistRaw));
        if (logRaw) {
          const parsed = JSON.parse(logRaw);
          if (Array.isArray(parsed)) {
            logRef.current = parsed.slice(0, CAPTURE_LOG_MAX);
            setCaptureLog(logRef.current);
          }
        }
      } catch {}
      setLoaded(true);
      readyResolve.current();
    })();
  }, []);

  // Record every visit to /capture. Waits for the initial load so stored data is never overwritten,
  // and serializes writes so concurrent calls cannot clobber each other.
  async function logCapture(entry: Omit<CaptureLogEntry, "id" | "at">) {
    await ready.current;
    const now = Date.now();
    const full: CaptureLogEntry = {
      ...entry,
      id: `${now}-${Math.random().toString(36).slice(2, 8)}`,
      at: new Date(now).toISOString(),
    };
    logRef.current = [full, ...logRef.current].slice(0, CAPTURE_LOG_MAX);
    const snapshot = logRef.current;
    setCaptureLog(snapshot);
    logWrite.current = logWrite.current
      .catch(() => {})
      .then(() => AsyncStorage.setItem("captureLog", JSON.stringify(snapshot)));
    try {
      await logWrite.current;
    } catch {}
  }

  async function clearCaptureLog() {
    await ready.current;
    logRef.current = [];
    setCaptureLog([]);
    logWrite.current = logWrite.current.catch(() => {}).then(() => AsyncStorage.removeItem("captureLog"));
    try {
      await logWrite.current;
    } catch {}
  }

  async function addTransaction(name: string, amount: number) {
    const tx: Transaction = {
      id: Date.now().toString(),
      name,
      amount,
      date: new Date().toISOString(),
    };
    const updated = [tx, ...transactions];
    setTransactions(updated);
    await AsyncStorage.setItem("transactions", JSON.stringify(updated));
  }

  // Auto-captured (Apple Wallet) transactions. Skips a repeat of the same
  // merchant + amount within 2 minutes, since Shortcuts can fire twice.
  async function captureTransaction(name: string, amount: number) {
    if (!loaded) return "duplicate" as const;
    const now = Date.now();
    const dup = transactions.some(
      (t) =>
        t.source === "wallet" &&
        t.name === name &&
        t.amount === amount &&
        now - new Date(t.date).getTime() < 2 * 60 * 1000
    );
    if (dup) return "duplicate" as const;
    const tx: Transaction = {
      id: now.toString(),
      name,
      amount,
      date: new Date(now).toISOString(),
      source: "wallet",
    };
    const updated = [tx, ...transactions];
    setTransactions(updated);
    await AsyncStorage.setItem("transactions", JSON.stringify(updated));
    return "added" as const;
  }

  // Bulk import (Chase CSV). Waits for the initial load, skips anything whose externalId is already in
  // the unpaid list or in paid history, and performs a single write of the merged list (newest first).
  function importTransactions(items: ImportItem[]): Promise<{ added: number; duplicates: number }> {
    const run = async () => {
      await ready.current;
      const existing = txRef.current;
      const known = new Set<string>();
      for (const t of existing) if (t.externalId) known.add(t.externalId);
      for (const rec of historyRef.current) {
        for (const t of rec.transactions ?? []) if (t.externalId) known.add(t.externalId);
      }
      const now = Date.now();
      const fresh: Transaction[] = [];
      let duplicates = 0;
      items.forEach((it, i) => {
        if (!it.externalId || !Number.isFinite(it.amount) || Number.isNaN(new Date(it.date).getTime())) return;
        if (known.has(it.externalId)) {
          duplicates++;
          return;
        }
        known.add(it.externalId);
        fresh.push({
          id: `imp-${now}-${i}-${Math.random().toString(36).slice(2, 7)}`,
          name: it.name,
          amount: it.amount,
          date: it.date,
          source: "chase_csv",
          externalId: it.externalId,
        });
      });
      if (fresh.length === 0) return { added: 0, duplicates };
      const time = (t: Transaction) => {
        const v = new Date(t.date).getTime();
        return Number.isNaN(v) ? 0 : v;
      };
      const merged = [...fresh, ...existing].sort((a, b) => time(b) - time(a));
      // Persist first so a failed write throws and in-memory state never gets ahead of storage.
      await AsyncStorage.setItem("transactions", JSON.stringify(merged));
      txRef.current = merged;
      setTransactions(merged);
      return { added: fresh.length, duplicates };
    };
    // Serialize imports so two overlapping calls cannot both read the same base list.
    const result = importLock.current.catch(() => {}).then(run);
    importLock.current = result;
    return result;
  }

  async function editTransaction(id: string, name: string, amount: number) {
    const updated = transactions.map((tx) =>
      tx.id === id ? { ...tx, name, amount } : tx
    );
    setTransactions(updated);
    await AsyncStorage.setItem("transactions", JSON.stringify(updated));
  }

  async function deleteTransaction(id: string) {
    const updated = transactions.filter((tx) => tx.id !== id);
    setTransactions(updated);
    await AsyncStorage.setItem("transactions", JSON.stringify(updated));
  }

  async function payAll(applyToBudget: boolean) {
    if (transactions.length === 0) return;
    const paymentTotal = transactions.reduce((s, t) => s + t.amount, 0);

    const record: PaymentRecord = {
      id: Date.now().toString(),
      date: new Date().toISOString(),
      total: paymentTotal,
      transactions: [...transactions],
      appliedToBudget: applyToBudget && cycle !== null,
    };
    const updatedHistory = [record, ...history];
    setHistory(updatedHistory);
    setTransactions([]);

    let updatedCycle = cycle;
    if (applyToBudget && cycle) {
      updatedCycle = { ...cycle, cycleSpent: cycle.cycleSpent + paymentTotal };
      setCycle(updatedCycle);
    }

    await Promise.all([
      AsyncStorage.removeItem("transactions"),
      AsyncStorage.setItem("history", JSON.stringify(updatedHistory)),
      updatedCycle !== cycle
        ? AsyncStorage.setItem("cycle", JSON.stringify(updatedCycle))
        : Promise.resolve(),
    ]);
  }

  async function startCycle(amount: number) {
    const newCycle: BudgetCycle = {
      id: Date.now().toString(),
      budgetAmount: amount,
      startDate: new Date().toISOString(),
      cycleSpent: 0,
    };
    setCycle(newCycle);
    await AsyncStorage.setItem("cycle", JSON.stringify(newCycle));
  }

  async function endCycle() {
    if (!cycle) return;
    const closed: BudgetCycle = { ...cycle, endDate: new Date().toISOString() };
    const updatedCycleHistory = [closed, ...cycleHistory];
    setCycleHistory(updatedCycleHistory);
    setCycle(null);
    await Promise.all([
      AsyncStorage.removeItem("cycle"),
      AsyncStorage.setItem("cycleHistory", JSON.stringify(updatedCycleHistory)),
    ]);
  }

  const total = transactions.reduce((s, t) => s + t.amount, 0);

  return (
    <ExpensesContext.Provider
      value={{
        captureLog,
        logCapture,
        clearCaptureLog,
        transactions,
        history,
        cycle,
        cycleHistory,
        total,
        loaded,
        addTransaction,
        captureTransaction,
        importTransactions,
        editTransaction,
        deleteTransaction,
        payAll,
        startCycle,
        endCycle,
      }}
    >
      {children}
    </ExpensesContext.Provider>
  );
}

export const useExpenses = () => useContext(ExpensesContext);
