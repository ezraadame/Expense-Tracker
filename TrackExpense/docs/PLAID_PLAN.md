# Plaid + Supabase Integration Plan (TrackExpense)

Status: DRAFT for approval. No code written yet. Security is the top priority.
Date: 2026-12-18

## Goal
Pull Chase credit card transactions into TrackExpense automatically and read-only, with no manual entry.

## Security principles (non-negotiable)
1. **Read-only.** Request only Plaid's `transactions` product. Never Auth, Transfer, or Payment Initiation. No token or key can move money.
2. **No bank credentials** ever touch the app or backend. Login happens inside Plaid Link / Chase.
3. **Secrets live only in Supabase secrets.** Never in the repo, app bundle, chat, or logs.
4. **Plaid access token never reaches the phone.** Stored server-side, encrypted at rest (Supabase Vault), in a table with RLS enabled and no client policies.
5. **Every function requires a signed-in user.** The anon key is public by design; the JWT check is the real gate. User identity comes from the verified token, never from request parameters.
6. **Least data.** Store merchant, amount, date, and Plaid transaction id only. No account or routing numbers.
7. **Sandbox first.** Production keys only after sandbox passes all security tests.
8. **Kill switch.** "Unlink bank" revokes the token at Plaid and deletes the stored row.

## Architecture
App (Plaid Link) -> Supabase Edge Functions -> Plaid API
- `plaid-link-token`: creates a link token for the signed-in user.
- `plaid-exchange`: swaps the public token for an access token, stores it encrypted.
- `plaid-sync`: calls `/transactions/sync`, returns only new transactions (id, name, amount, date) to the app.
- `plaid-unlink`: calls `/item/remove`, deletes the stored token.
- (Optional later) `plaid-webhook`: verifies Plaid's signature, triggers a sync.

App side: sign-in screen (Sign in with Apple), "Connect Chase" screen, sync on app open, merge through existing `importTransactions` with `externalId = plaid:<transaction_id>` and `source: 'plaid'`. Replace the `lib/supabase.ts` stub.

## Phases
**Phase 0 – Your setup (see checklist below).**
**Phase 1 – Backend (sandbox).** Supabase schema + RLS, Vault, edge functions, JWT verification, rate limits, input validation.
**Phase 2 – Security tests.** Automated tests: no login, expired token, forged/other-user id, malformed input, all must be refused. Confirm the token table is unreadable with the anon key. Run `/security-review`.
**Phase 3 – App.** Auth, Connect screen, sync, unlink, tests. Sandbox end-to-end with Plaid's fake bank.
**Phase 4 – Native build.** Plaid Link SDK is a native module, so this needs a new EAS iOS build + TestFlight (not OTA).
**Phase 5 – Production.** After Plaid approves production access: swap to production keys in Supabase secrets, link real Chase, verify, then rotate any keys used during testing.

## YOUR CHECKLIST (things only you can do)

### A. Lock down your accounts first (do before anything else)
- [ ] Turn on 2FA for: Supabase, Plaid, GitHub, Expo/EAS, Apple ID, Google (if used).
- [ ] Use a unique password from a password manager for each.

### B. Supabase
- [ ] Create a Supabase account and a **new project** (name it e.g. `trackexpense`). Choose a region near you.
- [ ] Save the **database password** in your password manager. Do not share it with me.
- [ ] Send me (OK to share in chat): the **Project URL** and the **anon/public key**. Do NOT send the `service_role` key.
- [ ] Enable Sign in with Apple as an auth provider (needs Apple Developer details, see D). I'll tell you the exact fields when we get there.

### C. Plaid
- [ ] Log in to your Plaid dashboard and get your **Sandbox secret** and **client_id**.
- [ ] Put them into Supabase yourself: Project Settings -> Edge Functions -> Secrets, as `PLAID_CLIENT_ID`, `PLAID_SECRET`, `PLAID_ENV=sandbox`. **Do not paste them to me.**
- [ ] Start the **production access request** now (it can take time): complete the company/app profile and use-case questionnaire. Chase requires OAuth registration. Plaid will ask for a privacy policy URL and redirect URI (see D).
- [ ] Check Plaid's current pricing for production use before committing.

### D. Things I need decisions or info on
- [ ] **Do you own a domain?** Chase OAuth on iOS needs Universal Links, which need a domain you control. If not, buying a cheap one is likely required. Tell me yes/no.
- [ ] **Privacy policy:** I'll draft one for you to review; you'll need somewhere to host it (can be a simple page on your domain or GitHub Pages).
- [ ] **Apple Developer:** confirm your paid Apple Developer account is active (you already ship to TestFlight). Sign in with Apple needs a Services ID and key created in the Apple Developer portal; I'll walk you through it.
- [ ] **Single user or multi-user?** Is this only for you, or will others use it? (Affects Plaid production approval and whether I recommend an independent security review.)
- [ ] **On-device storage:** do you want transactions moved from AsyncStorage to iOS Keychain/encrypted storage? (Recommended: yes.)

### E. Later (I'll prompt you)
- [ ] Approve this plan.
- [ ] Run the new EAS iOS build and TestFlight submit (or approve me running it).
- [ ] Link your real Chase account inside Plaid Link yourself (I never see credentials).
- [ ] After go-live: rotate sandbox keys, confirm "Unlink bank" works, and check Chase Security Center shows only Plaid with the expected access.

## What I will do
- Write and test the backend and app code per the phases above.
- Never ask for secrets in chat; never commit secrets; add secret scanning and `.gitignore` checks.
- Report test results honestly, including failures.
- Not commit anything without your say-so.

## Known limits
- If your Supabase, Plaid, GitHub, Expo, or Apple account is taken over, an attacker could read transaction history (but not move money). 2FA mitigates this.
- Plaid production approval and pricing are outside my control.
- For anyone beyond yourself, get an independent security review.
