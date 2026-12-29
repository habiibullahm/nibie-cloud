# Runbook: SumoPod payments

What to check and what to do when a customer paid by QRIS but nothing happened on our side. Setting up or switching
the gateway is in [billing-go-live.md](billing-go-live.md); the code is `src/modules/billing` and
`src/http/sumopod-callback.ts`.

A payment reaches us only through SumoPod's webhook (`POST /api/v1/billing/sumopod/webhook`). There is no API we
can ask for a payment's status, and SumoPod does not retry a failed delivery on its own: it marks it failed and
waits for someone to press **Resend**. So a webhook that never arrived, or that we refused, means the customer was
charged and got nothing until an operator acts. Facts in this file were read from the SumoPod dashboard on
2026-11-20.

## Where to look

### Customer email release and reconciliation

1. Verify the previous backend image and database dump before rollout. Apply additive migrations
   with the normal deploy pipeline. Check RLS on `CustomerNotification` and `EmailTemplate`.
   A rollback restores the previous image and leaves the tables, claims and audit trail intact.
2. In **Pengaturan → Email**, use an admin MFA session. The HTML must contain exactly one
   `{{ .Content }}` for protected deadlines and action links. Preview uses synthetic data.
   Review the subject, Indonesian copy and destination before saving with a reason.
3. Use the approved founder mailbox alone for SMTP acceptance. On the authorized host, run
   `pnpm tsx scripts/notify-availability.ts --founder-test` with the approved address injected
   as `FOUNDER_EMAIL`. Confirm the message in that inbox separately. Stop if either check fails.
4. Verify the live build, scheduler headroom, checkout availability and pending reservations.
   Run `pnpm tsx scripts/notify-availability.ts --dry-run` with the existing production environment
   and exclusions in `AVAILABILITY_SUPPRESS_EMAILS`. Check prior offers and trial reminders.
   Only use `--send` for the authorized cohort after acceptance. Never bypass capacity or reset
   campaign claims to increase the mailing count. Do not rerun `--send` as a deduplication check:
   claims block the same recipient from being mailed twice, but they do not reduce the free-slot
   headroom used for later recipients, so a repeat run can invite another batch of free owners
   while headroom remains. Verify the resulting SENT rows and distinct `dedupeKey`/recipient counts
   instead.
5. Check the billing maintenance job. PENDING is queued, SENDING is claimed, SENT records SMTP
   acceptance for the new outbox, and FAILED needs review. Legacy trial and billing records only
   prove a claim. Reconcile `accepted_unconfirmed`, `CAMPAIGN_CLAIMED` and `CAMPAIGN_UNKNOWN`
   with provider records before any manual action. Campaign claims are outside automatic retries.
   Ordinary stale SENDING claims recover after ten minutes, up to twelve attempts. A crash between
   acceptance and recording the result can still cause repeat delivery. Never infer inbox delivery
   from an SMTP message ID. On an incident, halt the campaign and preserve all claims.

### Payment sources

- **SumoPod dashboard** (`sumopod.com/dashboard/managed-payment`): sign in with the **Nibie Cloud** SumoPod account and
  pick **Live**. NibieRouter takes its payments through a separate SumoPod account (orders `SR-...`); its tabs look
  the same, so check the order prefixes before acting.
  - **Payments** tab: every invoice with order id, amount, fee, net, status (Pending, Completed, Expired).
  - **Webhooks** tab: every delivery with event type, payment reference, status (Success or Failed), attempts,
    our HTTP answer, and the **Resend** button.
  - **Settings** tab: API Key, Webhook (URL, signing secret, token), Redirect URLs, Fee Settings.
- **Admin panel**: Langganan & pembayaran (hosting invoices) and the customer page (wallet and its top-ups).
- **Backend log** on the VPS:
  `docker compose --env-file /etc/hermes-cloud/backend.env -f /opt/hermes-cloud/deploy/compose.prod.yaml logs backend | grep <order id>`

Order ids tell what was paid: `nc-...` is a hosting invoice, `nw-...` a wallet top-up. The SumoPod "reference" on
the Webhooks tab is SumoPod's `payment_id`, the same value our admin panel shows as the payment reference.

## Daily check (2 minutes)

1. SumoPod, Live, **Webhooks** tab: any row whose status is not **Success** → open it, press **Resend**, and check
   that the new attempt answers `200`.
2. SumoPod **Payments** tab, filter **Today**: every **Completed** `nc-` order must be `PAID` in the admin panel, and
   every Completed `nw-` order must be a credited top-up on that customer's wallet. If not, go to playbook A.

## After a deploy or an outage

Write down when the backend was down. In the Webhooks tab, resend every failed delivery from that window, then do
the daily check.

## Playbook A: "I paid but nothing happened"

1. Find the order in the SumoPod **Payments** tab (by time and amount, or the order id the customer sees). It must
   be **Completed**. If it is Pending or Expired, the customer has not paid that invoice.
2. Open the **Webhooks** tab and find the `payment.completed` row with the same reference.
   - **No row**: SumoPod never sent it. Ask SumoPod support to send it.
   - **Failed**: press **Resend**.
     - Answer `400`: our check of the signature or token refused it. Compare the Webhook settings with the
       backend's `SUMOPOD_WEBHOOK_SECRET`, `SUMOPOD_WEBHOOK_TOKEN` and `SUMOPOD_ENV` (Live goes with
       `production`). Fix the env, recreate the backend (see billing-go-live.md, step 3), resend again.
     - Answer `404`: the backend runs without the SumoPod variables.
     - Answer `5xx` or a timeout: the backend is down or slow; fix that, then resend.
   - **Success with `200`**: go to playbook B.
3. A resend of a delivery we already applied is harmless: it is recorded once and answered `duplicate`.
4. A resend works for old payments too. SumoPod signs every resend again with a fresh `svix-timestamp`, so our
   5-minute window (`src/modules/billing/svix.ts`) does not block it. This was verified on 2026-11-20 by resending,
   14 minutes after payment, a top-up that had already been applied: each resend answered `200`, the outcome was
   `duplicate`, and the wallet was credited once.

## Playbook B: SumoPod shows Success, but nothing was credited

Read the backend log for the order id. Every accepted webhook writes `sumopod webhook processed` with its `outcome`
and `merchantOrderId` (a refused one, answered `400`, writes nothing):

| `outcome` | Meaning | Action |
| --- | --- | --- |
| `activated` / `topped_up` | Applied. | Check the instance or wallet again; activation runs right after the answer, and the billing tick repairs a stopped one within minutes. |
| `amount_mismatch` | The amount differs from our invoice. Also logged as an error. Nothing was credited. | Check Fee Settings: "Charge fee to customer" must be OFF. Settle the customer by hand (refund, or for `nw-` a wallet adjust). |
| `unknown_order` | No invoice with that order id here. Also logged as a warning. | The webhook came from another project or mode (for example NibieRouter's `SR-` orders, or Sandbox). Fix the webhook URL in that project. |
| `paid_after_end` | Paid after the subscription had ended. Also logged as an error. | Refund by hand, or reinstate the customer. |
| `already_paid` / `duplicate` | A second delivery for an invoice already paid. | Nothing. |
| `failed` / `ignored_failure` | `payment.failed` (invoice becomes FAILED) or `payment.expired` (EXPIRED). `ignored_failure`: the invoice was already expired, failed or paid here, or it was SumoPod's `payment.test`. | Nothing; the customer did not pay that invoice. |
| `ignored_event` | An event type or status we do not know. Logged as a warning with the event type and status. Nothing was changed. | Tell the developer: SumoPod has added something new. |

## Playbook C: the webhook cannot be resent

- **Wallet top-up (`nw-`)**: first make sure in the Webhooks tab that the delivery is final and no retry is pending.
  Then credit the amount with the admin wallet adjust and put the order id in the reason. **Never resend that
  webhook afterwards**: the top-up row is still unpaid on our side, so a late delivery would credit it a second time.
- **Hosting invoice (`nc-`)**: there is no admin action that marks an invoice paid. Escalate to the developer.

## Playbook D: free trial questions

Setup and rules: [setup.md](setup.md), "Free trial". The admin Instance page shows the events `trial.ended` and `trial.retention_elapsed`.

| Customer says | Answer and action |
| --- | --- |
| "My free instance stopped." | The 14 day trial ended. The data is kept for 14 more days. Choosing a paid plan on the instance's billing page restarts the same instance with its data. |
| "I paid and it is still stopped." | Check the payment with playbook A or B. A verified upgrade starts the instance on the next billing tick at the latest (`applyPlanChange`). If the payment is `paid_after_end` or the log says "upgrade paid for a deleted instance", the data is gone: refund by hand. |
| "I deleted my free instance and cannot create a new one." | `free_trial_used`: one trial per account, also after deleting. They can buy a paid plan. Never reset `freeTrialUsedAt` without the owner's decision. |
| "I want more time." | Only the owner decides. The end date of one instance can be moved in the database (`Instance.trialEndsAt`, a later time); a stopped instance must then also be started from the operator API. |
| "I got no reminder email." | Check the owner address and that mail is configured (backend log "mail is not configured"). Notices are retried every tick until sent; the stop and the deletion never wait for them. |

## Settings that must not change

- Fee Settings, **Charge fee to customer: OFF**. Our webhook check expects `amount` to equal the invoice price; with
  the fee added on top every payment becomes `amount_mismatch`.
- Webhook URL, signing secret and token, and Redirect URLs are set separately for Sandbox and Live. After rolling a
  secret or the API key in SumoPod, update the backend env and recreate it in the same sitting.
- Invoices expire after `INVOICE_EXPIRY_MINUTES` (default 360, 6 hours), sent to SumoPod as `expires_in_hours`, so an old QR
  cannot be paid after the customer opened a new invoice.

## Open questions for SumoPod

- How long after the payment can a delivery still be resent?
- Is there an API to read one payment's status, so we could check missed webhooks without the dashboard?
