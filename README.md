<div align="center">

# 🎱 CueCraft 3D — Realistic 3D Billiards Simulator

**基于自研 3D 刚体台球物理引擎、Three.js 程序化渲染与 Web Audio 实时声学合成的拟真台球模拟项目**

*A physically grounded 3D pool & billiards simulator featuring true 3D spin dynamics, WPA 8-Ball / 9-Ball rules, AI opponent, procedural PBR visuals, and synthesized acoustics — with zero external media assets.*

[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Three.js](https://img.shields.io/badge/Three.js-0.174-000000?logo=threedotjs&logoColor=white)](https://threejs.org/)
[![Vite](https://img.shields.io/badge/Vite-6.2-646CFF?logo=vite&logoColor=white)](https://vitejs.dev/)
[![Vitest](https://img.shields.io/badge/Vitest-10%20Physics%20%26%20Rules%20Tests-6E9F18?logo=vitest&logoColor=white)](https://vitest.dev/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)
[![Live Demo](https://img.shields.io/badge/Live%20Demo-real--billiards--3d.vercel.app-000000?logo=vercel&logoColor=white)](https://real-billiards-3d.vercel.app)
[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fchivopic%2Freal-billiards-3d)

[在线试玩](https://real-billiards-3d.vercel.app) · [核心特性](#-核心特性) · [物理模型](#-物理引擎与真实杆法) · [快速开始](#-快速开始) · [操作指南](#-操作指南) · [项目架构](#-项目架构) · [测试验证](#-测试验证)

<br />

<img src="./docs/preview.png" alt="CueCraft 3D 实机渲染预览" width="920" />

</div>

---

## ✨ 核心特性

### 🔬 1. 独立 3D 刚体台球物理引擎（非 2D 玩具弹性球）
- **WPA 9 英尺赛用标准尺寸**：球台有效台面 $2.54\text{ m} \times 1.27\text{ m}$，标准酚醛球径 $57.15\text{ mm}$、球重 $170\text{ g}$，所有参数均采用真实 SI 国际单位制。
- **480 Hz 固定步长迭代求解**：多轮接触迭代解算密集开球三角阵，全力开球（$>9\text{ m/s}$）零穿模、零重叠、零数值发散。
- **完整 3D 运动状态**：每颗球独立维护位置 $\mathbf{p}$、线速度 $\mathbf{v}$、三维角速度 $\boldsymbol{\omega} = (\omega_x, \omega_y, \omega_z)$ 与四元数姿态 $\mathbf{q}$，球面数字、花色与母球 6 点红点（Measles）严格随物理自旋实时滚动。
- **精确袋口几何与跌落力学**：6 个标准袋口由 12 段斜角胶边（Pocket Jaws）与光滑圆角袋口构成，进袋后触发重力倾翻、袋筒内壁碰撞与落袋沉降。

### 🏆 2. 完整赛事规则与三档 AI 对手
- **标准 8 球（黑八）**：15 球规范摆球（黑八居中、底角一全一花）、开球 4 库/进球判定、开放球局分色、先击目标球与碰库判定、自由球（含开球洗袋线后自由球）以及黑八合法/犯规胜负判定。
- **标准 9 球**：1 号顶球 + 9 号居中的菱形摆球，强制先击台面最小号球，支持合法组合/借力提前打进 9 号球直接获胜，犯规进 9 号球自动复位。
- **自由练习室（Practice Lab）**：支持随时自由摆放母球、$0.32\times$ **慢动作回放**观察母球旋转曲线、连进统计，以及实时遥测数据（切角、出杆初速、高低转 RPM、侧旋 RPM）。
- **智能 AI（休闲 / 俱乐部 / 职业）**：遍历所有合法目标球与 6 个袋口，计算精确幽灵球击打点、球路遮挡检测、切角评分、位置杆法（拉杆防洗袋/跟进），无进攻机会时自动转入防守击球，并支持自由球智能选位。

### 🎨 3. 零外部资源的程序化 3D 画面与 Web Audio 声学
- **全程序化 PBR 纹理**：Canvas 实时生成 0–15 号 Aramith 赛用球贴图（母球自带 Pro-Cup 6 点红点便于肉眼观察旋转）、Simonis 赛用蓝 / 经典翠绿 / 酒红三种可切换台呢织纹与法线凹凸贴图、胡桃木库边、18 颗珍珠瞄准星与黄铜袋口包角。
- **三种视角无缝平滑过渡**：击球第一视角（跟拍出杆自动拉高观局） / 俯视 2D 战术视角 / 自由 3D 环绕视角。
- **实时合成台球音效**：基于 Web Audio API 根据撞击速度与台面左右声像实时合成酚醛球双峰清脆撞击声、皮头击球与滑杆声、库边低沉橡胶闷响、落袋声与擦巧粉声。
- **中 / 英双语 HUD**：毛玻璃暗色球房界面，支持一键切换中文 / English，内置母球打点器、球杆仰角调节、巧粉损耗机制与三档瞄准辅助线（完整 / 短线 / 拟真关闭）。

---

## ⚙️ 物理引擎与真实杆法

引擎（[`src/physics/engine.ts`](./src/physics/engine.ts)）将经典台球刚体动力学直接落地为无魔法 hack 的物理方程，所有真实杆法均自然涌现：

| 物理现象 / 杆法 | 数学与物理机制 | 游戏内体验 |
| :--- | :--- | :--- |
| **滑行 → 纯滚动过渡** | 接触点滑移速度 $\mathbf{v}_c = \mathbf{v}_{\text{horiz}} + \boldsymbol{\omega} \times (0, -R, 0)$，滑移摩擦 $\mu_s = 0.20$ 产生力矩 $\boldsymbol{\tau} = \mathbf{r}_c \times \mathbf{F}_f$ | 中杆定球滑行后精确收敛至经典解析解 $v_{\text{roll}} = \frac{5}{7}v_0$ |
| **高杆（Follow）与低杆（Draw）** | 离轴击打高度 $b$ 产生角速度 $\omega = \frac{5}{2}\frac{b}{R^2}v_0$；自然滚球高度恰为打击中心 $b = \frac{2}{5}R$ | 撞击直球后，高杆向前加速跟进，中杆急停定球，低杆强力倒退拉回 |
| **左右加塞（English）碰库变向** | 垂直自旋 $\omega_y$ 在库边接触点产生切向速度 $R\omega_y$，库边橡胶摩擦 $\mu_c = 0.24$ 施加切向冲量与反作用力矩 | 垂直撞库加右塞明显向右弹出，左塞严格镜像向左弹出；顺塞加速加角，反塞减速收角 |
| **抬杆扎杆弧线（Massé Swerve）** | 抬高球杆仰角 $\phi$ 并偏心加塞时，冲量产生沿前进轴的滚转分量 $\omega_{\parallel}$，引起侧向滑移摩擦 | 抬高仰角 + 强左右塞可打出真实绕障弧线球 |
| **让点（Squirt）与齿轮效应（Throw）** | 加塞击球触发真实微小前节让点偏移；球球碰撞切向摩擦 $\mu_{bb}$ 传递切角与旋转偏移 | 贴近真实球杆手感，重塞需微调瞄准补偿 |
| **巧粉与滑杆（Miscue）** | 打点超出红虚线安全半径且巧粉不足时，发力击球会触发能量骤降与失控偏飞 | 按 `K` 随时擦巧粉，防止强力极限加塞滑杆 |

---

## 🚀 快速开始

### 环境要求
- **Node.js** >= 18（已在 Node 26 / npm 11 验证）
- 支持 WebGL 的现代浏览器（Chrome / Edge / Firefox / Safari）

### 安装与启动

```bash
# 1. 克隆仓库
git clone https://github.com/chivopic/real-billiards-3d.git
cd real-billiards-3d

# 2. 安装依赖
npm install

# 3. 启动本地开发服务器
npm run dev
```

打开浏览器访问终端输出的地址（默认 `http://localhost:5173`）即可开始打球。

### 部署到 Vercel

仓库已内置 [`vercel.json`](./vercel.json)（Vite 框架配置、静态资源强缓存与 SPA 路由回退），可直接点击顶部 **Deploy with Vercel** 按钮，或在 Vercel 控制台导入 `chivopic/real-billiards-3d` 零配置上线；也可以本地执行：

```bash
npx vercel login
npx vercel --prod
```

### 常用命令

```bash
npm run dev       # 启动 Vite 本地热更新开发服务器
npm test          # 运行 Vitest 物理定律、规则与 AI 单元测试
npm run build     # 执行 TypeScript 严格类型检查并构建生产包 (dist/)
npm run preview   # 本地预览生产构建产物
```

---

## 🎮 操作指南

| 操作 | 说明 |
| :--- | :--- |
| **鼠标左键拖动** | 水平旋转瞄准方向，上下微调视角俯仰（俯视视角下直接指向目标） |
| **`Shift` + 左键拖动** | **5 倍超精细微调**瞄准，适合长台薄球 |
| **`A` / `D` 或 `←` / `→`** | 键盘精准旋转瞄准（配合 `Shift` 微调） |
| **长按 `Space`（空格）** | 平滑拉杆蓄力，松开即击球（蓄力中按 `Esc` 可取消） |
| **右侧力度条拖动** | 按住上下拖动蓄力，松手出杆（兼容触控） |
| **左下角母球打点器** | 拖动红点设置 **高杆 / 低杆 / 左塞 / 右塞**，点击「归中」一键复位 |
| **球杆仰角滑块** | 调节 $0^\circ\text{–}45^\circ$ 杆尾仰角，配合加塞打出扎杆弧线 |
| **鼠标滚轮 / 右键拖动** | 缩放视距 / 自由环绕观察球局 |
| **`C` 键** | 一键循环切换视角（击球视角 / 俯视战术 / 自由环绕） |
| **`K` 键** | 给皮头擦巧粉，补满防滑杆耐久 |

> 💡 **进阶体验小技巧**：打开右上角「⚙ 设置」切换至 **练习室** 并开启顶部 **⏱ 慢动作**，在左下角把打点拉到底部低杆或抬高仰角加右塞，可以清晰看到母球 6 点红点在台呢上由滑行倒转过渡为纯滚动的全过程！

---

## 🗂️ 项目架构

```text
real-billiards-3d/
├── docs/
│   └── preview.png             # 实机 WebGL 渲染预览图
├── src/
│   ├── physics/                # 纯 TypeScript 3D 刚体台球物理引擎（零渲染依赖）
│   │   ├── constants.ts        # WPA 球台/球体 SI 物理常数与 Aramith 球色表
│   │   ├── types.ts            # 球状态、事件、击球参数与遥测类型定义
│   │   ├── tableGeometry.ts    # 精确 6 袋口与 12 段斜角胶边几何生成
│   │   ├── engine.ts           # 480Hz 刚体动力学、碰撞迭代与袋口重力核心
│   │   ├── racks.ts            # 8 球三角阵 / 9 球菱形阵 / 练习阵摆球
│   │   ├── aiming.ts           # 扫掠圆射线检测：幽灵球、目标线与 90° 定球切线
│   │   └── engine.test.ts      # 物理定律单元测试（定球/高低杆/加塞/扎杆/开球）
│   ├── rules/
│   │   ├── gameRules.ts        # WPA 8 球 / 9 球 / 练习室完整规则状态机
│   │   └── gameRules.test.ts   # 赛事规则与职业 AI 准度测试
│   ├── ai/
│   │   └── billiardsAI.ts      # 幽灵球选球、遮挡检测、三档精度与自由球选位 AI
│   ├── render/
│   │   ├── textures.ts         # 程序化 Aramith 球面、Simonis 台呢与胡桃木贴图
│   │   └── billiardsScene.ts   # Three.js 场景、灯光、球台、球杆动画与多模式相机
│   ├── audio/
│   │   └── soundEngine.ts      # Web Audio 程序化台球声学合成与立体声定位
│   ├── game/
│   │   └── gameController.ts   # 主循环、输入控制、AI 调度与 HUD 状态协调
│   ├── ui/
│   │   └── styles.css          # 暗色毛玻璃球房 HUD 样式
│   └── main.ts                 # 应用入口与交互面板绑定
├── index.html
├── LICENSE                     # MIT 开源协议
├── package.json
├── tsconfig.json
└── vite.config.ts
```

---

## 🧪 测试验证

项目核心物理规律与赛事规则均由自动化单元测试守护，运行 `npm test` 将验证以下 10 项关键用例：

- ✅ 中杆定球滑行衰减后精确收敛至经典解析速度 $\frac{5}{7}v_0$
- ✅ 打击中心（$b = 0.4 R$）击球瞬间达成零滑移纯滚动
- ✅ 直球碰撞后高杆（Follow）、中杆（Stun）、低杆（Draw）位移严格有序且低杆真实倒退
- ✅ 左塞 / 右塞垂直撞库反弹角达到真实范围（$12^\circ\text{–}32^\circ$）且严格镜像对称（误差 $<0.1^\circ$）
- ✅ 抬高仰角加塞产生真实侧向弧线偏移（Massé Swerve）
- ✅ 底袋与中袋稳定进袋与落袋状态转换
- ✅ 8 球与 9 球满力度开球零穿模、零 `NaN`、全部球体收敛于合法台面边界内
- ✅ 8 球分色/犯规/黑八胜负、9 球先击最小号球与合法组合进 9 号球获胜判定
- ✅ 职业档 AI 幽灵球计算与稳定进球能力

---

## 📄 开源协议

本项目基于 [MIT License](./LICENSE) 开源，欢迎自由使用、学习物理引擎实现、二次开发与贡献改进！
