import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

export async function readDesktopSettings(file, onCorruption) {
  let bytes;
  try {
    bytes = await readFile(file);
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
  try {
    const settings = JSON.parse(bytes.toString("utf8"));
    if (!settings || typeof settings !== "object" || Array.isArray(settings)) {
      throw new SyntaxError("Expected a settings object");
    }
    return settings;
  } catch (error) {
    const backup = `${file}.${Date.now()}-${randomUUID()}.corrupt`;
    await writeFile(backup, bytes, { flag: "wx", mode: 0o600 });
    onCorruption(backup, error);
    return null;
  }
}

export async function writeDesktopSettings(file, contents) {
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    // writeFile closes the temporary file before rename publishes it.
    await writeFile(temporary, contents, { encoding: "utf8", flag: "wx", mode: 0o600 });
    await rename(temporary, file);
  } finally {
    await rm(temporary, { force: true }).catch(() => {});
  }
}
