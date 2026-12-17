# What-is animation

Source for the README explainer GIF (`everywidth-what-is.gif`, repo root)
and its light alt cut.

- `render_dark.py` — dark plum concept (the README GIF): one browser
  window morphs 1920 → 390px past the breakpoints, splits into the calm
  default (Desktop Full HD + iPhone 16 Pro), scroll together, unblock,
  capture. 14s, 960×540.
- `render.py` — light ClipKeep-style alt: paste a URL, every screen side
  by side, breakpoint sweep, scroll together, unblock, capture. 16s.

Regenerate (needs Pillow, Noto Sans, ffmpeg):

```sh
python3 docs/animation/render_dark.py frames-dark
ffmpeg -framerate 18 -i frames-dark/f%04d.png \
  -vf "fps=12,split[a][b];[a]palettegen=max_colors=144:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle" \
  -loop 0 everywidth-what-is.gif
ffmpeg -framerate 18 -i frames-dark/f%04d.png -c:v libx264 -pix_fmt yuv420p \
  -crf 19 -movflags +faststart everywidth-what-is-dark.mp4
ffmpeg -framerate 18 -i frames-dark/f%04d.png -c:v libvpx-vp9 -b:v 0 -crf 34 \
  everywidth-what-is-dark.webm
```

Note: creating `.github/workflows/` through the Muse GitHub App
currently returns 403 (no workflows permission), so regeneration is a
local step for now; the GIF binary is uploaded to the repo root
separately and the README embed follows it.
