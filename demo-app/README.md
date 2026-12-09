# Demo app

A small page that uses the Flagship SDK (`../sdk`). Change a flag in the dashboard and the page updates within a few
seconds, without a reload.

## Run it with Docker (simplest)

From the repository root, after `docker compose up --build -d` (see the main README), open http://localhost:5174.

1. In the dashboard, open a project and copy the **dev** SDK key from its environment list.
2. Paste it into the box on the demo page and click **Connect**. The key is kept in this browser only.
3. Create two flags in that project, so the page has something to show:
   - `new-checkout`, a boolean flag
   - `button-color`, a multivariate flag with variants `control` and `blue`

The header shows the connection status: `live` when the socket is connected, `polling` when it's down.
Click **Change key** to paste a different key.

## Run it in development

1. Start the API and the database (see the main README).
2. Copy the key as above, then start the demo with Vite:

```powershell
cd demo-app
npm install
npm run dev
```

Open http://localhost:5174 and paste the key in the same way.

To skip the paste box, put the key in `demo-app/.env.local` as `VITE_FLAGSHIP_SDK_KEY=...`. That file is git-ignored,
and the Docker build ignores it too. Never commit it.
