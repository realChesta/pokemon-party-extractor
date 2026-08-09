import { parseGen4Save } from "./parser.js";
import { GEN4_ITEMS } from "./gen4-items.js";

const input = document.querySelector("#file-input");
const picker = document.querySelector("#picker");
const results = document.querySelector("#results");
const status = document.querySelector("#status");
const partyElement = document.querySelector("#party");
const fileName = document.querySelector("#file-name");

const FALLBACKS = {
  species: { 2: "Ivysaur", 4: "Charmander", 133: "Eevee", 394: "Prinplup", 403: "Shinx", 447: "Riolu" },
  ability: { 34: "Chlorophyll", 39: "Inner Focus", 62: "Rivalry", 72: "Torrent", 91: "Adaptability", 94: "Solar Power" },
  item: { 0: "None", 80: "Sun Stone", 239: "Miracle Seed" },
  move: {
    10: "Scratch", 39: "Tail Whip", 44: "Bite", 52: "Ember", 64: "Peck", 67: "Low Kick", 68: "Counter",
    73: "Leech Seed", 77: "Poison Powder", 79: "Sleep Powder", 98: "Quick Attack", 117: "Bide", 145: "Bubble",
    209: "Spark", 232: "Metal Claw", 336: "Howl", 343: "Covet", 345: "Magical Leaf", 383: "Copycat", 395: "Force Palm",
  },
};

let currentParty = [];

function titleCase(slug) {
  return slug.split("-").map((part) => part ? part[0].toUpperCase() + part.slice(1) : part).join(" ");
}

async function lookup(type, id) {
  if (type === "item") return GEN4_ITEMS[id] ?? `Item #${id}`;
  const fallback = FALLBACKS[type]?.[id] ?? `${titleCase(type)} #${id}`;
  const cacheKey = `poke-name:${type}:${id}`;
  const cached = localStorage.getItem(cacheKey);
  if (cached) return cached;
  try {
    const response = await fetch(`https://pokeapi.co/api/v2/${type}/${id}`, { mode: "cors" });
    if (!response.ok) return fallback;
    const data = await response.json();
    const name = titleCase(data.name);
    localStorage.setItem(cacheKey, name);
    return name;
  } catch {
    return fallback;
  }
}

async function addNames(pokemon) {
  const [species, ability, item, ...moves] = await Promise.all([
    lookup("species", pokemon.speciesId),
    lookup("ability", pokemon.abilityId),
    lookup("item", pokemon.heldItemId),
    ...pokemon.moveIds.map((id) => lookup("move", id)),
  ]);
  return { ...pokemon, species, ability, item, moves };
}

function renderPokemon(pokemon) {
  const article = document.createElement("article");
  article.className = "pokemon";
  article.innerHTML = `
    <div class="pokemon-head">
      <h3>${pokemon.species}</h3>
      <span class="level">Lv. ${pokemon.level}</span>
    </div>
    <p class="meta">${pokemon.ability} · ${pokemon.nature} · ${pokemon.item}</p>
    <ul class="moves">${pokemon.moves.map((move) => `<li>${move}</li>`).join("")}</ul>
    <p class="stats">HP ${pokemon.currentHp}/${pokemon.stats.hp} · Atk ${pokemon.stats.attack} · Def ${pokemon.stats.defense} · SpA ${pokemon.stats.specialAttack} · SpD ${pokemon.stats.specialDefense} · Spe ${pokemon.stats.speed}</p>
  `;
  return article;
}

function compactSummary() {
  return currentParty.map((pokemon) => [
    `${pokemon.species} — Lv. ${pokemon.level}`,
    `${pokemon.ability} | ${pokemon.nature} | ${pokemon.item}`,
    pokemon.moves.join(" / "),
  ].join("\n")).join("\n\n");
}

function detailedSummary() {
  return currentParty.map((pokemon, index) => [
    `${index + 1}. ${pokemon.species} — Lv. ${pokemon.level}`,
    `Ability: ${pokemon.ability}`,
    `Nature: ${pokemon.nature}`,
    `Held item: ${pokemon.item}`,
    `Moves: ${pokemon.moves.join(", ")}`,
    `HP: ${pokemon.currentHp}/${pokemon.stats.hp}`,
    `Stats: ${pokemon.stats.attack} Atk / ${pokemon.stats.defense} Def / ${pokemon.stats.specialAttack} SpA / ${pokemon.stats.specialDefense} SpD / ${pokemon.stats.speed} Spe`,
  ].join("\n")).join("\n\n");
}

async function writeClipboard(text) {
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.append(textarea);
  textarea.select();
  const copied = document.execCommand("copy");
  textarea.remove();
  if (copied) return;
  if (navigator.clipboard?.writeText) {
    await Promise.race([
      navigator.clipboard.writeText(text),
      new Promise((_, reject) => setTimeout(() => reject(new Error("Clipboard timed out.")), 1200)),
    ]);
    return;
  }
  throw new Error("Clipboard access was denied.");
}

async function copy(text, button) {
  const original = button.textContent;
  button.textContent = "Copying…";
  try {
    await writeClipboard(text);
    button.textContent = "Copied!";
  } catch {
    button.textContent = "Copy failed — select HTTPS";
  }
  setTimeout(() => { button.textContent = original; }, 1800);
}

async function processFile(file) {
  if (!file) return;
  status.className = "status";
  status.textContent = "Reading and validating the save…";
  try {
    const parsed = parseGen4Save(await file.arrayBuffer());
    status.textContent = "Party found. Resolving names…";
    currentParty = await Promise.all(parsed.party.map(addNames));
    partyElement.replaceChildren(...currentParty.map(renderPokemon));
    fileName.textContent = file.name;
    picker.hidden = true;
    results.hidden = false;
    status.textContent = `${parsed.gameTitle}: loaded ${currentParty.length} Pokémon from save partition ${parsed.partition + 1}.`;
  } catch (error) {
    currentParty = [];
    results.hidden = true;
    picker.hidden = false;
    status.className = "status error";
    status.textContent = error instanceof Error ? error.message : "Could not read this save.";
  }
}

input.addEventListener("change", () => processFile(input.files?.[0]));
document.querySelector("#change-file").addEventListener("click", () => input.click());
document.querySelector("#copy-compact").addEventListener("click", (event) => copy(compactSummary(), event.currentTarget));
document.querySelector("#copy-detailed").addEventListener("click", (event) => copy(detailedSummary(), event.currentTarget));

for (const eventName of ["dragenter", "dragover"]) {
  picker.addEventListener(eventName, (event) => { event.preventDefault(); picker.classList.add("dragging"); });
}
for (const eventName of ["dragleave", "drop"]) {
  picker.addEventListener(eventName, (event) => { event.preventDefault(); picker.classList.remove("dragging"); });
}
picker.addEventListener("drop", (event) => processFile(event.dataTransfer?.files?.[0]));
