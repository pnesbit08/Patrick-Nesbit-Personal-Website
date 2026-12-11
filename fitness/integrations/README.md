# FitTrack integrations

FitTrack is a static site: all data lives in your browser's localStorage. No account, no server.

## Apple Health

Apple doesn't offer a web API for Health data, so FitTrack imports Apple's own export file:

1. iPhone → **Health** → tap your profile picture → **Export All Health Data**.
2. Save / AirDrop `export.zip` to the device you use FitTrack on.
3. FitTrack → **Health** → **Choose export…** (the zip works directly; so does `export.xml`).

Imported: workouts, steps, active energy, resting HR, HRV, sleep, body weight, and daily nutrition totals
(anything that writes to Health — MyFitnessPal, Cronometer, Lose It!). Re-importing merges without duplicates.

## Whoop

### Option A — CSV export (no setup)
Whoop app → Profile → App Settings → **Data Export**. Unzip and select `physiological_cycles.csv`,
`sleeps.csv` and `workouts.csv` together on the Health tab.

### Option B — live sync via the Whoop API
Whoop's OAuth needs a client secret, which can't live in a static page, so deploy the tiny proxy in
`whoop-worker.js` (free on Cloudflare Workers):

1. Create an app at <https://developer.whoop.com> (scopes: recovery, cycles, sleep, workout, profile, body measurement, offline).
2. Cloudflare dashboard → Workers → **Create** → paste `whoop-worker.js` → Deploy.
3. Worker → Settings → Variables: `WHOOP_CLIENT_ID`, `WHOOP_CLIENT_SECRET` (as a secret), and
   `ALLOWED_ORIGIN` = the origin where FitTrack is hosted (e.g. `https://yourname.github.io`).
4. In the Whoop developer app, set the Redirect URL to `https://<your-worker>.workers.dev/callback`.
5. FitTrack → Health → paste the worker URL → **Save** → **Connect Whoop** → **Sync**.

Tokens are stored in your browser only. The proxy stores nothing.
