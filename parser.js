const GENERAL_SIZE = 0xcf2c;
const PARTITION_SIZE = 0x40000;
const SAVE_SIZE = 0x80000;
const PARTY_OFFSET = 0xa0;
const PARTY_SIZE = 236;
const STORED_SIZE = 136;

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

function activePartition(bytes) {
  const firstOffset = GENERAL_SIZE - 0x14;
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

export function parsePlatinumSave(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.length !== SAVE_SIZE) {
    throw new Error(`Expected a raw 524,288-byte Platinum save; this file is ${bytes.length.toLocaleString()} bytes.`);
  }

  const partition = activePartition(bytes);
  const base = partition * PARTITION_SIZE;
  const partyCount = bytes[base + PARTY_OFFSET - 4];
  if (partyCount < 1 || partyCount > 6) {
    throw new Error(`The newest save partition reports an invalid party count (${partyCount}).`);
  }

  const party = [];
  for (let index = 0; index < partyCount; index += 1) {
    const start = base + PARTY_OFFSET + index * PARTY_SIZE;
    const record = decryptPartyRecord(bytes.slice(start, start + PARTY_SIZE));
    party.push(parsePokemon(record, index + 1));
  }

  if (party.some((pokemon) => !pokemon.checksumValid || pokemon.speciesId === 0 || pokemon.speciesId > 493)) {
    throw new Error("The party data did not pass Gen 4 validation. The file may not be a Platinum-compatible save.");
  }

  return { partition, partyCount, party };
}
