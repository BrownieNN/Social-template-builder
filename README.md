# Enigma Social Studio

A browser-based editor for Enigma's social template system. Pick a template, edit
the fields, and export a 1080 × 1350 PNG — no build step, no server-side
rendering.

## Running locally

This is a static site (plain HTML, CSS and JS modules) — serve it with any
static file server:

```
python3 -m http.server 8824 --bind 127.0.0.1 --directory .
```

Then open http://localhost:8824. A real HTTP server is required because the
app uses JavaScript modules, which browsers block over `file://`.

## Structure

- `index.html` / `studio.css` / `studio.js` — the editor shell: fields, template
  picker, image upload, dragging, sliders, saved drafts and PNG export.
- `render.js` — draws each artboard to canvas and handles photo cropping,
  wrapped campaign text, proportional logos, badges and typography.
- `templates.js` — imports every category module and holds the People
  Spotlight presets.
- `hiring.js`, `text-only.js`, `awards.js`, `work-awards.js`,
  `agency-events.js`, `thought-leadership.js` — the remaining template
  categories, one module each.
- `assets/` — source images, SVG vectors and the brand fonts (WOFF2).

## Data

Drafts are saved client-side only: IndexedDB (`enigma-social-studio` /
`drafts`) for edited field values, `localStorage` for the last-used template.
There's no backend — each browser holds its own drafts.

## Source

Rebuilt from the Enigma Figma file (`5rzaWXhmTIi0Qo29auHEqd`). Only layers
marked ✏️ in Figma are exposed as editable fields.
