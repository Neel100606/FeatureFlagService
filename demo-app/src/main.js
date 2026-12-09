import { FlagshipClient } from "flagship-sdk";

const $ = (id) => document.getElementById(id);

// Each browser keeps one random user id, so its variant stays the same across reloads.
let userId = localStorage.getItem("flagship-demo-user");
if (!userId) {
  userId = `u_${crypto.randomUUID().slice(0, 8)}`;
  localStorage.setItem("flagship-demo-user", userId);
}
const user = { userId, attributes: { plan: "free" } };
$("user").textContent = userId;

const flags = new FlagshipClient({
  sdkKey: import.meta.env.VITE_FLAGSHIP_SDK_KEY,
  baseUrl: import.meta.env.VITE_FLAGSHIP_URL ?? "http://localhost:4000",
  onChange: render,
});

// The page redraws from the SDK's local copy. It never asks the server on each click.
function render() {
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

render();
// Errors show through render(). The catch only stops an unhandled-rejection warning.
flags.ready().catch(() => {});

// Re-check the status every few seconds, since it changes when the socket connects or drops.
setInterval(render, 3000);
