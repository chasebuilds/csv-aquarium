# CSV Aquarium

**Every row of a table becomes a living fish. Drag a net through the tank to pull out the rows you want.**

Live demo: https://chasebuilds.github.io/csv-aquarium/

![Frogs tank, deep-sea night](docs/media/frogs-dark.png)

![Phone](docs/media/frogs-light-phone.png)

No install, no build step, no dependencies. Open the page and a tank of 436 frogs is already swimming.

## Try this in the first ten seconds

1. Drag across the tank. The fish under your net show up as rows in a glass table.
2. Tap a fish to read its row as a card.
3. Press **Find the odd fish**. It jumps to the row that sits more than three standard deviations from the rest.
4. Change **Size**, **Colour**, **Speed**, **Depth** or **School by** in the panel and watch the whole tank re-sort itself.
5. Flip to deep-sea night with the moon button.

## Tanks

| Tank | What it is |
|---|---|
| Frogs of the world | 436 real species trimmed from a 7,697-species checklist. Family, IUCN status, how many languages the species has a name in, genus size. |
| Coffee shop sales | 365 synthetic days for an imaginary shop. Three festival days are planted as outliers. |
| Kentucky counties (sample) | Real county names, **invented** numbers. Labelled as sample data in the app. |
| Your own CSV | Drop a file on the page or use **Load a CSV**. It is read in your browser and never uploaded. |

## How it works

- `csv.js` parses CSV by hand: quotes, escaped quotes, embedded newlines, CRLF, BOM, and comma, tab, semicolon or pipe delimiters.
- `infer.js` decides whether each column is a number, a date, a category or free text.
- `scale.js` turns values into 0..1. Numbers clip to the 1st..99th percentile; heavy skew switches to a log scale, and data that piles up in a corner switches to a rank scale so the fish still spread out. Categories get an 8-colour palette and fold the rest into "Other".
- `mapping.js` turns "column X drives size" into per-fish targets. Fish ease toward new targets, so changing a mapping animates.
- `boids.js` is the swimming: separation for everyone, cohesion and alignment only inside a category, a slowly wandering waypoint per school, a depth band per fish, and a spatial hash so 2,000 fish stay cheap. Outliers get their own category of one, so they swim alone.
- `sprites.js` draws each fish shape in each colour once and stamps it with `drawImage`; `scene.js` paints the backdrop once and animates caustics, light shafts, kelp and bubbles on top.
- `share.js` writes the tank id and column names into the URL hash. No row data, and only preset tanks can be shared.

## Run it

```
py -3.14 -m http.server 8841 --directory docs
```

Then open http://127.0.0.1:8841/. Tests: `node --test` (Node 20+, 58 tests, no packages to install).

`tools/make_frogs_csv.py tools/source/frogs-checklist.csv` rebuilds `docs/data/frogs.csv` exactly (the checklist is committed in `tools/source/`; it is the GBIF/Wikidata export used for this portfolio). `tools/shots.mjs` takes screenshots through headless Edge or Chrome.

## Credits and licences

- Frog data: species names and IDs come from the GBIF backbone (CC BY 4.0) and Wikidata (CC0), via a species checklist built for this portfolio. The count columns (`languages`, `genusSize`, `familySize`, `nameLength`) are derived from that checklist.
- Everything else, including the synthetic coffee and Kentucky data, is original work.
- Code: MIT, Chase Builds. See `LICENSE` and `LIMITATIONS.md`.
