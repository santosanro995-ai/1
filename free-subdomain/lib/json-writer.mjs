import { randomUUID } from "node:crypto";
import { rename, writeFile } from "node:fs/promises";

export function createJsonWriter(file, getValue) {
  let queue = Promise.resolve();

  return function persist() {
    const write = queue.then(async () => {
      const temporaryFile = `${file}.${process.pid}.${randomUUID()}.tmp`;
      await writeFile(temporaryFile, JSON.stringify(getValue(), null, 2), { mode: 0o600 });
      await rename(temporaryFile, file);
    });
    queue = write.catch((error) => {
      console.error(`Failed to persist JSON file ${file}: ${error.message}`);
    });
    return write;
  };
}
