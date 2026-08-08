# Generation IV Party Extractor

A mobile-first, client-side reader for raw Pokémon Platinum, HeartGold, and SoulSilver melonDS `.sav` files. It detects the game and newest Gen 4 save partition, decrypts the six party records, validates their checksums, and produces copyable summaries.

The selected save stays in the browser. It is never uploaded to this server. PokéAPI is used only to translate numeric species, move, ability, and item IDs into names.

## Coolify

Create a new application from this Git repository and let Coolify use the root `Dockerfile`. The container listens on port `80`.

No environment variables, database, persistent storage, or build command are needed.

## Local check

The parser has no dependencies. Validate it against a raw 512 KiB save:

```sh
npm run check-save -- "/path/to/game.sav"
```

Run the cross-format regression check using a known-good Platinum save:

```sh
npm test -- "/path/to/platinum.sav"
```

## Supported format

- Pokémon Platinum / Renegade Platinum raw 524,288-byte save files
- Pokémon HeartGold and SoulSilver raw 524,288-byte save files
- Six active party slots
- Species, level, nature, ability, held item, moves, PP, current HP, and battle stats

ROM hacks can change the meaning or behavior associated with an otherwise standard Gen 4 ID. This tool reports the stored IDs using their standard names and does not perform legality analysis.
