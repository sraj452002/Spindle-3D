# Machine to 3D

Turn a walk-around video of a machine into a 3D training model with tagged parts and an interactive assessment. The interface is a dark, Blender-style editor built in React and three.js.

![Layout workspace](docs/layout.png)

## What it does

| Workspace | What you do there |
|---|---|
| **Video** | Open a machinery video. The app scores every sampled frame for sharpness, checks length, resolution and camera movement, and saves the 100 sharpest frames as a ZIP for a photo scan. Nothing is uploaded. |
| **Import** | Import the 3D model you got back from a scanning service (GLB, GLTF, OBJ, STL or PLY, including Gaussian-splat PLY as a coloured point cloud). |
| **Layout** | Tag parts on the model, set real-world scale from one known distance, measure, rotate scans upright, attach "running" video clips to parts, write multiple-choice questions, and export STL (mm, Z up) + GLB (metres) + a parts list. |
| **Assessment** | Trainees click each part on the model when asked ("Click the gearbox") and answer the multiple-choice questions, in random order, with a score and pass mark. |
| **Results** | A spreadsheet of attempts: person, machine, score, pass or retry, date. |

### Blender-style UI

Top bar with File / Edit / Add / View / Help menus and workspace tabs · 3D viewport (Z up) with floor grid, red/green axes, navigation gizmo, tool shelf, zoom/frame buttons, viewport shading (wireframe / solid / material) and overlays · Outliner with eye (show) and camera (in assessment) toggles and double-click rename · Properties editor with Tool, Machine, Part, Questions and Export tabs, collapsible panels and drag-to-change number fields · Timeline with transport controls, frame ruler, blue playhead and markers · Status bar with mouse hints and reports · Undo/redo and Blender-like shortcuts.

The look is inspired by Blender's default theme. This project isn't affiliated with or endorsed by the Blender Foundation, and it uses its own icons.

| Key | Action |
|---|---|
| Ctrl Z / Ctrl Shift Z | Undo / redo |
| Home | Frame all |
| 1 / 3 / 7 (or numpad) | Front / right / top view |
| W · Shift A · M · S | Select · tag part · measure · set scale |
| X or Delete | Delete the selected part or question |
| Space | Play / pause the timeline |
| T | Toggle the tool shelf |
| Esc | Cancel the current tool |

## Important limits

* **Film the machine switched off.** Photogrammetry and Gaussian splatting need a static subject. Moving parts in a video of a running machine smear in the model. Keep running-machine videos as part clips instead.
* **The 3D reconstruction runs on a scanning service**, not in this app, so no GPU is needed. Upload the video (or the sharp-frames ZIP) to a service such as [KIRI Engine](https://www.kiriengine.app/) or [Polycam](https://poly.cam/) and import the result. Automating this with a scanning API needs a small backend that holds your API key.
* Draco-compressed GLBs aren't decoded. Export without compression.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # static site in dist/
npm run preview    # serve dist/
```

`npm run build:single` makes one self-contained `dist-single/index.html` (used for the Claude artifact version).

Deploy `dist/` to any static host (Netlify, Vercel, GitHub Pages, Cloudflare Pages).

## Storage

`src/lib/storage.js` picks a backend at start-up:

* **Browser (default):** machines, models, clips and results are kept in IndexedDB in that browser.
* **Claude artifact:** when `window.claude` is present, machines and results are shared through the artifact's database and uploaded assets, so a trainer and their trainees see the same machines.

To share between people outside Claude, replace the functions in `storage.js` with calls to your own backend (Supabase, Firebase, an S3 bucket plus a small API). The rest of the app only talks to that file.

## Project layout

```
src/
  App.jsx                 workspaces
  store.js                app state (zustand), undo/redo, assessment logic
  styles.css              Blender-style theme
  lib/
    models.js             loaders, sample machine, shading, STL/GLB export
    video.js              frame sampling, sharpness, sharp-frames ZIP
    storage.js            IndexedDB or Claude artifact storage
  components/
    Viewport.jsx          3D viewport, gizmo, tool shelf, part tags, camera
    Outliner.jsx          scene tree
    Properties.jsx        property tabs and panels
    Timeline.jsx          timeline editor
    AssessPanel.jsx       trainee assessment
    VideoWorkspace.jsx    video check
    ImportWorkspace.jsx   file-browser style import
    ResultsWorkspace.jsx  spreadsheet of results
    Chrome.jsx            top bar, menus, status bar, shortcuts
    ui.jsx                editor areas, panels, fields, menus
    icons.jsx             icons
```

Built with React 18, three.js, @react-three/fiber, @react-three/drei, zustand, JSZip and Vite.
