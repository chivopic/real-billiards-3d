<div align="center">

# 🎱 CueCraft 3D

**高拟真 3D 刚体物理台球模拟器 · TypeScript + Three.js + Web Audio**

[![Live Demo](https://img.shields.io/badge/在线试玩-real--billiards--3d.vercel.app-000000?logo=vercel&logoColor=white)](https://real-billiards-3d.vercel.app)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)
[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fchivopic%2Freal-billiards-3d)

<table>
  <tr>
    <td width="62%" align="center"><img src="./docs/preview.png" alt="桌面端 3D 渲染" /><br/><sub>桌面端 · 3D 击球视角与物理遥测</sub></td>
    <td width="38%" align="center"><img src="./docs/mobile.png" alt="移动端横屏适配" /><br/><sub>移动端 · 触摸自适应 HUD</sub></td>
  </tr>
</table>

</div>

## ✨ 亮点

- **真 3D 物理（480 Hz）**：高杆跟进、中杆定球（$\frac{5}{7}v_0$）、低杆拉回、左右加塞碰库变向、抬杆扎杆弧线、巧粉滑杆与袋口重力跌落，附带 10 项 Vitest 物理与规则单测。
- **全模式 + 三档 AI**：标准 8 球、9 球、自由练习室（支持 $0.32\times$ 慢动作观旋转），内置休闲 / 俱乐部 / 职业 AI 与本地双人。
- **零外部素材**：Aramith 6 点红点母球与花色球贴图、三色 Simonis 台呢、胡桃木库边及立体声撞击音效全部代码程序化生成。
- **桌面 & 手机双端流畅**：Zero-GC 渲染热路径 + 移动端分级降负载，支持单指瞄准、双指缩放、🎯 微调开关与折叠打点器。

## 🚀 快速开始

```bash
git clone https://github.com/chivopic/real-billiards-3d.git && cd real-billiards-3d
npm install && npm run dev   # 启动开发服 | npm test 运行单测 | npm run build 构建
```

## 🎮 常用操作

| 桌面端 | 移动端 | 功能 |
| :--- | :--- | :--- |
| 左键拖动 / `Shift` 微调 | 单指拖动 / 点 **🎯 微调** | 瞄准方向 |
| 长按 `Space` 或拖动右侧力度条 | 拖动右侧力度条 | 蓄力出杆 |
| 左下角打点器 / 仰角滑块 / `K` | 点击左下角母球浮标 | 高低杆、加塞、扎杆与擦巧粉 |
| 滚轮 / 右键 / `C` 键 | 双指捏合 / 点 🎥 图标 | 缩放与切换视角 |

---

📄 基于 [MIT License](./LICENSE) 开源。
