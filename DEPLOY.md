# Deploying to Railway

This gets your gateway online with a public HTTPS URL + managed Postgres.
Pick **one** of the two paths below.

---

## Before you start

1. Create an account at https://railway.app (sign in with GitHub is easiest).
2. Generate a strong admin token and keep it somewhere safe:

   ```bash
   openssl rand -hex 32
   ```

---

## Path A — Deploy from GitHub (recommended, auto-deploys on every push)

1. Put this project on GitHub:
   ```bash
   cd /Users/debajyotipanda/Desktop/api-gateway
   git init && git add . && git commit -m "API gateway"
   # create an empty repo on github.com, then:
   git remote add origin https://github.com/<you>/api-gateway.git
   git push -u origin main
   ```
2. In Railway: **New Project → Deploy from GitHub repo →** pick the repo.
   Railway detects the `Dockerfile` and builds it.
3. **Add Postgres:** in the project, click **New → Database → Add PostgreSQL**.
4. Set variables (next section), then Railway deploys automatically.

## Path B — Deploy from this folder with the Railway CLI (no GitHub needed)

```bash
npm i -g @railway/cli      # install the CLI
railway login              # opens your browser to authenticate
railway init               # creates a new project
railway add --database postgres   # adds managed Postgres
railway up                 # uploads this folder, builds the Dockerfile, deploys
```

> Tip: run `railway login` yourself in this chat by typing `! railway login`.

---

## Set environment variables (both paths)

In the Railway dashboard → your **gateway service** → **Variables**, add:

| Variable | Value |
|----------|-------|
| `ADMIN_TOKEN` | the strong token you generated |
| `ENCRYPTION_KEY` | a second strong secret (`openssl rand -hex 32`) — see note |
| `JWT_SECRET` | a third strong secret (`openssl rand -hex 32`) for developer logins |
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` ← references the Postgres service |
| `DB_SYNCHRONIZE` | `true`  *(creates tables on first boot; see note below)* |
| `TRUST_PROXY` | `true`  *(Railway runs behind its load balancer)* |

> ⚠️ **`ENCRYPTION_KEY` must stay the same forever.** It encrypts injected
> upstream credentials. If you change it later, previously saved credentials can
> no longer be decrypted and those routes break. Set it once, keep it safe.

> `PORT` is injected by Railway automatically — don't set it.
> `DATABASE_URL` from Railway uses the private network and needs no SSL (the
> app's default `DB_SSL=false` is correct).

---

## Go live

1. Railway builds and deploys. Watch **Deployments** for a green check.
2. In **Settings → Networking → Generate Domain**, create a public URL, e.g.
   `https://api-gateway-production-xxxx.up.railway.app`.
3. Verify it:
   ```bash
   curl https://YOUR-URL/health
   # {"status":"ok","db":"up",...}
   ```
4. Open the dashboard: `https://YOUR-URL/dashboard` and sign in with `ADMIN_TOKEN`.

That's it — your gateway is online. Add routes + keys in the dashboard, and your
users call `https://YOUR-URL/<your-route>` with their API key.

---

## Enabling billing (Stripe) — optional

Billing is **off by default** (Pro upgrades just switch directly). To charge for
Pro, wire up Stripe. Start in **test mode** — no real money.

1. Create a Stripe account → stay in **Test mode** (toggle, top-right).
2. **Products** → add a product "Pro" with a **recurring monthly price** → copy
   its **Price ID** (`price_...`) → that's `STRIPE_PRICE_PRO`.
3. **Developers → API keys** → copy the **Secret key** (`sk_test_...`) →
   `STRIPE_SECRET_KEY`.
4. Set up the webhook so Stripe can tell your gateway about payments:
   - **Local testing:** install the Stripe CLI and run
     `stripe listen --forward-to localhost:3000/billing/webhook` — it prints a
     `whsec_...` secret → `STRIPE_WEBHOOK_SECRET`.
   - **Production:** Stripe dashboard → **Developers → Webhooks → Add endpoint**
     `https://YOUR-URL/billing/webhook`, listen for `checkout.session.completed`
     and `customer.subscription.deleted` → copy its signing secret.
5. Set the three env vars (locally in `.env`, or in Railway's Variables).
6. Restart. The portal's "Switch to Pro" now opens **Stripe Checkout**. Pay with
   the test card **4242 4242 4242 4242**, any future expiry/CVC → you're upgraded
   to Pro, and your keys jump to the Pro rate limit automatically.

| Variable | Value |
|----------|-------|
| `STRIPE_SECRET_KEY` | `sk_test_...` |
| `STRIPE_PRICE_PRO` | `price_...` (your recurring Pro price) |
| `STRIPE_WEBHOOK_SECRET` | `whsec_...` |

## Important post-deploy notes

- **HTTPS is automatic** on Railway — your keys are now encrypted in transit. ✅
- **`DB_SYNCHRONIZE=true`** auto-creates the schema, which is fine for a fresh
  database. Once you have real data, switch to migrations and set it to `false`
  so a code change can't accidentally alter your tables.
- **Scaling:** if you raise the replica count above 1, rate-limit counters stop
  being shared (they're in-memory). Add Redis-backed rate limiting first.
- **Rotate `ADMIN_TOKEN`** if it ever leaks — it's the key to your whole gateway.
