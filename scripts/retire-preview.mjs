import { readFile, unlink } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

// The 0.1 launcher releases its Vite binary when this checkout's lease disappears.
const lease = fileURLToPath(new URL("../.local/desktop/running", import.meta.url));
try {
  const owner = await readFile(lease, "utf8");
  if (/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(owner.trim())) {
    await unlink(lease);
    await delay(1200);
  }
} catch (error) { if (error.code !== "ENOENT") throw error; }

