# TCGScanFaox

A card scanner for **Magic: The Gathering, Pokémon, One Piece and Riftbound** by FaoxTCG Limited.
Hold a card up: it recognises it by its picture, reads the printed set and number to pin the exact
printing, checks the foil from the shine, and prices it in NZ dollars.

![TCGScanFaox](assets/icon.png)

## Download

**[Get the latest TCGScanFaox for Android →](https://github.com/cadence97/tcgscanfaox/releases/latest)**

Open the link on your phone, tap the `.apk`, allow installs from your browser if Android asks.
The app tells you when a newer version is out; install it over the top and your collection stays.

## First-time setup (once)

1. **Create the repo** `cadence97/tcgscanfaox` on GitHub and push this folder to it.
   (Using another name? Change `REPO` in `src/services/updates.ts` and `DEFAULT_FEED` in `src/config/feed.ts`.)
2. **GitHub Pages:** Settings → Pages → Source: *GitHub Actions*.
3. **Prices + picture database:** Actions → *price feed* → *Run workflow*. The first run downloads every
   card image of all four games (~130k) and can take an hour or two; later runs only fetch new cards.
   It publishes to `https://cadence97.github.io/tcgscanfaox/`, which the app uses by default.
   Once it works, uncomment the `schedule` in `.github/workflows/prices.yml` to refresh daily.
4. **Build the app:** Actions → *android apk* → *Run workflow*. About 15 minutes later the `.apk` is on the
   Releases page.

### Release signing (optional, needed for Google Play)

Builds use your own upload key when these GitHub Actions secrets exist: `ANDROID_KEYSTORE_BASE64`,
`ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`. Without them the public debug
key is used and the release is marked as a test build. Keep the keystore out of the repo.

### Ads

Off during the beta (`ADS_ENABLED` in `src/config/ads.ts`). The AdMob IDs in the code belong to the old
app; before turning ads on, add **com.faoxtcg.tcgscanfaox** as a new app in AdMob and put its App ID in
`app.json` and its rewarded unit ID in `src/config/ads.ts`.

## How scanning works

See **[docs/SCANNING.md](docs/SCANNING.md)**: picture recognition, how look-alike printings are settled,
the foil detector, benchmark results, and what's still missing per game.

## What's in it

- **Scan:** auto-scan as you hold cards up, or tap the scan button. The status line shows the game and the
  foil check ("Tilt it a little so I can check the foil").
- **Fix this scan:** pick the exact printing/variant, finish (normal / foil / holo / reverse) and condition.
- **Collection:** piles, set tracker, best hits, price risers with alerts.
- **Decks**, **Ask AI** (card lookups free; add a Gemini key or your own Worker in Profile for chat).
- **Profile:** themes (TCGScanFaox black and orange, Magic, Pokémon, One Piece, Riftbound), game lock,
  NZ dollars, foil readout for tuning, price source.
- **Export:** CSV for spreadsheets and the faoxtcg.co.nz card import (Game, Variant, Finish, Price NZD,
  Shop price NZD with the NZ$0.50 minimum).

## Development

```bash
npm install
npx expo start                 # dev server (camera scanning needs a development build)
npx tsc --noEmit               # typecheck
npx tsx --tsconfig tools/tsconfig.test.json tools/test-parse.ts        # and test-games, test-picture, …
cd server && npm install && cd .. && npx tsx tools/test-cardhash.ts     # phone (Java) vs builder (TS) fingerprints
```

## Data and credits

Card data from Scryfall, TCGdex, OPTCG API and Riftcodex; prices from TCGplayer (via Scryfall and TCGCSV),
Cardmarket and MTGJSON. Magic: The Gathering © Wizards of the Coast; Pokémon © Nintendo / Creatures /
GAME FREAK; One Piece Card Game © Bandai, Eiichiro Oda; Riftbound © Riot Games. TCGScanFaox is unofficial
and not affiliated with any of them.
