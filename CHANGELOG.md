# TCGScanFaox changelog

## 1.2.0 (beta)
- **Glare gate.** Each frame's card is measured for blown-out glare, sharpness and darkness. Above 20% glare, recognition collapses (tested: 40% recognised, vs 100% under 12%), so those frames are skipped and the scanner says "Glare on the card: tilt it away from the light". Too dark: "a bit more light please".
- **Sharp frame for the detail look.** Blur barely affects picture recognition (98–99% even very blurry) but small print needs focus, so the detail look waits for a sharp, glare-free frame (up to 6 frames).
- **Scan log.** Every scan records what was picked, how (picture / text / printed code), how sure, frame quality, time to recognise, and whether you corrected it. Profile → Scan log shows accuracy and speed and exports CSV; `tools/eval-scanlog.ts` breaks it down by game and method and lists every correction, for tuning on real cards.
- Tested and not added: matching on the artwork alone. On translated cards the whole-card match already found the right card 100% of the time, and art-only was worse with sleeves (80% vs 89%).

## 1.1.0 (beta)
- **Promos.** The scanner now reads promo marks and matches them against each printing: FNM, DCI and the "MAGIC" watermark in the text box, prerelease date stamps, Judge / Game Day / WPN / League / Buy-a-Box / Store Championship stamps, Pokémon black star codes (SWSH050, SVP 053), Staff / Pokémon Center / Championship / Winner stamps. Promos used to always lose to the regular printing; now the mark decides. Fixed: FNM Desert (Friday Night Magic 2008) and the 10th Edition promo Faerie Conclave with "MAGIC" across the text box.
- **Language.** Read from the footer (SET • DE), from the words on the card (German, French, Italian, Spanish, Portuguese for Magic and Pokémon), or from Japanese / Chinese / Korean text with three extra readers. Magic cards switch to the printing in that language; prices use the language's own price when there is one, otherwise the English price × a factor you set in Profile → Language prices ("est." on the card). Language is in the CSV export.
- **Detail look.** After the fast first answer, one sharper look at the card while you still hold it: text read from the straightened card, the extra language readers, and close-ups of the title bar, lower art, text box and footer compared with each close match. On near-identical printings the close-ups pick the right one 87% of the time (69% before). The card is corrected on the spot if needed.
- **Close matches.** When it isn't sure, the card shows "Check · N close" and Fix this scan opens on the scanner's best guesses first.
- An exact © year now counts for more on old-frame cards (FNM 2008 vs From the Vault 2012).
- Fixed: the foil detector's result (and other later corrections) were never saved to the card.

## 1.0.0 (beta)
First release of TCGScanFaox, FaoxTCG's card scanner.
- Four games: Magic: The Gathering, Pokémon, One Piece and Riftbound. The game is detected from the card itself, or pin one in Profile → Scanning → Game.
- Recognises cards by their whole picture against a database of every card image of all four games (about 13 MB, downloaded once, refreshed weekly), then reads the printed set, number, ★, set size and © year to pin the exact printing. Full arts, borderless, showcase, alt arts, vintage and flavor-name cards (e.g. Benedikta Harman = Ishai, Ojutai Dragonspeaker).
- Second look for cards in sleeves or badly framed: tighter and shifted crops when the first match isn't sure.
- Same picture printed more than once (reprints, ★ foils, promos, One Piece parallels): the text decides; if it can't, the cheapest is used and the card is flagged "check".
- Pokémon secret rares (SIR, IR, gold), TG/GG subsets, regulation marks; One Piece base / Parallel / Alternate Art / Manga / SP / SP Gold; Riftbound signature, alternate art, overnumbered.
- Foil detector: tilt the card and it tells normal / foil / holo / reverse holo from the shine. Your manual choice always wins.
- Prices in NZ dollars (daily rate). CSV export for the faoxtcg.co.nz import with Game, Variant, Finish, Price NZD and Shop price NZD (NZ$0.50 minimum).
- Black and orange by default, with a theme for each game.
