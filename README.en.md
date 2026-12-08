<div align="center">

# 🎱 CueCraft 3D

**Play a genuinely realistic game of 3D pool right in your browser.**

[简体中文](./README.md) · **English**

[![Live Demo](https://img.shields.io/badge/Live%20Demo-real--billiards--3d.vercel.app-000000?logo=vercel&logoColor=white)](https://real-billiards-3d.vercel.app)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)
[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fchivopic%2Freal-billiards-3d)

<br />

<img src="./docs/preview.png" alt="CueCraft 3D Live WebGL Render" width="900" />

</div>

## ✨ Why It Feels Real

- **Physics, not faked animations**: A 480 Hz 3D rigid-body engine simulates contact-patch sliding and spin directly — follow, stun, draw, English cushion rebounds, elevated Massé swerve, and even miscues when you forget to chalk all emerge naturally.
- **8-Ball, 9-Ball, or Practice Lab**: Full WPA rules with 3 AI difficulty levels and 2-player local mode. Switch to Practice Lab + 0.32× slow motion to watch the 6 red measles dots on the cue ball spin and reverse in real time.
- **Zero external media assets**: Glossy Aramith ball textures, three Simonis felt themes, walnut rails, and stereo-panned ball/cushion/pocket acoustics are all generated procedurally in code.
- **Snappy & lightweight**: Zero-GC render loop and adaptive rendering — best on desktop browsers, with basic touch controls so you can also shoot a quick rack on mobile.

## 🚀 Quick Start

```bash
git clone https://github.com/chivopic/real-billiards-3d.git && cd real-billiards-3d
npm install && npm run dev   # dev server | npm test (Vitest) | npm run build
```

## 🎮 Controls

| Input | Action |
| :--- | :--- |
| Left drag (hold `Shift` or toggle **🎯 Fine**) | Aim cue direction & camera pitch |
| Hold `Space` or drag power bar | Charge shot & strike (`Esc` to cancel) |
| Bottom-left Spin Pad / Elevation / `K` | Follow, draw, English, Massé & chalk cue |
| Scroll / Right drag / `C` | Zoom, orbit table & cycle camera views |

---

Open-sourced under the [MIT License](./LICENSE). Issues and PRs are always welcome!
