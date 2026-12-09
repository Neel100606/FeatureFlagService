# Demo app

A small page that uses the Flagship SDK (`../sdk`). Change a flag in the dashboard and the page updates within a second or so, without a reload.

## Run it

1. Start the API and the database (see the main README).
2. In the dashboard, open a project. Copy the **dev** SDK key from its environment list.
3. Create the env file:

```powershell
cd demo-app
copy .env.example .env.local
```

4. Paste the key into `.env.local` as `VITE_FLAGSHIP_SDK_KEY`.
5. Install and start:

```powershell
npm install
npm run dev
```

Open http://localhost:5174. The header shows the connection status: `live` when the socket is connected,
`polling` when it's down.

`.env.local` holds a key, so it's git-ignored. Never commit it.
