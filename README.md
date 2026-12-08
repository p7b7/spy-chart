# SPY 10m phone chart

A lightweight copy of the TradingView SPY 10m layout for Android. Live data comes from Alpaca.

Files: `index.html`, `calc.js`, `manifest.webmanifest`, `sw.js`, `icon-192.png`, `icon-512.png`

## Set it up (one time, about 10 minutes)

1. **GitHub Pages (free hosting)**
   - Sign in at github.com (or create a free account).
   - Create a new repository called `spy-chart` and make it **Public**. The free Pages plan needs a public repo. Your keys are never in these files.
   - Click *Add file → Upload files*, drag in all six files, then click *Commit changes*.
   - Open *Settings → Pages*. Under *Build and deployment*, pick *Deploy from a branch*, then `main` and `/ (root)`, and click *Save*.
   - After about a minute, the app is at `https://YOUR-USERNAME.github.io/spy-chart/`.
2. **Install it on the phone**
   - Open that address in Chrome on Android, then tap *⋮ → Add to Home screen* (or *Install app*).
3. **Add your Alpaca key**
   - Open the app, tap ⚙, paste your Alpaca **Key ID** and **Secret**, leave the plan on *Free*, and tap *Save*.
   - The keys are stored only in the phone's browser and are sent only to Alpaca.

Until a key is added, the app shows made-up demo data. You can also return to the demo from ⚙ → *Demo data*.

## Using it

- Drag to scroll back in time. Pinch to zoom.
- Tap to show the crosshair with O/H/L/C, volume, VWAP and oscillator values. Tap again to hide it.
- Double-tap, or tap **»**, to jump back to the latest bar.
- Tap the rules box to collapse it. Tap the ATR box to hide it, and tap the checklist to bring it back.
- 3m / 5m / 10m buttons switch the timeframe. Times are US Central (CT).
- The dot by the status turns green when the live stream is connected. The app reconnects and fills in missed bars when you return to it.

## What's on the chart

- **Saty Pivot Ribbon Pro** (default inputs): 8/21 and 13/48 clouds, the pivot EMA coloured by bias, the 200 EMA, conviction arrows, and the bias candle colours (including grey compression candles).
- **Key Levels**: pre-market high/low (purple), 60-minute ORB (teal), previous day high/low (orange), and VWAP (yellow).
- **Checklist** table: Prev Close, Pre-Market, 1H ORB and VWAP, plus the blue 1H ORB box.
- **ATR Levels [Saty x MMT]**, Day mode: previous close, Calls/Puts triggers (±23.6%), Golden Gate (±38.2%), Midrange (±61.8%), ±50%, ±78.6%, ±1 ATR, and the info box.
- **Saty Phase Oscillator**: compression baseline, zone-exit dots, and regular Bull/Bear divergences with your auto-tune settings for 10m (3/3 pivots, 4–30 bars apart, swing ≥ 10, extreme-zone, same-session and first-per-swing filters).
- **Volume** with a 20-bar average, plus your trading rules box.

## Free Alpaca plan: what to know

- The live candle is built from **IEX** trades, which is one exchange, so it updates in real time. Its high and low can miss off-IEX prints by a few cents. Once a bar is 15 minutes old, the app swaps in the **full-market** bar automatically.
- Volume on the newest bars is an **estimate**, scaled from IEX volume, and shows "est." in the crosshair. VWAP uses those estimates for the last 15 minutes only.
- Alpaca allows **one live connection per key**. If the chart is open on two devices, the second one shows a warning.
- Moving to Alpaca's paid feed: choose *Algo Trader Plus* in ⚙. Everything then comes from the full market in real time.

## Differences from TradingView worth knowing

- Your checklist Pine script uses fixed `"GMT-4"` for its sessions. In winter (EST), TradingView is computing that table's pre-market as 3:00–8:30 ET and its "1H ORB" as **8:30–9:30 ET**, one hour early. This app uses real New York time all year (pre-market 4:00–9:30, ORB 9:30–10:30). To fix it in TradingView, change `"GMT-4"` to `"America/New_York"` in both `time(...)` calls.
- The Key Levels ORB (teal lines) includes the 10:30 bar, as in your Pine code. The checklist ORB (blue box and table) stops at 10:30. That's also as in your code, so the two can differ slightly.
- EMAs start from about 16 days of history rather than years. The 200 EMA can differ from TradingView's by a few cents.
