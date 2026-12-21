# How TCGScanFaox recognises cards (1.2)

## The approach (same idea as ManaBox, Grimoria, CollX, Collectr)

1. **Find the card** in the camera frame (CardFinder: the four corners) and straighten it.
2. **Recognise it by its whole picture.** A 104-byte fingerprint (CardHash: 256-bit DCT
   hash + colour grid) is compared with a downloaded database of *every* card image of all
   four games (~130k images, ~13 MB). This runs natively in a few milliseconds.
3. **Settle look-alikes with the printed text.** When the same picture was printed more than
   once (reprints, ★ foil printings, promos with the original art, One Piece parallels that
   share the base art), the set code, collector number, ★, set size, © year, border and
   name/flavor name pick the exact printing.
4. **Never guess high.** If nothing settles it, the cheapest printing of the group is used
   and the card is flagged *check*; "Fix this scan" shows every printing.
5. **Detail look.** While the card is still held, one sharper pass: text read from the
   straightened card, Japanese / Chinese / Korean readers when there's little Latin text,
   and close-up prints of the title bar, lower art (stamps), text box (watermarks) and
   footer compared with each close match. Promo marks (FNM / DCI / "MAGIC" watermarks,
   prerelease dates, Judge / Game Day / Staff / Winner stamps, black star codes), the sharp
   footer and the close-ups re-rank the close matches; language picks the printing and price.
   Close-ups alone, on 90 groups of near-identical One Piece printings: 87% right (69% before).
6. **Finish from the shine.** A small tilt lets the foil detector tell normal / foil / holo /
   reverse holo. Your manual choice always wins.
7. **Frame quality.** Glare, sharpness and darkness are measured on the straightened card
   every frame (FrameQuality.java; thresholds in src/scan/quality.ts from tools/bench-quality.ts).
   Glary frames are skipped with a prompt; the detail look waits for a sharp one.
8. **Scan log.** Real-world accuracy: Profile → Scan log → Export CSV, then
   `npx tsx tools/eval-scanlog.ts scanlog.csv`.
9. **Text-only fallback.** No database yet (first launch, offline) or a weak picture match:
   the 2.0 text pipeline (name + collector number) is used.

Benchmark (tools/bench-decision.ts): 600 simulated phone photos (tilt, glare, colour cast,
blur, JPEG, imperfect corners) against all 4,534 One Piece images:

| | normal photos | hard photos |
|---|---|---|
| picture used | 98.2% | 98.7% |
| exact printing first | 89.5% | 89.3% |
| in the look-alike group (text decides or asks) | 8.5% | 9.3% |
| wrong card | 0.2% | 0.0% |
| fell back to text | 1.8% | 1.3% |

Stress tests (tools/bench-retry.ts, 300 photos each, all 4,534 One Piece images), with the
"second look" crops that 2.2 added:

| | picture used | exact | look-alike group | wrong card | before second look |
|---|---|---|---|---|---|
| card in a sleeve (finder grabs the sleeve edge, glossy band) | 99.0% | 89.7% | 9.3% | 0.0% | 76.7% used |
| badly found card edges (±4.5%) | 97.0% | 89.7% | 7.3% | 0.0% | 70.7% used |
| thumb over a corner | 99.7% | 91.7% | 8.0% | 0.0% | 99.7% |
| dim room (25–40% light, noisy) | 98.7% | 91.0% | 7.7% | 0.0% | 98.7% |
| motion blur | 98.7% | 92.3% | 6.3% | 0.0% | 98.7% |

Simulated photos are not real ones. Real-card testing (sleeves, binder pages, very dark
rooms) is the next step: see *Testing* below.

## What makes each game different

### Magic: The Gathering (~110k paper printings)
- **Same art, many printings**: reprints, ★ foil printings (8th Edition–Magic 2015 core sets
  print `★351/383`; Scryfall lists them as separate cards, e.g. 10E `351★`), FNM/prerelease/
  judge promos, The List (`plst`), Mystery Booster. → picture finds the group, footer decides.
- **No set code on pre-2015 cards**: only the set *symbol*. The set size (`/383`), © year
  (the **last** year of a range like `1993-2007`) and border colour narrow it.
- **Flavor names**: Universes Beyond / Secret Lair / Godzilla / Final Fantasy cards print a
  different name (Benedikta Harman = *Ishai, Ojutai Dragonspeaker*). Picture recognition
  doesn't care; text matching now checks flavor names too.
- **Borderless, showcase, extended art, full art, retro frame, etched, textured/galaxy/surge
  foil, serialized**: different pictures from the regular printing, so the picture tells them
  apart; TCGScanFaox names them from Scryfall's frame/promo data ("Borderless · Showcase").
- **Double-faced cards**: both faces are in the database (`<id>#1` is the back).
- **Foreign printings**: the database holds English images (plus foreign-only cards); a
  German copy is matched to the English printing's picture, then the footer's language code
  picks the language. *Gap:* non-Latin printed names (JP/CN/KR/RU) rely on the picture.
- **Gaps**: oversized cards, art cards, misprints/miscuts, signed/altered cards, playtest
  cards are not recognised as such.

### Pokémon (~20k English cards, TCGdex)
- **Number above the set total** (`223/197`) = secret rare: Special Illustration Rare,
  Illustration Rare, Hyper (gold), Ultra. TG/GG/SV subsets (`TG05/TG30`).
- **Normal / holo / reverse holo are the same picture**, different shine. This is the
  biggest money difference for commons → the foil detector (holo = art box shines,
  reverse = everything except the art box), plus the manual finish chips.
- **Vintage**: 1st Edition stamp, shadowless vs unlimited (same art), WOTC vs Nintendo era.
  *Gap:* the 1st Edition stamp and shadowless border need a dedicated small-region check
  (planned: look for the stamp left of the art box; measure the art-box drop shadow).
- **Promos**: black star promos, stamped (prerelease, staff, league, set logo stamps)
  share art with the regular card. *Gap:* stamp detection.
- **Japanese cards**: different card list (TCGdex `ja`). *Gap:* not in the database yet.

### One Piece (~4.5k images, optcgapi)
- **The code is printed** (`OP05-119`) and TCGScanFaox reads it, but one code can be 9+ printings
  (base, Parallel, Alternate Art, Manga, Wanted Poster, SP, SP Gold, Reprint).
- Alternate art / manga / SP have different pictures → the picture decides (verified).
- **Parallels often share the base art** with a textured foil background, and **reprints share
  the base image exactly**. → look-alike group: the foil detector (parallel = foil) and the
  "check" flag. *Gap:* texture detection for parallels (planned: high-frequency energy in the
  background regions).
- *Gap:* promos (P-xxx) are thin in optcgapi; DON!! cards and Japanese cards not in the database.

### Riftbound (~1k cards, Riftcodex)
- Set + number printed (`OGN • 257/298`); signature (`229*`), alternate art and overnumbered
  showcase printings have different pictures.
- **Battlefields are landscape**: the database stores them turned upright. *Gap:* the card
  finder expects a portrait card; hold battlefields upright for now.
- Commons/uncommons come in normal and foil → foil detector.

## Testing with real cards

1. Sanctum → Scanning → turn on **Foil readout**. Scan a few known foils and non-foils and
   note the art / rest / glare numbers: those tune the thresholds in `src/scan/foil.ts`.
2. For any card that scans wrong: note the card, then use *Fix this scan*. The pairs of
   "picked X, was Y" are exactly what's needed to tune `SURE`, `MAYBE`, `LOOKALIKE` in
   `src/vision/byPicture.ts`.
3. Hard cases worth trying: Benedikta Harman (FCA 53), 10E foil Faerie Conclave, an FNM
   promo, a Pokémon reverse holo common, a One Piece parallel vs its base, a battlefield.

## Building the picture database

`server/build-image-index.ts` (run by the *price feed* GitHub Action) downloads every card
image, fingerprints it and publishes `index/<game>.bin.gz` + `index/<game>.ids.txt` to the
GitHub Pages site. Later runs reuse the previous build and only fetch new cards.

The phone code (`CardHash.java`) and the builder (`src/vision/cardHash.ts`) must stay
identical: `npx tsx tools/test-cardhash.ts` checks them against each other.
