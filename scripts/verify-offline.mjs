// Check the files the reader will actually serve. Do not rebuild web/ or recapture data.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join, delimiter, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const [major, minor] = process.versions.node.split(".").map(Number);
if (process.argv.length !== 2 || major < 22 || (major === 22 && minor < 13)) {
  console.error("Usage: node scripts/verify-offline.mjs (Node.js 22.13 or newer)");
  process.exit(1);
}

const root = fileURLToPath(new URL("../", import.meta.url));
// Keep a fixed list. Other scripts in this repository can make live requests or write evidence.
const checks = [
  ["scripts/verify-routes.mjs"],
  ["claim-evidence/verify-monday-coverage.mjs", "."],
  ["claim-evidence/verify-apple-one-hour.mjs", "."],
  ["scripts/verify-claim-check.mjs"],
  ["scripts/verify-claim-workbench.mjs"],
  ["scripts/verify-access.mjs"],
  ["scripts/verify-oracle-research.mjs"],
  ["scripts/verify-position.mjs"],
  ["scripts/verify-live-quote-gate.mjs"],
  ["scripts/verify-private-production-quote.mjs"],
  ["scripts/verify-provider-safety.mjs"],
  ["claim-evidence/verify-scale-config.mjs", "."],
  ["scripts/verify-scaled-display.mjs"],
  ["scripts/verify-existing-accuracy.mjs"],
  ["scripts/verify-immutable-assets.mjs"],
  ["scripts/crosscheck.mjs"],
  ["scripts/audit.mjs"],
];

// The repeat study and its verifier ship together. Earlier study bundles have neither.
const repeats = "scripts/verify-quote-repeats.mjs";
const hasRepeats = existsSync(join(root, repeats));
if (hasRepeats !== existsSync(join(root, "docs/QUOTE-REPEATS.md"))) {
  throw new Error("Incomplete quote repeat study: expected both docs/QUOTE-REPEATS.md and " + repeats);
}
if (hasRepeats) checks.push([repeats]);
else console.warn("Quote repeat study not present in this checkout; repeat check skipped.");

// audit.mjs invokes node by name. Use this runtime for those checks, too.
// Pass only the paths and locale needed by the checks, not capture credentials.
const env = {
  PATH: [dirname(process.execPath), process.env.PATH].filter(Boolean).join(delimiter),
  LANG: "en_US.UTF-8",
};
for (const key of ["TMPDIR", "TEMP", "TMP", "SystemRoot", "ComSpec"]) {
  if (process.env[key]) env[key] = process.env[key];
}

for (const args of checks) {
  const command = "node " + args.join(" ");
  console.log("\n> " + command);
  const { status, signal, error } = spawnSync(process.execPath, args, {
    cwd: root, env, stdio: "inherit",
  });
  if (error || status !== 0) {
    console.error("Failed:", command, error?.message ?? signal ?? "exit " + status);
    process.exit(status || 1);
  }
}

console.log("\nAccess: all " + checks.length + " offline checks passed. No live data was requested.");
