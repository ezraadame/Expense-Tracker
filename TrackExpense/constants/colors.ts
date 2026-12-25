// Shared light-theme palette. The app always renders light, regardless of
// the device's system appearance setting (see app.json's userInterfaceStyle).
//
// Semantics (bank-app conventions — there is deliberately NO orange here):
//   blue*   → brand / primary actions / trustworthy chrome
//   green*  → positive, settled, paid, "on track"
//   red*    → over budget, genuinely concerning states
//   text*   → neutral slate for ordinary copy and plain (non-flagged) amounts
export const C = {
  bg: "#F8FAFC",
  card: "#FFFFFF",
  cardBorder: "rgba(15, 23, 42, 0.08)",

  // Brand / primary
  blue: "#2563EB",
  blueBright: "#1D4ED8",
  blueDeep: "#1E3A8A",
  blueSoft: "#EFF6FF",

  // Neutral text
  text: "#0F172A",
  textSub: "#64748B",
  textMuted: "#94A3B8",

  // Inputs & tracks
  inputBg: "#F1F5F9",
  inputBorder: "rgba(15, 23, 42, 0.12)",
  track: "#E2E8F0",

  // Positive / settled
  green: "#059669",
  greenDeep: "#047857",
  greenSoft: "#ECFDF5",
  greenBorder: "rgba(5, 150, 105, 0.25)",

  // Negative / over budget
  red: "#DC2626",
  redDeep: "#B91C1C",
  redSoft: "#FEF2F2",
  redBorder: "rgba(220, 38, 38, 0.25)",
};
