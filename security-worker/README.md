# KeySort Security Relay & Vietnam VietQR Auto-Checkout

Cloudflare Worker (free tier) that:
1. Detects visitor country (`CF-IPCountry`):
   - **Vietnam (`VN`)**: creates dynamic **VietQR MB Bank (`89718092006` — `NGUYEN DAI PHUC`, `100.000đ`)** orders with unique code `KSXXXXXX`.
   - **International**: routes to **Gumroad `$19` lifetime** (`https://phucster80.gumroad.com/l/keysort-pro`).
2. Receives **SePay / Casso** bank transfer webhook (`POST /webhook/sepay`), verifies `amount >= 100000` & order code `KSXXXXXX`, automatically generates a **`KS-VN-XXXX-XXXX-XXXX`** key (max 3 devices), saves it in **Cloudflare KV**, and emails the buyer if Resend is configured.
3. Verifies **both** `KS-VN-*` keys (from KV) and Gumroad keys (relayed securely) via `POST /verify`, with device/country/IP change alerts and signed one-click Approve/Revoke links.

## Deploy in 5 Minutes

```bash
cd security-worker
npx wrangler login
npx wrangler kv namespace create KEYSORT_KV
# Paste the returned KV id into wrangler.toml

npx wrangler secret put GUMROAD_PRODUCT_ID      # R4vA7qx_VM5y6OVsXb0gBA==
npx wrangler secret put SIGNING_SECRET          # random 32+ chars
npx wrangler secret put SEPAY_WEBHOOK_SECRET    # optional: copy from SePay webhook settings
npx wrangler secret put RESEND_API_KEY          # optional: from resend.com
npx wrangler secret put ALERT_FROM_EMAIL        # optional: e.g. security@yourdomain.com

npx wrangler deploy
```

## Connect SePay (Auto-Approve MB Bank 100k)
1. Sign up on **sepay.vn** and link MB Bank account **`89718092006`** (`NGUYEN DAI PHUC`).
2. Create a Webhook pointing to: `https://<your-worker>.workers.dev/webhook/sepay`
3. Set API Key authentication header matching `SEPAY_WEBHOOK_SECRET`.
4. Paste `https://<your-worker>.workers.dev` into `WORKER_URL` in `landing/index.html`.
5. In KeySort desktop (`⚙ Account, API & Security`), paste `https://<your-worker>.workers.dev/verify` into **Relay API URL** so desktop verifies both `KS-VN-*` and Gumroad keys.
