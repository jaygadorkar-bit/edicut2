# Nicky checkout setup

EdiCut checkout prices Nicky requests in USD. Nicky directs the payer to the EdiCut receiving profile, where the payer selects an available asset and network. The EdiCut profile’s Nicky routes determine where those payments land.

Choose **Pay with Crypto** to see Cryptomus and Nicky. An order stays with the provider that reserved its payment request. For a local walkthrough of either option, open `/checkout/short-form-video-editing?step=payment&demo=1` and use the simulation button. Both demo choices work without gateway credentials or a payment.

Before enabling checkout:

1. Apply `packages/db/drizzle/0042_nicky_payment_requests.sql` to the target database. Existing checkout works while this migration is pending.
2. Create an API key in Nicky Settings → API. Keep the key in a secret manager; do not commit it or paste it into chat.
3. Add these runtime values:
   - `NICKY_API_KEY` — Worker secret.
   - `NICKY_WEBHOOK_TOKEN` — Worker secret; use a random token of at least 32 characters. Generate one locally with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`.
   - `NICKY_RECEIVER_SHORT_ID` — the verified EdiCut Nicky profile short ID.
   - `APP_URL` — a publicly reachable HTTPS origin. Nicky cannot deliver webhooks to localhost.
4. Check Nicky Billing before accepting live orders. Nicky deducts its usage fee in NCK; current Nicky account balance and applicable rebate rules determine whether transactions can be processed.

The application registers its payment status webhook when it creates the first request. A callback triggers an authenticated read of the matching Nicky request. EdiCut records payment when Nicky reports `Finished`, the remaining balance is zero, and the saved order reference, request IDs, asset, and USD amount all match. The customer can also select **Check payment status** on checkout if the webhook is delayed. If Nicky confirms settlement but EdiCut cannot record it, the webhook returns an error and the order needs reconciliation.

At checkout, customers must consent before EdiCut sends their profile name and email to Nicky for payment identification. Nicky email notifications are disabled for these requests; EdiCut emails the saved payment link instead. Existing Cryptomus orders continue through their original invoices.

The migration and runtime credentials are separate setup steps. No production migration, secret change, account funding, or deployment should be performed as part of local code changes.
