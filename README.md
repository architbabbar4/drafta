# First Light

5:20 am. A company truck dies on Tumkur Road, and its business stops with it. Where is the part it needs?

First Light is a live 3D map of Bengaluru that helps decide where to open a first dark store for truck parts, what to stock, how much demand to expect, and which orders go first. Every buyer is a business: a fleet, a workshop or a parts shop. Every light on the map is a part one of them wants. Change a number and the city changes.

**A concept for ZF by Archit Babbar. Not an official ZF product.**

The demand, prices, stock and orders are made up for the demo, and the app says so on screen. You can drop in your own CSV files. Nothing you load leaves your browser.

## Run it

You need Node.js 22 or newer.

```
npm ci
npm run dev
```

Then open the address it prints. Other commands:

| | |
|---|---|
| `npm test` | Checks every formula, the file reader and saving |
| `npm run build` | Makes the finished site in `dist/` |
| `npm run preview` | Shows the finished site |

It is a plain static site: no server, no login, no tracking. Pushing to `main` publishes it through GitHub Pages.

## What is where

| | |
|---|---|
| `core/` | The calculations, demo data, file reader, tests, and the models of the city, parts and vehicles |
| `src/world/` | The 3D city, the store and the queue |
| `src/ui/` | The words and controls |

## Credits

- Roads, lakes and place names: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), available under the Open Database Licence. The buildings are illustrative.
- Typefaces: Anek Latin and Anek Kannada by Ek Type, under the SIL Open Font Licence. The licence text is in `src/fonts/`.
- Built with React, Three.js and Vite. The code and 3D models were made with Claude, an AI tool. The app has a short note on how.
