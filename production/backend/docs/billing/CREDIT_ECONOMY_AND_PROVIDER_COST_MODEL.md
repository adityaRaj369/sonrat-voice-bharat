# Sonrat Credit Economy and Provider Cost Model

Status: launch design baseline  
Version: 1.0  
Effective design date: 2026-11-18  
Owners: Product, Finance, Platform Engineering  
Review cadence: monthly and before every price, provider, model, or entitlement change

Implementation status (2026-11-18):

- Versioned plan and voice-rate catalogue implemented.
- Immutable organization credit ledger, expiring lots, live call reservations,
  final rated usage, and cached balances implemented.
- Cashfree recurring-plan grants and one-time top-up grants are signature-checked
  and idempotent.
- Calls reserve two minutes before media starts, extend the hold every 15 seconds,
  and settle exact connected seconds at the terminal call transition.
- Existing organizations default to `MONITOR`; enforcement begins only after a
  successful paid grant or an explicit audited platform-admin grant.
- Platform Admin free grants and VoiceLink client-wallet threshold reconciliation
  are implemented. Reseller-wallet recharge remains an alerted treasury action
  until VoiceLink contractually supplies a machine-to-machine recharge API.

## 1. Purpose

This document is the source of truth for Sonrat subscriptions, customer credits,
provider costs, provisioning costs, telephony treasury management, and usage
rating. Code and UI must reference versioned database configuration; values in
this document are the approved launch baseline, not constants to scatter through
application code.

Any change to Gemini models, VoiceLink rates, Cloud Run sizing, database plans,
Cashfree fees, subscription prices, credit rates, included numbers, or included
channels requires:

1. A new rate-card or plan version with an effective date.
2. An update to this document.
3. Margin simulation for every active plan.
4. Automated regression tests for grants, metering, renewals, and reconciliation.
5. A migration policy that does not silently reprice historical usage.

## 2. Commercial principles

- Customer credits are Sonrat usage units, not money, provider wallet balance,
  stored value, or a withdrawable asset.
- Ten credits represent one rupee of standard Sonrat usage value at launch.
- Usage rates are stable and customer-facing. Sonrat privately absorbs and
  monitors variation in Gemini, GCP, database, and carrier costs.
- Subscription revenue pays for included recurring assets such as the base DID,
  included channels, support, dashboard access, and platform availability.
- Usage credits pay for variable consumption such as connected call time.
- Additional DIDs and channels are recurring add-ons, not ordinary call credits.
- A provider transaction is never treated as successful until it is read back
  and reconciled.
- All money uses integer minor units. All credits use integer units. Provider
  quantities use database decimals. JavaScript floating-point values must not
  be used for financial balances.

## 3. Four balances that must remain separate

### 3.1 Cashfree payment state

Cashfree records customer authorization and payment. A verified, idempotent
Cashfree webhook activates a subscription, creates a payment record, and grants
the correct Sonrat credit lot exactly once.

### 3.2 Sonrat organization credit balance

This is the customer-visible balance used for Sonrat services. It consists of
subscription, top-up, promotional, refund, and administrator-grant credit lots.
It is the only balance shown as `available / purchased credits` in Sonrat.

### 3.3 VoiceLink reseller wallet

This is Sonrat's provider treasury. VoiceLink debits it for provider purchases,
renewals, allocations, and prepaid calling according to the reseller agreement.
It must never be displayed to customer organizations.

The documented API can read the reseller wallet and transfer balance between the
reseller and owned client accounts. Public documentation does not establish a
safe server-to-server reseller-wallet recharge API. Until VoiceLink contractually
confirms one, Sonrat must refill the reseller wallet through the approved
provider payment/credit process and automate monitoring, alerts, and runbooks.

### 3.4 VoiceLink client wallet

This is a provider-side safety and attribution balance for one organization. It
is not equal to the organization's Sonrat credits. Sonrat allocates only a bounded
telephony buffer from its reseller wallet. The documented client wallet endpoint
creates a reseller debit and matching client credit. New VoiceLink APIs also
support client wallet debit and balance reallocation.

## 4. Launch cost assumptions

All values are reviewed monthly. Use actual invoices and provider responses as
the final source for reconciliation.

| Component | Launch assumption |
| --- | ---: |
| Gemini Live audio input | USD 0.005/minute |
| Gemini Live audio output | USD 0.018/minute |
| FX planning rate | INR 95/USD |
| Gemini planning reserve | INR 2.19/connected minute |
| VoiceLink inbound | INR 0.25/connected minute |
| VoiceLink outbound | INR 0.50/connected minute |
| VoiceLink PAYG channel | INR 99/channel/month |
| VoiceLink unlimited channel | INR 999/channel/month |
| VoiceLink DID | INR 299/DID/month |
| GCP, Neon, Redis, storage, logging reserve | INR 0.50/connected minute initially |
| Cashfree fee reserve | 2.31% of payment (1.95% plus GST on fee) |
| Support/refund/failure reserve | 5% of direct provider cost |

Conservative variable-cost planning values:

- Inbound: INR 3.10 per connected minute.
- Outbound: INR 3.40 per connected minute.

These are planning floors, not customer prices.

## 5. Customer credit rate card v1

`10 credits = INR 1 of standard Sonrat usage value`.

| Metric | Customer rate |
| --- | ---: |
| Connected inbound call | 65 credits/minute |
| Connected outbound call | 70 credits/minute |
| Metering interval | 15 seconds while active |
| Final rating granularity | Exact connected second |
| Final rounding | Round total call charge up to 1 credit |
| Ringing/unanswered call | 0 credits unless provider confirms a charge |
| Base call recording retention | Included at launch |
| Ticket/order/CRM tools during call | Included at launch |
| WhatsApp | Separate rate card after Meta conversation pricing is confirmed |

At the planning floors, this targets approximately 51-52% variable gross margin.
Plan-level margin is calculated after included DID/channel, payment, and fixed
platform costs and should remain at or above 50% at launch, targeting 55-60%.

## 6. Subscription plans v1

Prices exclude GST.

| Plan | Monthly price | Credits | Channels | DIDs | Approx. inbound minutes |
| --- | ---: | ---: | ---: | ---: | ---: |
| Launch | INR 2,999 | 20,000 | 1 | 1 | 307 |
| Growth | INR 9,999 | 75,000 | 3 | 1 | 1,153 |
| Business | INR 24,999 | 180,000 | 10 | 2 | 2,769 |
| Enterprise | Contract | Contract | Contract | Contract | Contract |

Included DIDs and channels are recurring subscription entitlements. Their cost
is not deducted from the usage-credit balance.

Top-up packs grant ten credits per rupee with no launch bonus:

| Payment | Credits |
| --- | ---: |
| INR 500 | 5,000 |
| INR 1,000 | 10,000 |
| INR 5,000 | 50,000 |
| INR 10,000 | 100,000 |
| INR 25,000 | 250,000 |

Do not introduce volume bonuses before at least 30 days of reconciled production
cost data.

## 7. Number, channel, wallet, and routing automation

### 7.1 New paid organization state machine

1. `PLAN_SELECTED`
2. Cashfree checkout created with organization, plan version, amount, and an
   idempotency key.
3. `PAYMENT_PENDING`
4. Verified Cashfree webhook records payment exactly once.
5. `PAYMENT_AUTHORIZED`
6. Subscription entitlements and Sonrat credit lot are granted atomically.
7. KYC is completed and verified for that organization.
8. Sonrat creates or reconciles the organization-owned VoiceLink client.
9. A global capacity lock reserves entitled channels from Sonrat's warm pool.
10. If the pool is short, a capped VoiceLink channel order is quoted, checked,
    confirmed, persisted, and read back.
11. A DID is selected, locked, quoted, confirmed, persisted, and assigned only
    to that organization's VoiceLink client.
12. A bounded client-wallet buffer is allocated from the reseller wallet.
13. Organization-specific WebSocket bot, webhook, DID route, callbacks, and
    schedules are configured.
14. Readiness verifies KYC, DID ownership, channel allocation, wallet threshold,
    routing, callback authentication, and voice-runtime reachability.
15. `ACTIVE` is set only after all checks pass.

A payment must never mark calling ready by itself. If a provider operation fails,
the workflow resumes from the persisted step and must not purchase a duplicate
DID, channel, or wallet allocation.

### 7.2 Client-wallet buffer policy

Do not transfer all customer credits into VoiceLink. Sonrat credits must also
cover Gemini and infrastructure.

Initial launch policy:

- Launch: target INR 250 client telephony buffer.
- Growth: target INR 750 client telephony buffer.
- Business: target INR 2,000 client telephony buffer.
- Enterprise: contract-based rolling buffer.
- Refill at 25% of target.
- Refill only when Sonrat credits and subscription remain valid.
- Cap each automatic transfer and daily aggregate transfer.
- Use a unique operation key for every transfer.
- Read back client and reseller balances after every transfer.
- Stop new outbound calls when provider wallet safety thresholds are breached.

The exact buffer is a provider treasury control and does not alter customer
credits. Customer usage is charged from Sonrat's immutable credit ledger.

### 7.3 Reseller-wallet treasury policy

The platform must continuously calculate:

- current reseller wallet balance;
- total client wallet balances;
- seven-day variable telephony forecast;
- 30-day DID and channel renewal forecast;
- pending DID/channel purchase orders;
- required safety reserve;
- days until depletion.

Launch thresholds:

- Warning: projected balance below 14 days of cost.
- Critical: projected balance below 7 days of cost.
- Provisioning blocked: insufficient funds for quoted purchase plus safety
  reserve.
- Outbound admission blocked: balance approaches the provider hard threshold.
- Existing inbound calls receive a controlled grace policy when legally and
  commercially permitted.

Automatic client allocation is supported when the reseller wallet has funds.
Automatic reseller-wallet recharge is enabled only after VoiceLink supplies and
contractually approves a machine-to-machine recharge mechanism. UI automation or
stored payment credentials must not be used as a substitute.

### 7.4 Renewals

- Persist provider purchase IDs for DIDs and channels.
- Forecast renewals at 30, 14, 7, 3, and 1 day.
- Reserve Sonrat treasury funds before provider renewal.
- Use VoiceLink renewal summary before confirmation.
- Confirm atomically and read back new expiry dates.
- VoiceLink states that renewals retry after sufficient wallet balance is added
  during the grace period; Sonrat still reconciles the final result.
- Never allow provider auto-renewal without a Sonrat budget owner, plan
  entitlement, and spending cap.

## 8. VoiceLink capacity economics

PAYG-to-unlimited break-even before discounts:

- Inbound: 999 / 0.25 = 3,996 minutes per channel/month.
- Outbound: 999 / 0.50 = 1,998 minutes per channel/month.

The capacity controller should recommend a provider-plan change when a channel's
forecast utilization crosses the relevant threshold. It must not silently move
commercial plans without platform approval.

Channel entitlement is concurrent calls, not total monthly calls and not Cloud
Run instances. Sonrat must keep a small warm channel pool, allocate/reclaim it by
subscription, and buy more only within configured channel and INR caps.

## 9. Required financial records

### Customer credit accounting

- `CreditAccount`: cached available/reserved/lifetime balances.
- `CreditLot`: subscription, top-up, promotion, refund, or admin grant with
  expiry and remaining amount.
- `CreditLedgerEntry`: immutable grant, reserve, capture, release, expiry,
  refund, chargeback, and adjustment entries.
- `CreditReservation`: active-call holds and expiration.
- `UsageEvent`: raw Gemini, VoiceLink, WhatsApp, storage, or platform metric.
- `RatedUsage`: rate-card version, quantity, formula, credits, and reconciliation
  state.
- `RateCardVersion`: immutable effective-dated customer prices.
- `PlanVersion`: immutable price, credits, DIDs, channels, features, and term.

### Provider treasury accounting

- Provider reseller wallet snapshots.
- Provider client wallet ledger.
- DID and channel purchase orders.
- DID and channel renewal liabilities.
- Provider call charge/CDR records.
- Reconciliation and incident records.

Customer credit entries and provider treasury entries are linked for analysis,
but they are never the same ledger.

## 10. Live call admission and charging

1. Verify active subscription, routing readiness, channel capacity, provider
   treasury state, and Sonrat credits.
2. Reserve two minutes of Sonrat credits.
3. Reserve one channel for the call.
4. On connection, meter every 15 seconds.
5. Extend the credit reservation before it is consumed.
6. On disconnect, rate exact connected seconds once.
7. Capture final credits and release the unused hold.
8. Release the channel.
9. Reconcile against Gemini usage metadata and VoiceLink CDR/charge.

Use `organization_id + call_id + rate_card_version` as the unique final charge
key. Retries and carrier reconnects cannot double-charge.

## 11. Platform Admin requirements

Platform administrators can:

- assign a subscription without payment;
- grant one-time or recurring free credits;
- set grant expiry and reason;
- add or remove recurring DID/channel add-ons;
- allocate/reclaim provider channels within policy;
- initiate controlled client-wallet allocation/debit/reallocation;
- view provider and customer balances separately;
- view revenue, direct cost, margin, and forecast per organization;
- review/approve purchases above automatic caps;
- suspend/resume usage;
- refund or reverse through immutable ledger entries;
- run reconciliation and repair affected provisioning steps.

An admin grant has source `ADMIN_GRANT`, revenue zero, actor, reason, ticket
reference, timestamps, and before/after data. It must not fabricate a Cashfree
payment. Grants above 100,000 credits require a second platform-admin approval.

## 12. Customer UI requirements

Top navigation displays:

`Available credits / credits granted this period` plus a progress indicator.

The adjacent `Purchase` button opens a keyboard-accessible modal or drawer with:

- current plan and renewal date;
- included and used channels/DIDs;
- subscription upgrades/downgrades;
- top-up packs;
- estimated inbound/outbound minutes;
- GST and payment summary;
- Cashfree checkout;
- payment, invoice, credit-lot, and usage history.

Do not use a hover-only purchase interface because it is inaccessible on touch
devices and unreliable for a payment flow.

## 13. Reconciliation and alerts

Real time:

- credit reservation/capture;
- channel admission;
- provider wallet threshold;
- duplicate webhook protection;
- low-credit notification.

Daily:

- Sonrat calls versus VoiceLink CDRs and charges;
- client wallet allocations versus VoiceLink balances;
- reseller wallet delta versus purchases, renewals, allocations, and calls;
- Gemini usage metadata versus call sessions;
- Cashfree payments versus granted credit lots;
- cached balance versus immutable credit ledger.

Monthly:

- GCP Billing Export allocation;
- Neon, Redis, storage, logging, and monitoring invoices;
- Cashfree settlement fees;
- DID/channel recurring liabilities;
- per-plan and per-organization gross margin;
- recommended future rate-card changes.

## 14. Implementation order

1. Approve plan v1, rate card v1, margin floor, and treasury limits.
2. Add immutable credit, lot, reservation, usage, rated-usage, rate-card, and
   plan-version schema.
3. Connect verified Cashfree events to exactly-once subscription and credit
   grants.
4. Implement call admission, reservation, per-second rating, capture, and
   release.
5. Connect subscription entitlements to existing VoiceLink channel automation.
6. Add DID purchase/assignment and renewal records to the persisted provisioning
   state machine.
7. Add bounded VoiceLink client-wallet buffer allocation and reallocation.
8. Add reseller treasury forecasting, alerts, caps, and approval workflow.
9. Add organization credit display, purchase flow, history, and warnings.
10. Add Platform Admin grants, overrides, provider controls, margin reporting,
    and dual approval.
11. Add reconciliation workers and incident workflows.
12. Test payment retries, duplicate webhooks, concurrent calls, insufficient
    credits, insufficient provider wallet, partial provider success, renewal,
    refund, chargeback, downgrade, cancellation, and recovery.
13. Run QA with synthetic money/provider adapters, then controlled production
    payments and calls.
14. Launch behind organization allowlists and spend caps before general release.

## 15. Launch blockers

- Confirm actual VoiceLink reseller contract rates, currency, billing mode, and
  taxes; public website rates are provisional planning values.
- Confirm VoiceLink reseller-wallet funding mechanism and whether a supported
  machine-to-machine recharge API exists for this account.
- Confirm Meta WhatsApp category pricing before assigning WhatsApp credit rates.
- Configure GCP Billing Export and provider invoice ingestion.
- Define GST invoicing, refund, chargeback, credit expiry, and terms with an
  Indian accountant/legal adviser.
- Run at least one full lifecycle: Cashfree payment -> credit grant -> KYC ->
  client -> channel -> DID -> wallet buffer -> routing -> inbound/outbound call
  -> credit deduction -> provider reconciliation -> renewal.

## 16. Evidence and references

- Gemini API pricing: https://ai.google.dev/gemini-api/docs/pricing/
- Google Cloud Run pricing: https://cloud.google.com/run/pricing
- Cashfree payment gateway pricing: https://www.cashfree.com/payment-gateway-charges/
- VoiceLink public pricing: https://voicelink.co.in/
- VoiceLink September 2026 wallet and API release notes:
  https://voicelink.co.in/2026/10/13/voicelink-september-2026-updates-enhancements/
- Local VoiceLink API contract:
  `docs/integrations/voicelink/LLM_API_CONTEXT.md`
- Local end-to-end provider blueprint:
  `docs/integrations/voicelink/END_TO_END_PROVISIONING_BLUEPRINT.md`

