import fs from "node:fs/promises";
import path from "node:path";

export function createJsonStore(filePath, fallback) {
  let chain = Promise.resolve();

  async function read() {
    try {
      const raw = await fs.readFile(filePath, "utf8");
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : fallback();
    } catch (error) {
      if (error && error.code === "ENOENT") return fallback();
      return fallback();
    }
  }

  function update(mutator) {
    const run = chain.then(async () => {
      const current = await read();
      const next = await mutator(current);
      await fs.mkdir(path.dirname(filePath), { recursive: true });
      await fs.writeFile(filePath, JSON.stringify(next, null, 2), "utf8");
      return next;
    });
    chain = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  return { read, update };
}
