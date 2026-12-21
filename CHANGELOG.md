# TCGScanFaox changelog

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
