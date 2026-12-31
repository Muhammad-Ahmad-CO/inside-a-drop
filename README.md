# Inside a Drop

By **Muhammad Ahmed**.

A cinematic scroll journey into a single drop of water. You scroll and fall: from a raindrop forming in the dark, through its skin, into an inner ocean of plankton and god rays, down into a deep where jellyfish glow to a slow heartbeat, to a tiny sun at the core with its own orbiting worlds. Then the camera pulls back through every layer at speed and lands on one drop, on one leaf, in Sindh, at dawn after rain.

The whole journey is one continuous camera move driven by scroll, with poetic lines in Roman Urdu and English, a depth meter counting down in meters, and an ambient score that is fully synthesized in the browser.

## Run it

It is a static site with no build step. Everything it needs is in this folder (Three.js and the Cormorant Garamond font are vendored, so there are no CDN calls).

```bash
cd inside-a-drop
python3 -m http.server 4173      # or: npx serve .
# open http://localhost:4173
```

It must be served over HTTP(S); opening `index.html` from disk will not load ES modules.

### Deploy

Upload the contents of this folder to any static host: GitHub Pages (a `.nojekyll` file is included), Netlify, Vercel, Cloudflare Pages or S3. Use HTTPS so "Copy link" can use the async Clipboard API (it falls back to `execCommand('copy')` otherwise).

### Personalize

- Maker line: `<p class="maker">` in `index.html`.
- Poetic lines and their depths: `LINES` in `js/main.js`.
- Autoplay length: `CONFIG.autoplaySeconds` in `js/main.js` (60 by default).

## How it works

| Part | Where | Notes |
| --- | --- | --- |
| Camera path | `js/main.js` `cameraAt()` | Scroll progress 0..1 is lerped with exponential easing, then mapped through monotone cubic splines to one continuous path: approach, skin crossing, descent, orbit around the core, pull-back, settle on the leaf. |
| Layers | `js/main.js` `update()` | Each layer's visibility is driven by the camera's actual depth, so the fast pull-back passes back through every layer in reverse order. |
| Water drop | `dropVert`, `dropFrag` | Fresnel reflection, exaggerated lens refraction (the world behind appears bent and inverted), interior caustics, warm specular from the single warm light, surface-tension wobble, and a forming animation. |
| Skin crossing | `postFrag` | Screen-space ripple distortion, thin-film iridescence and chromatic aberration that peak as the camera passes through the membrane. |
| Inner ocean | `planktonVert/Frag`, `bubbleVert/Frag`, `dustVert/Frag`, `bgFrag` | Instanced billboard plankton (glow dots, diatoms, ciliates), rising bubbles and dust points. All of them wrap around the camera in the vertex shader, so a fixed pool of particles reads as an endless ocean. God rays come from the background shader. |
| The deep | `bellVert/Frag`, `tentVert/Frag` | Instanced jellyfish bells that contract and swim, plus instanced line tentacles that share per-instance attributes with the bells. Rim glow follows a lub-dub heartbeat clocked from the audio context, so light and sound stay in sync. |
| The core | `nucFrag`, `glowFrag`, `orbVert/Frag`, `ringVert`, `lineFrag` | A boiling fbm sun, an additive halo, instanced orbiting bodies lit by the nucleus, a Keplerian particle disk, and faint orbit lines. |
| Dawn in Sindh | `SKY`, `bgFrag`, `leafFrag` | Low sun over a wet plain, date palm silhouettes, ajrak block-print geometry (eight-point stars, rosettes, crimson lattice) printed into the sky as light, and a procedural leaf with veins, rain beads, translucency and the drop's focused caustic. |
| Post | `blurFrag`, `postFrag` | Half-float render target, two-pass bloom, a radial warp blur driven by camera speed, ACES tone mapping, vignette and grain. |
| Sound | `js/audio.js` | Web Audio only, no files: rain patter and drips at the surface, muffled brown noise with a slow swell plus soft pentatonic bells and bubble blips inside, a 49 Hz drone and heartbeat thumps in the deep, a warm chord and shimmer at the core, a whoosh on the pull-back, and a pad with FM birdsong chirps at dawn. A plunge sound plays when you cross the skin. |

### Performance and quality scaling

- Quality tier (`high`, `mid`, `low`) is picked from device type, core count, memory and the GPU renderer string. Phones such as the Oppo F9 (Mali-G72) get `low`: about 30% of the desktop particle counts, pixel ratio capped at 1, no bloom, and fewer warp-blur taps. The journey itself is identical on every tier.
- An adaptive governor checks FPS every 2 seconds. Below 45 fps it lowers the render scale (down to 0.55×), then trims instance counts and turns bloom off. It scales back up when there is headroom.
- All shader programs are compiled behind the loading screen, so nothing hitches mid-journey. Rendering pauses when the tab is hidden, and audio suspends with it.

### Accessibility and behavior

- Sound starts only after a tap: "Enter with sound" or "Enter in silence". The mute button works at any time.
- `prefers-reduced-motion` turns off camera sway, warp blur, FOV kick and drop wobble, softens the membrane effect, slows drifting particles and speeds up the scroll lerp.
- Native scroll, so wheel, trackpad, keyboard (arrows, space, PageDown) and touch all work. Auto-play scrolls the page itself, which keeps the scroll position in sync, and any manual scroll input cancels it.
- Resize, rotation and fullscreen are handled. On mobile, address-bar height changes do not rebuild the scroll length, so progress never jumps.

### URL parameters (for testing)

- `?q=low|mid|high` forces a quality tier.
- `?p=0.42` jumps to a depth and skips the loader (silent).
- `?noadapt` disables the FPS governor.
- `?debug` shows FPS, tier and render scale.
- `?rm` forces reduced motion.

`window.__drop` exposes `setProgress(p)`, `state()`, `startAutoplay()` and `stopAutoplay()` for automated tests. `tests/shoot.js` is the Playwright snippet used to screenshot key depths.

## Credits

- Built with [Three.js](https://threejs.org) r170 (MIT, see `vendor/THREE-LICENSE.txt`).
- Type: Cormorant Garamond (SIL Open Font License, see `fonts/OFL-LICENSE.txt`).
- Made with the help of **Kiro**, an AI coding assistant. Kiro wrote the shaders, the scene and audio code, and ran the headless browser tests and screenshot passes. Concept, design direction and final review by Muhammad Ahmed.

Live: https://muhammad-ahmad-co.github.io/inside-a-drop/


## The story (v2)

Eight chapters follow one drop: **Bab 1 Badal** (born in a monsoon cloud over Sindh),
**Bab 2 Girna** (the fall), **Bab 3 Patta** (landing on a leaf), **Bab 4 Satah**
(through her skin), **Bab 5 Andar ka Samandar** (the Indus she remembers),
**Bab 6 Gehrai** (the deep), **Bab 7 Markaz** (the seed of life at her centre),
**Bab 8 Bhaap** (the sun turns her to vapour) — and the circle closes as she
becomes cloud again. Chapter titles appear in Roman Urdu and English, with a
chapter indicator and progress dots so the visitor always knows where the drop is.
