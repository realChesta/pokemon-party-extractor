import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { parseGen4Save } from "../parser.js";

const path = process.argv[2];
if (!path) {
  console.error("Usage: npm test -- /path/to/platinum.sav");
  process.exit(2);
}

const platinumBytes = new Uint8Array(await readFile(path));
const platinum = parseGen4Save(platinumBytes);
assert.equal(platinum.game, "platinum");
assert.ok(platinum.party.every((pokemon) => pokemon.checksumValid));

// Re-house the known-good encrypted party records in an HGSS general block.
// This isolates and verifies format detection, offsets, and shared PK4 decoding.
const hgssBytes = new Uint8Array(0x80000).fill(0xff);
const source = platinum.partition * 0x40000 + 0xa0;
hgssBytes[0x94] = platinum.partyCount;
hgssBytes.set(platinumBytes.slice(source, source + platinum.partyCount * 236), 0x98);
hgssBytes[0x80] = 7; // HeartGold ROM code.
const footer = 0xf628 - 0x14;
new DataView(hgssBytes.buffer).setUint32(footer, 1, true);
new DataView(hgssBytes.buffer).setUint32(footer + 4, 1, true);
new DataView(hgssBytes.buffer).setUint32(0xf628 - 8, 0x20060623, true);

const heartGold = parseGen4Save(hgssBytes);
assert.equal(heartGold.game, "hgss");
assert.equal(heartGold.gameTitle, "Pokémon HeartGold");
assert.deepEqual(
  heartGold.party.map(({ speciesId, level, moveIds }) => ({ speciesId, level, moveIds })),
  platinum.party.map(({ speciesId, level, moveIds }) => ({ speciesId, level, moveIds })),
);

if (process.argv[3]) await writeFile(process.argv[3], hgssBytes);

console.log(`Passed Platinum and synthetic HeartGold parsing for ${platinum.partyCount} party Pokémon.`);
