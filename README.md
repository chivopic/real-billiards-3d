<div align="center">

# 🎱 CueCraft 3D

**在浏览器里打一局手感在线的 3D 台球。**

**简体中文** · [English](./README.en.md)

[![在线试玩](https://img.shields.io/badge/在线试玩-real--billiards--3d.vercel.app-000000?logo=vercel&logoColor=white)](https://real-billiards-3d.vercel.app)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)
[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fchivopic%2Freal-billiards-3d)

<br />

<img src="./docs/preview.png" alt="CueCraft 3D 实机渲染预览" width="900" />

</div>

## ✨ 为什么玩起来像那么回事

- **杆法不是演的，是算出来的**：480 Hz 3D 刚体物理直接解算球底滑移与旋转——高杆跟进、中杆定球、低杆拉回、左右塞碰库变向、抬杆扎杆弧线，甚至忘擦巧粉时滑杆偏飞，全都自然发生。
- **8 球、9 球，或者自己练杆**：完整赛事规则加三档 AI，也支持本地双人；切到练习室开个 0.32× 慢动作，能盯着母球上的 6 个小红点把旋转看个明白。
- **一张图、一段音频都没下**：从球面漆光、三色台呢织纹、胡桃木库边，到球碰球的清脆双峰声和左右声道落袋声，全由代码实时生成。
- **轻快顺手，手机也能尝鲜**：桌面浏览器体验最佳，同时做了渲染优化与基础触控适配，手机横屏也能随手来两杆。

## 🚀 本地跑起来

```bash
git clone https://github.com/chivopic/real-billiards-3d.git && cd real-billiards-3d
npm install && npm run dev   # 开发预览 | npm test 跑单测 | npm run build 打包
```

## 🎮 怎么操作

| 操作 | 说明 |
| :--- | :--- |
| 左键拖动（按住 `Shift` 或点 **🎯 微调**） | 瞄准方向与俯仰角 |
| 长按 `Space` 或拖动右侧力度条 | 蓄力出杆（`Esc` 取消） |
| 左下角打点器 / 仰角滑块 / `K` 键 | 调高低杆、加塞、扎杆与擦巧粉 |
| 滚轮 / 右键 / `C` 键 | 缩放视距、自由环绕与切换视角 |

---

基于 [MIT License](./LICENSE) 开源，欢迎提 Issue 或一起折腾。
