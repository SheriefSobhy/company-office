# Company Office

A small live office for DHS Interactive. The CEO sees the 12 agents as little characters in an office, in 2D or 3D, on a laptop or a phone. Static site, no build step, no server code.

## How to open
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
      "status": "working", "task": "Building Company Office M1", "product": "Company Office" }
  ]
}
```
- `updated`: ISO time, shown as "Last update".
- `status`: one of `working`, `waiting`, `idle`, `done`.
- Keep the same agent order (each agent has its own desk). Up to 12 agents have a desk and a spot. Agents 13 to 24 show in the list (and can be selected there) but have no desk or character in the office. More than 24 are ignored.
- Never put secrets, keys or private text in this file. It is public once published.

## What Ops writes
When a task starts or ends, Ops updates the agent's `status`, `task` and `product`, and sets `updated` to the current time. Short task lines only (about 40 characters). The data in this repo now is demo data.

## Files
- `index.html` page and styles
- `js/app.js` data loading, list, info card, view switch, demo mode
- `js/layout.js` shared positions and walking
- `js/view2d.js` 2D canvas view
- `js/view3d.js` 3D view (Three.js, own small orbit control)
- `vendor/` Three.js r187 (MIT, local copy, no CDN)
