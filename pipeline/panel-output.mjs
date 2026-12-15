import { closeSync, fsyncSync, linkSync, lstatSync, openSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { randomUUID } from "node:crypto";

export function panelOutput(root, label) {
  if (typeof label !== "string" || label.length > 40 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(label)) {
    throw new Error("Supply an explicit fresh RUN_LABEL: 1–40 lowercase letters, digits, or single hyphens between words.");
  }
  const name = "panel-" + label + ".json";
  const out = join(root, name);
  const exists = () => { try { lstatSync(out); return true; } catch (e) { if (e.code !== "ENOENT") throw e; return false; } };
  if (exists()) throw new Error("Refusing to overwrite " + name + ". Use a fresh RUN_LABEL.");
  const lock = join(root, "." + name + ".capture");
  let fd;
  try { fd = openSync(lock, "wx", 0o600); } catch (e) {
    if (e.code === "EEXIST") throw new Error("A capture already holds " + name + ". Use a different fresh RUN_LABEL.");
    throw e;
  }
  let released = false, finished = false;
  const release = () => {
    if (released) return;
    released = true;
    try { closeSync(fd); } finally { rmSync(lock); }
  };
  try {
    if (exists()) throw new Error("Refusing to overwrite " + name + ". Use a fresh RUN_LABEL.");
    return {
      name: basename(out), release,
      publish(value) {
        if (released || finished) throw new Error("Capture slot is not writable.");
        const bytes = JSON.stringify(value, null, 1);
        if (typeof bytes !== "string") throw new Error("Panel capture is not JSON.");
        const temp = join(root, "." + name + "." + randomUUID() + ".tmp");
        const handle = openSync(temp, "wx", 0o600);
        try {
          try { writeFileSync(handle, bytes); fsyncSync(handle); } finally { closeSync(handle); }
          // No replace: creation of the final path is atomic or fails with EEXIST.
          linkSync(temp, out);
          finished = true;
        } finally { rmSync(temp); }
      },
    };
  } catch(e) { release(); throw e; }
}
