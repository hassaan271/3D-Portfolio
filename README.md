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
| `src/content.js` | **All copy, and the project list.** Fields marked `TODO` or `null` wait for confirmed facts. |
| `src/paint/chapters.js` | The five painted chapters: camera shot list per chapter (lens, angle, rig), car path, set dressing, headlines. |
| `src/paint/path.js` | Camera spline (position, target, focal length, roll, rig) and the car's speed curve. |
| `src/paint/layers.js` | Painted backdrop, ground, road, dust plume, motes, in-scene headlines, cut-out sprites. |
| `src/paint/posters.js` | Project cards for The Deck and the index: generated desert painting, card front and back. |
| `src/paint/painter.js` | Render pipeline: scene blend (cloud bank), optional paint filter, grain, vignette, gate weave. |
| `src/paint/car.js` | GT-R loader, materials, wheels, lights. |
| `src/ui/*` | Cursor, menu ink, pages (project index, project and film pages), sound. |

## Adding a project
Add one object to `projects` in `src/content.js` (there is a template in the comment above it).
Every project becomes a card in **The Deck**: in the Code chapter the car pulls up and the cards are
dealt around it; scrolling turns the fan, one card at a time. The same cards fill the index at
`#/work` (filterable by `status: 'built' | 'building'`). `featured: true` deals a project first.
No image is needed: each card paints its own small desert scene from the project's name; set
`cover` to use your own image on the project page instead.

## The office cat
`cat.html` (with `src/cat/`) is a separate page reached from the cat button in the nav: rub its
head, type and it types back, move your cursor and it works the mouse.
