# Flagship SDK (placeholder)

This folder will hold the Node client SDK, published to npm as a package.
It is empty in Phase 0 and built in Phase 4.

Planned usage:

```js
import { FlagshipClient } from "@yourname/flagship-sdk";

const flags = new FlagshipClient({ sdkKey: process.env.FLAGSHIP_SDK_KEY });
await flags.ready();

if (flags.isEnabled("new-checkout", { userId: "u_123" })) {
  // show the new checkout
}
```
