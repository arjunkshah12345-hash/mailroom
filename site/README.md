# mailroom.site

The landing page for Mailroom. Vite + React + Tailwind v4, built from:

- [gradients.sh](https://gradients.sh): live gradient hero, gradient text/borders, radial glow
- [dithercn](https://dithercn.dev): dither globe, scramble/dither text, dither numbers, beams, fades, buttons
- [ascii/cnlibs](https://ascii.cnlibs.com): ASCII-framed cards, tabs, table, accordion, badges
- [ditherkit](https://github.com/jvgomg/ditherkit): the dithered dashboard screenshot (`@ditherkit/react`)

`vendor/` holds ditherkit's `core` and `react` packages built from source (MIT, see their LICENSE files), because they are not on npm yet.

```bash
bun install
bun run dev      # http://localhost:5173/mailroom/
bun run build    # dist/, base path /mailroom/ (override with SITE_BASE)
```
