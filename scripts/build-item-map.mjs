import { readFile, writeFile } from "node:fs/promises";

const [indicesPath, namesPath, outputPath = "gen4-items.js"] = process.argv.slice(2);
if (!indicesPath || !namesPath) {
  console.error("Usage: node scripts/build-item-map.mjs item_game_indices.csv item_names.csv [output.js]");
  process.exit(2);
}

function rows(csv) {
  return csv.trim().split(/\r?\n/).slice(1).map((line) => {
    const first = line.indexOf(",");
    const second = line.indexOf(",", first + 1);
    return [line.slice(0, first), line.slice(first + 1, second), line.slice(second + 1).replace(/^"|"$/g, "").replace(/""/g, '"')];
  });
}

const names = new Map(
  rows(await readFile(namesPath, "utf8"))
    .filter(([, language]) => language === "9")
    .map(([itemId, , name]) => [Number(itemId), name]),
);

const mapping = { 0: "None" };
for (const [itemId, generationId, gameIndex] of rows(await readFile(indicesPath, "utf8"))) {
  if (generationId !== "4") continue;
  const name = names.get(Number(itemId));
  if (name) mapping[Number(gameIndex)] = name;
}

const source = `// Generated from PokeAPI item_game_indices.csv and item_names.csv.\nexport const GEN4_ITEMS = ${JSON.stringify(mapping, null, 2)};\n`;
await writeFile(outputPath, source);
console.log(`Wrote ${Object.keys(mapping).length} Generation IV item names to ${outputPath}.`);
