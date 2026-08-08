const PARTITION_SIZE = 0x40000;
const SAVE_SIZE = 0x80000;
const PARTY_SIZE = 236;
const STORED_SIZE = 136;
const SAVE_MAGICS = new Set([0x20060623, 0x20070903]);

const FORMATS = [
  { id: "platinum", title: "Pokémon Platinum / Renegade Platinum", generalSize: 0xcf2c, partyOffset: 0xa0 },
  { id: "hgss", title: "Pokémon HeartGold / SoulSilver", generalSize: 0xf628, partyOffset: 0x98 },
];

const BLOCK_POSITION = [
  0, 1, 2, 3, 0, 1, 3, 2, 0, 2, 1, 3, 0, 3, 1, 2,
  0, 2, 3, 1, 0, 3, 2, 1, 1, 0, 2, 3, 1, 0, 3, 2,
  2, 0, 1, 3, 3, 0, 1, 2, 2, 0, 3, 1, 3, 0, 2, 1,
  1, 2, 0, 3, 1, 3, 0, 2, 2, 1, 0, 3, 3, 1, 0, 2,
  2, 3, 0, 1, 3, 2, 0, 1, 1, 2, 3, 0, 1, 3, 2, 0,
  2, 1, 3, 0, 3, 1, 2, 0, 2, 3, 1, 0, 3, 2, 1, 0,
  0, 1, 2, 3, 0, 1, 3, 2, 0, 2, 1, 3, 0, 3, 1, 2,
  0, 2, 3, 1, 0, 3, 2, 1, 1, 0, 2, 3, 1, 0, 3, 2,
];

export const NATURES = [
  "Hardy", "Lonely", "Brave", "Adamant", "Naughty",
  "Bold", "Docile", "Relaxed", "Impish", "Lax",
  "Timid", "Hasty", "Serious", "Jolly", "Naive",
  "Modest", "Mild", "Quiet", "Bashful", "Rash",
  "Calm", "Gentle", "Sassy", "Careful", "Quirky",
];

function u16(bytes, offset) {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function u32(bytes, offset) {
  return (u16(bytes, offset) | (u16(bytes, offset + 2) << 16)) >>> 0;
}

function setU16(bytes, offset, value) {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = value >>> 8;
}

function compareCounters(first, second) {
  if (first === 0xffffffff && second !== 0xfffffffe) return 1;
  if (second === 0xffffffff && first !== 0xfffffffe) return 0;
  if (first > second) return 0;
  if (first < second) return 1;
  return 2;
}

function activePartition(bytes, generalSize) {
  const firstOffset = generalSize - 0x14;
  const secondOffset = firstOffset + PARTITION_SIZE;
  const major = compareCounters(u32(bytes, firstOffset), u32(bytes, secondOffset));
  if (major !== 2) return major;
  const minor = compareCounters(u32(bytes, firstOffset + 4), u32(bytes, secondOffset + 4));
  return minor === 1 ? 1 : 0;
}

function crypt(bytes, start, end, initialSeed) {
  let seed = initialSeed >>> 0;
  for (let offset = start; offset < end; offset += 2) {
    seed = (Math.imul(0x41c64e6d, seed) + 0x6073) >>> 0;
    setU16(bytes, offset, u16(bytes, offset) ^ (seed >>> 16));
  }
}

function decryptPartyRecord(encrypted) {
  const bytes = new Uint8Array(encrypted);
  const pid = u32(bytes, 0);
  const checksum = u16(bytes, 6);
  crypt(bytes, 8, STORED_SIZE, checksum);
  crypt(bytes, STORED_SIZE, PARTY_SIZE, pid);

  const shuffleValue = (pid >>> 13) & 31;
  const order = BLOCK_POSITION.slice(shuffleValue * 4, shuffleValue * 4 + 4);
  const shuffled = bytes.slice(8, STORED_SIZE);
  for (let canonical = 0; canonical < 4; canonical += 1) {
    const source = order[canonical];
    bytes.set(shuffled.slice(source * 32, source * 32 + 32), 8 + canonical * 32);
  }
  return bytes;
}

function validPokemonChecksum(bytes) {
  let sum = 0;
  for (let offset = 8; offset < STORED_SIZE; offset += 2) {
    sum = (sum + u16(bytes, offset)) & 0xffff;
  }
  return sum === u16(bytes, 6);
}

function parsePokemon(bytes, slot) {
  const pid = u32(bytes, 0);
  return {
    slot,
    pid,
    checksumValid: validPokemonChecksum(bytes),
    speciesId: u16(bytes, 0x08),
    heldItemId: u16(bytes, 0x0a),
    abilityId: bytes[0x15],
    nature: NATURES[pid % 25],
    moveIds: [0x28, 0x2a, 0x2c, 0x2e].map((offset) => u16(bytes, offset)),
    pp: [...bytes.slice(0x30, 0x34)],
    level: bytes[0x8c],
    currentHp: u16(bytes, 0x8e),
    stats: {
      hp: u16(bytes, 0x90),
      attack: u16(bytes, 0x92),
      defense: u16(bytes, 0x94),
      speed: u16(bytes, 0x96),
      specialAttack: u16(bytes, 0x98),
      specialDefense: u16(bytes, 0x9a),
    },
  };
}

function titleForFormat(bytes, format, base) {
  if (format.id !== "hgss") return format.title;
  const romCode = bytes[base + 0x80];
  if (romCode === 7) return "Pokémon HeartGold";
  if (romCode === 8) return "Pokémon SoulSilver";
  return format.title;
}

function parseFormat(bytes, format) {
  const partition = activePartition(bytes, format.generalSize);
  const base = partition * PARTITION_SIZE;
  const magic = u32(bytes, base + format.generalSize - 8);
  if (!SAVE_MAGICS.has(magic)) return null;

  const partyCount = bytes[base + format.partyOffset - 4];
  if (partyCount < 1 || partyCount > 6) {
    return null;
  }

  const party = [];
  for (let index = 0; index < partyCount; index += 1) {
    const start = base + format.partyOffset + index * PARTY_SIZE;
    const record = decryptPartyRecord(bytes.slice(start, start + PARTY_SIZE));
    party.push(parsePokemon(record, index + 1));
  }

  if (party.some((pokemon) => !pokemon.checksumValid || pokemon.speciesId === 0 || pokemon.speciesId > 493)) {
    return null;
  }

  return { game: format.id, gameTitle: titleForFormat(bytes, format, base), partition, partyCount, party };
}

export function parseGen4Save(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.length !== SAVE_SIZE) {
    throw new Error(`Expected a raw 524,288-byte Gen 4 save; this file is ${bytes.length.toLocaleString()} bytes.`);
  }

  for (const format of FORMATS) {
    const result = parseFormat(bytes, format);
    if (result) return result;
  }
  throw new Error("The party data did not match a valid Platinum, HeartGold, or SoulSilver save.");
}

// Kept for existing integrations that imported the original function name.
export const parsePlatinumSave = parseGen4Save;
