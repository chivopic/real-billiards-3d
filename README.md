<div align="center">

# 🎱 CueCraft 3D

**在浏览器里打一局手感在线的 3D 台球。**

[![在线试玩](https://img.shields.io/badge/在线试玩-real--billiards--3d.vercel.app-000000?logo=vercel&logoColor=white)](https://real-billiards-3d.vercel.app)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)
[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fchivopic%2Freal-billiards-3d)

<table>
  <tr>
    <td width="62%" align="center"><img src="./docs/preview.png" alt="桌面端 3D 渲染" /><br/><sub>桌面端 · 第一视角瞄准与实时遥测</sub></td>
    <td width="38%" align="center"><img src="./docs/mobile.png" alt="移动端横屏适配" /><br/><sub>移动端 · 横竖屏自适应触控</sub></td>
  </tr>
</table>

</div>

## ✨ 为什么玩起来像那么回事

- **杆法不是演的，是算出来的**：480 Hz 3D 刚体物理直接解算球底滑移与旋转——高杆跟进、中杆定球、低杆拉回、左右塞碰库变向、抬杆扎杆弧线，甚至忘擦巧粉时滑杆偏飞，全都自然发生。
- **8 球、9 球，或者自己练杆**：完整赛事规则加三档 AI，也支持本地双人；切到练习室开个 0.32× 慢动作，能盯着母球上的 6 个小红点把旋转看个明白。
- **一张图、一段音频都没下**：从球面漆光、三色台呢织纹、胡桃木库边，到球碰球的清脆双峰声和左右声道落袋声，全由代码实时生成。
- **电脑和手机都顺手**：热路径零分配、移动端自动降渲染压力，单指瞄准、双指缩放、微调开关和折叠打点器开箱即用。

## 🚀 本地跑起来

```bash
git clone https://github.com/chivopic/real-billiards-3d.git && cd real-billiards-3d
npm install && npm run dev   # 开发预览 | npm test 跑单测 | npm run build 打包
```

## 🎮 怎么操作

| 桌面端 | 移动端 | 说明 |
| :--- | :--- | :--- |
| 左键拖动（按住 `Shift` 微调） | 单指拖动 / 点 **🎯 微调** | 瞄准 |
| 长按 `Space` 或拖右侧力度条 | 拖动右侧力度条 | 蓄力出杆 |
| 左下角打点器 / 仰角 / `K` 擦粉 | 点左下角母球图标展开 | 调高低杆、加塞与巧粉 |
| 滚轮 / 右键 / `C` 切视角 | 双指缩放 / 点 🎥 图标 | 视角与缩放 |

---

基于 [MIT License](./LICENSE) 开源，欢迎提 Issue 或一起折腾。
