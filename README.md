# Spindle 3D

**Film it. Scan it. Train on it.**


Turn a machinery video into a 3D model, then use it to measure, 3D-print, view in AR, and train people with an interactive assessment. The interface is a dark, Blender-style editor built in React and three.js. No GPU needed: the 3D reconstruction runs in the cloud.

![Layout workspace](docs/layout.png)

## What it does

| Workspace | What you do there |
|---|---|
| **Video** | Open a machinery video. The app scores every sampled frame for sharpness and checks length, resolution and camera movement. **Create 3D Model** then sends the sharpest frames (or the video) to KIRI Engine through the app's own server, follows the job, and imports the finished model by itself. For a **running machine**, it finds the repeating motion and picks frames where the moving parts line up, so they look still to the scanner. |
| **Import** | Import a model from any scanning app: GLB, GLTF, OBJ (+MTL and textures), STL, PLY (including Gaussian-splat PLY as a coloured point cloud), or the ZIP the app gives you. |
| **Layout** | Tag parts, set real-world scale from one known distance, measure, rotate scans upright, attach "running" video clips to parts, write multiple-choice questions. Export STL (mm, Z up) + GLB (metres) + a parts list, cut **sections to DXF** for CAD, and open the **web viewer / AR** view. |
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

## How each goal is covered

| Goal | How |
|---|---|
| Read a machinery video | Frame-by-frame sharpness, length, resolution and camera-movement checks in the browser. |
| Create the 3D model | Cloud photogrammetry (Photo Scan), featureless scan for shiny metal, or Gaussian splat + mesh, via KIRI Engine. Imports automatically. |
| Machine running and camera moving | Steady repeating motion (shafts, flywheels, pistons, conveyors) is frozen by phase-locked frame picking, after cancelling camera movement. Irregular motion (robot arms, material flow) still smears: film those switched off. |
| View / web | Blender-style viewport, plus a full-screen web viewer. |
| Measure | Set scale from one known distance; measure any two points; dimensions in mm. |
| CAD | STL in mm imports into CAD as a mesh; plane sections export as DXF outlines to trace or extrude. A fully parametric STEP model can't be made automatically from a scan. |
| 3D printing | STL in millimetres, Z up. |
| AR | "View in your space" on Android (WebXR / Scene Viewer) and iPhone/iPad (Quick Look), at real size once the scale is set. |
| Interactive assessment | Find-the-part questions from tagged parts, multiple choice, pass mark, results sheet. |

## Cloud scanning setup (Netlify + KIRI Engine)

The scanning server is in `netlify/functions/`. Netlify functions can only take 6 MB per request, so the browser uploads frames or 4 MB video slices to Netlify Blobs, and a background function (15 minutes) sends them to KIRI Engine in one go.

1. Get an API key at <https://www.kiriengine.app/api> (pay-per-use credits).
2. Deploy this repo to Netlify (build `npm run build`, publish `dist`, functions in `netlify/functions`).
3. In Netlify → **Project configuration → Environment variables**, add:
   * `KIRI_API_KEY`: your key (scope: Functions).
   * `SCAN_PASSCODE` (optional but recommended): anyone who opens the site could otherwise spend your credits. The app asks for it once.
4. Redeploy. The Video workspace shows **Ready · N KIRI credits**.

Endpoints: `GET /api/scan/health`, `POST /api/scan/chunk`, `POST /api/scan/start` (background), `GET /api/scan/status`, `GET /api/scan/model` (streams the ZIP; files over 20 MB get a direct link instead).

Local development with functions: `npx netlify dev`.

## Limits

* KIRI's video upload takes up to 1920 × 1080 and 3 minutes; the sharp-frames method works with any video (20–300 frames).
* Moving parts that don't repeat steadily smear in any scan.
* Draco-compressed GLBs aren't decoded. Export without compression.

## Run it

```bash
git clone https://github.com/sraj452002/Spindle-3D.git
cd Spindle-3D
npm install
npm run dev        # http://localhost:5173
npm run build      # static site in dist/
npm run preview    # serve dist/
```

`npm run build:single` makes one self-contained `dist-single/index.html` (used for the Claude artifact version, which can't reach the scanning server).

The app works on any static host, but automatic scanning needs the Netlify functions.

## Storage

`src/lib/storage.js` picks a backend at start-up:

* **Browser (default):** machines, models, clips and results are kept in IndexedDB in that browser.
* **Claude artifact:** when `window.claude` is present, machines and results are shared through the artifact's database and uploaded assets, so a trainer and their trainees see the same machines.

To share between people outside Claude, replace the functions in `storage.js` with calls to your own backend (Supabase, Firebase, an S3 bucket plus a small API). The rest of the app only talks to that file.

## Project layout

```
netlify/
  functions/              scan-health, scan-chunk, scan-start (background), scan-status, scan-model
  lib/scan.mjs            shared helpers (KIRI calls, passcode, Blobs store)
public/vendor/            <model-viewer> 4.4.0 (Apache-2.0)
src/
  App.jsx                 workspaces
  store.js                app state (zustand), undo/redo, assessment logic
  styles.css              Blender-style theme
  lib/
    models.js             loaders (incl. scan ZIPs), sample machine, shading, STL/GLB export
    video.js              sharpness, sharp frames, running-machine phase locking
    scan.js               client for the scanning server
    cad.js                plane sections and DXF export
    storage.js            IndexedDB or Claude artifact storage
  components/
    Viewport.jsx          3D viewport, gizmo, tool shelf, part tags, camera
    Outliner.jsx          scene tree
    Properties.jsx        property tabs and panels
    Timeline.jsx          timeline editor
    AssessPanel.jsx       trainee assessment
    VideoWorkspace.jsx    video check
    ScanPanel.jsx         Create 3D Model, scan list, background watcher
    ARView.jsx            web viewer and AR (<model-viewer>)
    ImportWorkspace.jsx   file-browser style import
    ResultsWorkspace.jsx  spreadsheet of results
    Chrome.jsx            top bar, menus, status bar, shortcuts
    ui.jsx                editor areas, panels, fields, menus
    icons.jsx             icons
```

Built with React 18, three.js, @react-three/fiber, @react-three/drei, zustand, JSZip, &lt;model-viewer&gt;, Netlify Functions + Blobs and Vite.
