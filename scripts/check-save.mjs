import { readFile } from "node:fs/promises";
import { parseGen4Save } from "../parser.js";

const path = process.argv[2];
if (!path) {
  console.error("Usage: npm run check-save -- /path/to/game.sav");
  process.exit(2);
}

const bytes = await readFile(path);
const result = parseGen4Save(bytes);
console.log(JSON.stringify(result, null, 2));
