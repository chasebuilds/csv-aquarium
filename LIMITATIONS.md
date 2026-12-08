# Limitations

Said plainly, so nobody is surprised.

- **2,000 fish maximum.** Bigger files are cut to their first 2,000 rows, and the app says so. On the author's machine 2,000 fish cost about 10 ms of script and drawing time per frame, which fits a 60 fps frame but leaves little spare on slow laptops or phones. Fish also get smaller as the tank fills.
- **Type guessing is a guess.** Columns of dates must be `YYYY-MM-DD`. Numbers with currency signs, commas or percent signs are read; other date formats are treated as text. A column named like an ID (`id`, `key`, `zip`, `phone`) is never treated as a number.
- **Sizes use a robust scale, not a linear one.** Values clip at the 1st and 99th percentile, and skewed columns use a log or rank scale (the legend says which). That keeps one giant value from flattening everything, but fish size is not proportional to the raw number.
- **Depth is by rank.** Depth spreads fish evenly through the water, so it shows order, not distance.
- **"Odd fish" means more than 3 standard deviations from the mean** on the size column. Standard deviation is itself pulled by extreme values and assumes a roughly bell-shaped column, so on very skewed data it can miss real oddities or flag ordinary ones.
- **Only 8 colours.** The eight most common categories get their own colour and the rest become "Other".
- **The frog tank is a sample.** 436 of 7,697 species, picked at random with a fixed seed (plus the species with the most name languages). The count columns are derived, not taken from a scientific source. Do not use it for conservation claims.
- **The coffee and Kentucky tanks are made up.** The Kentucky numbers are invented to look plausible and are not official statistics.
- **Share links carry the tank and column choices only.** They do not carry the filter, the net or a loaded file.
- **Your CSV never leaves the browser**, but it is not saved either: reload and it is gone.
- **Browser support:** a current Chrome, Edge, Firefox or Safari. Uses `backdrop-filter`, ES modules and canvas 2D. Without `backdrop-filter` the panels are just less frosted.
- **Screen readers** get a full hidden table of every row and arrow-key fish selection, but the swimming itself is visual.
- **Reduced motion** slows the fish to 30% speed and freezes the light, plants and bubbles; there is also a Pause button.
- **Tiny tables have no odd fish.** With 10 rows or fewer, no value can be more than 3 standard deviations from the mean (the maximum possible z-score is (n-1)/sqrt(n)), so "Find the odd fish" will say there are none.
- **Phones get a smaller tank.** Below 760 px wide the preset tanks show an even sample of about 150 fish, drawn larger so they are tappable. Your own CSV still gets up to 2,000.
- **IUCN status** is the IUCN Red List category as published via Wikidata. Species with none are labelled "unknown" (not "NE", which would claim they were assessed as Not Evaluated).
- **Reproducing the frog sample:** `tools/source/frogs-checklist.csv` is the full source checklist; `py -3.14 tools/make_frogs_csv.py tools/source/frogs-checklist.csv` regenerates `docs/data/frogs.csv`.
