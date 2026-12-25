# Market Intelligence: the web dashboard

The web UI for the Stock Market Intelligence backend (`../Backend`). It covers Indian markets, the AI price and
direction predictions, the agents, and how far the models can be trusted. It is for paper trading and research only,
not investment advice.

## Pages

| Page | What it shows |
|---|---|
| **Overview** | Nifty 50, Bank Nifty, Sensex, India VIX, USD/INR, gold, silver and Brent, each with a 30-day trend. It also has the Nifty 50 chart with its 50- and 200-day averages, the agent's watchlist, the day's Nifty 50 movers and the latest model-validation verdict. |
| **Markets** | Every instrument the platform follows (Nifty 50 stocks, indices, commodities and currencies, global markets). You can sort it, filter it and see how many rose or fell. |
| **Instrument** (`/instrument/<symbol>`) | The price chart (1 month to 5 years, averages, a table view). **AI market prediction** runs for 1–30 trading days ahead and gives the likely close, its 10–90% range, the chance of a rise, confidence, risk, the paper signal and why. **Intraday forecast (research)** gives the next 5m/15m/1h bars, drawn on the chart of the same bar size, with what the intraday validation found at that horizon. The tabs are Technical, Fundamentals, News & sentiment (FinBERT), Risk, Strategy backtest, and how reliable the models were on this instrument. |
| **Option chain** | Nifty, Bank Nifty, other indices or an F&O stock from Upstox: spot, put-call ratio, max pain, support and resistance by OI, ATM IV and the priced-in move, OI by strike (or today's change), and the full chain with Greeks. |
| **Watchlist scan** | Ranks the watchlist by forecast return per unit of risk. A forecast counts only when its model beat "no change" for that instrument. |
| **AI assistant** | Chat with the agent. It plans which specialist agents to use and shows each step. Every number comes from those agents, and any number it cannot trace is removed. |
| **Predictions** | Every stored prediction and how it turned out: direction hit rate, error, range coverage and Brier score. |
| **Model validation** | Walk-forward tests over the Nifty 50 at every horizon, against simple baselines, with 95% intervals. It also shows per-stock results and the paper-trading result after costs. **Daily** and **Intraday** (bars ahead, with results by time of day) runs; you can start either here. |
| **Paper portfolio** | Virtual portfolios at live prices with Indian delivery charges: buy and sell yourself (orders wait for the next open when the exchange is closed), or let a portfolio follow the agents' signals to see their record in rupees, against the Nifty 50. |
| **Auto trader** | The autonomous intraday paper trader: start, pause, stop or kill it; equity, today's P&L, regime and India VIX, the AI outlook and risk meters. Tabs: open positions, every decision (taken or not, at which check, how fast), the Nifty 500 scan, trades with a review drawer (the trade's path in R, what was right and wrong, the decision checks), activity, daily reports, replays of past days, and all settings and risk limits. |
| **Strategies** | Built-in and your own strategies: rules, backtest (with results by regime, time and exit, and a stop/target hindsight grid), versions to compare and restore, a visual rule builder with multi-timeframe conditions, a JSON editor, "describe in words", and the indicator list. |
| **Learning** | What the trader has learned: which conditions win and lose, results by regime, instrument and source, which models to trust where, the trade-outcome model's check, and proposed changes to test and apply. |
| **Alerts** | Price or day-change alerts (above, below, crosses), checked on every live trade; the notification list; Telegram, email and WhatsApp set-up and test; and where each agent's scheduled report is sent. The bell at the top shows unread alerts. |
| **Agents** | Agents with their requirements, skills, schedules, budget, rules and guardrails. The builder designs a new agent from a plain-language requirement. |
| **System** | Backend, database, ML server and finance-model status, with licences. |

It works in light and dark mode (the moon/sun button) and on phones. Press `/` or `Ctrl+K` to search for a stock.

## Run it

Start the backend first (see `../Backend/README.md`). Then:

```bash
cp .env.example .env    # BACKEND_URL = where the backend runs
npm install
npm run dev             # http://127.0.0.1:5400: the sign-in page first
```

`.env` settings:

| Setting | Default | What it is |
|---|---|---|
| `BACKEND_URL` | `http://127.0.0.1:9400` | Where the backend runs. |
| `FRONTEND_HOST` | `127.0.0.1` | The address to listen on. |
| `FRONTEND_PORT` | `5400` | The port. |

**Production build:** `npm run build` (type-check, then `dist/`). `npm run preview` serves `dist/` with the same
`/api` proxy.

**Chat and the agent builder** need the backend's LLM. On your own machine, run `ant auth login` once (a Claude
Console account) and start the backend from that shell. Elsewhere, set `ANTHROPIC_API_KEY` in the backend's `.env`.
Everything else works without an LLM.

## Security

The sign-in page always comes first. The admin signs in with the backend's `ADMIN_USERNAME` / `ADMIN_PASSWORD`, and
everyone else with an account the admin made on the **Users** page (only the admin sees it). Only an active account
can sign in. The browser sends its own token with every call. The frontend's server (Vite) only forwards `/api/...`
and adds no key, so the API key never reaches the browser or the built files.

## Host it on Render (Static Site, free)

Built with `VITE_BACKEND_URL` set, the page calls the backend directly instead of `/api/...` and shows a sign-in page
first. The API key never reaches the browser, and a static site uses none of Render's free instance hours and never
sleeps.

- **Admin:** the backend's `ADMIN_USERNAME` / `ADMIN_PASSWORD`. Only the admin sees the **Users** page, where it adds,
  edits, switches on/off and deletes the other accounts.
- **Users:** sign in with the username and password the admin gave them. Only an active account can sign in.
- **Tokens:** a sign-in gives an access token (`ACCESS_TOKEN_HOURS`, 4) and a refresh token (`SESSION_DAYS`, 30). The
  page renews the access token by itself, so nobody types the password again for 30 days. Switching an account off,
  giving it a new password or deleting it signs it out of every browser at once.

1. **The backend (its Render service → Environment):** set `ADMIN_USERNAME` (e.g. `admin`), `ADMIN_PASSWORD` (a long
   password) and `CORS_ORIGINS=https://<your-static-site>.onrender.com` (the static site's address, no trailing slash).
   Save; Render restarts it. The backend needs the build that has `POST /auth/login`.
2. **The frontend (New → Static Site, this repository, branch `main`):**
   - Build Command: `npm ci && npm run build`
   - Publish Directory: `dist`
   - Environment: `VITE_BACKEND_URL=https://<your-backend>.onrender.com` (read at build time: after changing it, deploy
     again)
   - Redirects/Rewrites: Source `/*`, Destination `/index.html`, Action **Rewrite** (so `/options-trial` and every other
     page survive a reload)
3. Open the static site's address, sign in as the admin, and add the users on the **Users** page. "Sign out" is at the
   bottom of the menu. Changing `ADMIN_PASSWORD` signs the admin out; changing `BACKEND_API_KEY` signs everyone out.

Node comes from `.node-version`. `npm run dev` on your own machine signs in the same way, through the `/api` proxy (no
`VITE_BACKEND_URL`), against the backend in `BACKEND_URL`: that backend needs the sign-in build and `ADMIN_PASSWORD`.

## How it is built

- React 19, React Router, Tailwind CSS 4 and TypeScript (strict).
- Charts are hand-written SVG. Each has a legend, a hover and keyboard read-out, and a table view where it matters.
  Up and down are shown with an arrow as well as a colour.
- Code layout:
  - `src/lib/api.ts`: every backend call, plus plain-language error messages.
  - `src/lib/auth.ts`: where the backend is (`/api` or `VITE_BACKEND_URL`) and the static site's sign-in (access +
    refresh tokens, renewed by themselves). `src/lib/users.ts` + `src/pages/Users.tsx`: the admin's Users page.
  - `src/lib/types.ts`: the API's shapes.
  - `src/pages/`: one file per page.
  - `src/components/`: the shared pieces.
