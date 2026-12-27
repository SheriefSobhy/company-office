# Company Office

A small live office for DHS Interactive. The CEO sees the 12 agents as little characters in an office, in 2D or 3D, on a laptop or a phone. Static site, no build step, no server code.

## Pages
- `/` start page with 3 big buttons: **Realistic office** (`real/`, first choice), **2.5D office** (`side/`) and **3D office** (`godot/`, the Godot web build). A small link "old simple version" opens the M1 pages in `old/`.
- `real/` the realistic office: rendered pictures of the room with live 3D people (Three.js). Slide to look around, pinch or wheel to zoom, "Whole office" shows everything. Loads about 7 to 14 MB. Company mode: reads `../data/office.json` every 20 seconds. Demo mode only from the button at the bottom of the list (or `?demo=1`). `?fps=1` shows speed numbers (off by default).
- `side/` the 2.5D side view (Three.js, orbit with mouse or touch, pinch to zoom). Company mode: reads `../data/office.json` every 20 seconds. 12 desks: the 12 company agents have a fixed one, extra copies ("Developer 2") take a free one. Add `?demo=1` (or press the demo button at the bottom of the list) for fake changing data.
  - The list shows "Working now" (waiting first) with the time working, a folded "Idle" group and the last 5 finished tasks.
  - Every agent in the office has a name tag (idle ones are fainter, name only). Tags move so they never cover each other; a thin line points to the agent. Who is waiting for you is first in the list, with a yellow dot.
  - Outside the office there is a lawn, a road with cars, trees, street lamps and neighbour buildings. Day and night follow the clock of the viewer's device. Things between the camera and the office are hidden.
  - Each product code has its own colour, also on the desk of a working agent.
  - The camera looks from the same angle on every screen (36° high, 22° off the main axis). On a phone the list is at the bottom and can be folded. "Full view" goes back to that angle after a zoom or a drag.
- `old/` the first simple 2D/3D version (M1). Same data file.

## How to open (old version notes below also apply)
- Online: open the GitHub Pages link (set up in M2).
- Local: run `python3 -m http.server` in this folder, then open `http://localhost:8000/`. (Opening the file directly does not work, browsers block modules and JSON from `file://`.)
- Switch 2D / 3D with the buttons at the top. The choice is remembered on the device.
- Tap an agent (or a list row) to see name, role, task and product.
- Demo: add `?demo=1` to the link. Statuses change by themselves every 4 seconds. Add `&view=3d` to force a view.

## Statuses
| status | colour | in the office |
|---|---|---|
| working | green | sits at desk, types, laptop glows |
| waiting | yellow | stands beside desk, raised hand, needs the CEO |
| idle | grey | walks to the coffee area |
| done | blue | relaxes in the lounge |

## data/office.json
The page reloads this file every 20 seconds and animates any change.

```json
{
  "updated": "2026-12-16T14:00:00Z",
  "agents": [
    { "id": "dev", "name": "Developer", "role": "Builds the apps",
      "status": "working", "task": "Building", "product": "Game 1", "since": 1798138000 }
  ],
  "recent": [ { "name": "QA", "product": "App 1", "ts": 1798137000 } ]
}
```
- `updated`: ISO time, shown as "Last update".
- `status`: one of `working`, `waiting`, `idle`, `done`.
- `since` (epoch seconds, working or waiting only) and `recent` (newest first) are optional.
- Extra copies have ids like `dev-2-abcd`. Up to 12 agents have a character in the office (busy ones first); the list shows all.
- Never put secrets, keys or private text in this file. It is public once published.

## What Ops writes
When a task starts or ends, Ops updates the agent's `status`, `task` and `product`, and sets `updated` to the current time. Short task lines only (about 40 characters). The data in this repo now is demo data.

## Files
- `index.html` start page
- `real/` realistic office (built static files: code, `data/`, `vendor/`, licences in `CREDITS.txt`)
- `side/index.html` 2.5D office (one file; `side/vendor/` has OrbitControls and CSS2DRenderer from Three.js r187)
- `godot/` the 3D office, Godot 4 web export (about 60 MB: index.html, .js, .wasm, .pck). Every agent has a name label (busy ones with task and product); on a phone the list is a bottom card that opens upwards. Add `?time=07:57` to preview a time of day. Built from the agentsoffice repo, branch agent/company-3d, with `godot-office/tools/export_web.sh`. Reads `../data/office.json`. Demo button uses generic fake names.
- `old/index.html` old page and styles
- `old/js/app.js` data loading, list, info card, view switch, demo mode
- `old/js/layout.js` shared positions and walking
- `old/js/view2d.js` 2D canvas view
- `old/js/view3d.js` 3D view (Three.js, own small orbit control)
- `vendor/` Three.js r187 (MIT, local copy, no CDN)
