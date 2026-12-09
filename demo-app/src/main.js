import { FlagshipClient } from "flagship-feature-flags";

const $ = (id) => document.getElementById(id);

// Each browser keeps one random user id, so its variant stays the same across reloads.
let userId = localStorage.getItem("flagship-demo-user");
if (!userId) {
  userId = `u_${crypto.randomUUID().slice(0, 8)}`;
  localStorage.setItem("flagship-demo-user", userId);
}
const user = { userId, attributes: { plan: "free" } };
$("user").textContent = userId;

// The SDK key comes from the browser (pasted in on this page) or, for developers, from VITE_FLAGSHIP_SDK_KEY at build time.
const KEY_STORAGE = "flagship-demo-key";
const savedKey = () => localStorage.getItem(KEY_STORAGE) || import.meta.env.VITE_FLAGSHIP_SDK_KEY || "";

let flags = null;

function connect(sdkKey) {
  if (flags) flags.close();
  flags = new FlagshipClient({
    sdkKey,
    baseUrl: import.meta.env.VITE_FLAGSHIP_URL ?? "http://localhost:4000",
    onChange: render,
  });
  // Errors show through render(). The catch only stops an unhandled-rejection warning.
  flags.ready().catch(() => {});
  render();
}

// The page redraws from the SDK's local copy. It never asks the server on each click.
function render() {
  const setup = $("setup");
  setup.hidden = Boolean(flags);
  $("forget").hidden = !flags;
  if (!flags) return;

  // Until the first ruleset loads, the SDK answers with defaults. Say so, rather than showing them as real.
  if (!flags.lastUpdated) {
    $("checkout").textContent = flags.lastError ? `Could not load flags: ${flags.lastError.message}` : "Loading flags...";
    $("status").textContent = flags.status;
    return;
  }

  const on = flags.isEnabled("new-checkout", user);
  $("checkout").textContent = on ? "New checkout" : "Old checkout";

  const variant = flags.variant("button-color", user, "control");
  const color = flags.getValue("button-color", user, "grey");
  $("cta").style.background = color === "blue" ? "#2563eb" : "#475569";
  $("variant").textContent = `Variant: ${variant}`;

  const status = $("status");
  status.textContent = flags.status;
  status.className = `pill ${flags.status}`;
  $("updated").textContent = flags.lastUpdated ? `· updated ${flags.lastUpdated.toLocaleTimeString()}` : "";
}

$("connect-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const sdkKey = $("key").value.trim();
  if (!sdkKey) return;
  localStorage.setItem(KEY_STORAGE, sdkKey);
  connect(sdkKey);
});

$("forget").addEventListener("click", () => {
  localStorage.removeItem(KEY_STORAGE);
  flags?.close();
  flags = null;
  render();
});

const initialKey = savedKey();
if (initialKey) connect(initialKey);
else render();

// Re-check the status every few seconds, since it changes when the socket connects or drops.
setInterval(render, 3000);
