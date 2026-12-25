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
cp .env.example .env    # BACKEND_API_KEY = the backend's BACKEND_API_KEY
npm install
npm run dev             # http://127.0.0.1:5400
```

`.env` settings:

| Setting | Default | What it is |
|---|---|---|
| `BACKEND_URL` | `http://127.0.0.1:9400` | Where the backend runs. |
| `BACKEND_API_KEY` | (none) | The backend's key. The frontend's server adds it to each request. |
| `FRONTEND_HOST` | `127.0.0.1` | The address to listen on. |
| `FRONTEND_PORT` | `5400` | The port. |

**Production build:** `npm run build` (type-check, then `dist/`). `npm run preview` serves `dist/` with the same
`/api` proxy.

**Chat and the agent builder** need the backend's LLM. On your own machine, run `ant auth login` once (a Claude
Console account) and start the backend from that shell. Elsewhere, set `ANTHROPIC_API_KEY` in the backend's `.env`.
Everything else works without an LLM.

## Security

The browser never sees the API key. It calls `/api/...`, and the frontend's server (Vite) forwards those calls to the
backend with `X-API-Key` added. Anyone who can open the page can therefore use the backend through it. That is why it
listens on `127.0.0.1` only. To serve it to others, put it behind a reverse proxy that requires a sign-in and adds the
key itself, and serve `dist/` from there.

## How it is built

- React 19, React Router, Tailwind CSS 4 and TypeScript (strict).
- Charts are hand-written SVG. Each has a legend, a hover and keyboard read-out, and a table view where it matters.
  Up and down are shown with an arrow as well as a colour.
- Code layout:
  - `src/lib/api.ts`: every backend call, plus plain-language error messages.
  - `src/lib/types.ts`: the API's shapes.
  - `src/pages/`: one file per page.
  - `src/components/`: the shared pieces.
