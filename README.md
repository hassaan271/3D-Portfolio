# Night City — portfolio of Mohammed Hassaan Ghayas

One continuous Three.js scene driven by scroll (≈900 vh), built from `Night City Bible.md`.

```
npm install
npm run dev      # http://localhost:5173   (add ?skip to skip the intro while testing)
npm run build    # static site in dist/
```

Rollup is pinned to its WebAssembly build (`overrides` in package.json) because Windows
Smart App Control blocks Rollup's native binary on this machine.

## Where things live
| File | What |
| --- | --- |
| `src/content.js` | **All copy.** Fields marked `TODO` or `null` are waiting for confirmed facts. |
| `src/scene/path.js` | Scroll map: car keyframes and camera keyframes per shot (S01–S07). |
| `src/scene/city.js` | Street layout, buildings, wet road, streetlights, every screen, cinema, diner, finale plaza. |
| `src/scene/screens.js` | LED screen shader (power-on wipe, drift, hover, finale cross-fade). |
| `src/scene/textures.js` | Canvas-drawn screen content: project cards, tickers, finale frame, neon, marquee, menu board. |
| `src/scene/car.js` | GT-R loader, material overrides, wheels, headlights, hazards. |
| `src/ui/*` | Intro (S00), focus-bracket cursor, pages + headlight wipe, ambient sound. |
| `public/screens/` | Screen images (your real photos for now). |
| `public/models/gtr.glb` | GT-R, simplified to ~287 k tris and Draco-compressed (1.57 MB). |

## Swapping in the AI images
Drop the generated images into `public/screens/` using the same names
(`pose.jpg` → SCR-A, `speak.jpg` → SCR-B, `write.jpg` → SCR-C, `event.jpg` → SCR-E,
`portrait.jpg` → finale frame). SCR-D and the cinema play `public/video/film.mp4`; replace it
with the K2 loop / showreel. Each video must stay ≤ 2 MB.
