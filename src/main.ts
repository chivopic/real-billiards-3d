import './ui/styles.css';
import { AIDifficulty } from './ai/billiardsAI';
import { GameController, Locale } from './game/gameController';
import { AimAssistLevel } from './render/billiardsScene';
import { ClothTheme } from './render/textures';
import { GameMode, OpponentMode } from './rules/gameRules';

const el = <T extends HTMLElement>(id: string): T => {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing DOM element #${id}`);
  return node as T;
};

const canvasContainer = el<HTMLDivElement>('canvas-container');
let winModalDismissed = false;

// UI Elements (initialized BEFORE GameController so callbacks can safely access them)
const p0Slot = el<HTMLDivElement>('p0-slot');
const p1Slot = el<HTMLDivElement>('p1-slot');
const p0Name = el<HTMLSpanElement>('p0-name');
const p1Name = el<HTMLSpanElement>('p1-name');
const p0Group = el<HTMLDivElement>('p0-group');
const p1Group = el<HTMLDivElement>('p1-group');
const p0Balls = el<HTMLDivElement>('p0-balls');
const p1Balls = el<HTMLDivElement>('p1-balls');
const modePill = el<HTMLDivElement>('mode-pill');
const shotCounter = el<HTMLDivElement>('shot-counter');
const statusBanner = el<HTMLDivElement>('status-banner');
const settingsDrawer = el<HTMLElement>('settings-drawer');

const spinPanel = el<HTMLElement>('spin-panel');
const spinPad = el<HTMLDivElement>('spin-pad');
const spinDot = el<HTMLDivElement>('spin-dot');
const btnMobileSpin = el<HTMLButtonElement>('btn-mobile-spin');
const mobileSpinDot = el<HTMLSpanElement>('mobile-spin-dot');
const valVertSpin = el<HTMLElement>('val-vert-spin');
const valSideSpin = el<HTMLElement>('val-side-spin');
const elevationSlider = el<HTMLInputElement>('elevation-slider');
const valElevation = el<HTMLElement>('val-elevation');
const chalkBarFill = el<HTMLDivElement>('chalk-bar-fill');

const powerTrack = el<HTMLDivElement>('power-track');
const powerFill = el<HTMLDivElement>('power-fill');
const powerPct = el<HTMLDivElement>('power-pct');

const teleCut = el<HTMLSpanElement>('tele-cut');
const teleSpeed = el<HTMLSpanElement>('tele-speed');
const teleRpmV = el<HTMLSpanElement>('tele-rpm-v');
const teleRpmS = el<HTMLSpanElement>('tele-rpm-s');

const btnFineAim = el<HTMLButtonElement>('btn-fine-aim');
const btnCamera = el<HTMLButtonElement>('btn-camera');
const lblCamera = el<HTMLSpanElement>('lbl-camera');
const btnBih = el<HTMLButtonElement>('btn-ball-in-hand');
const btnConfirmBih = el<HTMLButtonElement>('btn-confirm-bih');
const btnSlowmo = el<HTMLButtonElement>('btn-slowmo');
const btnMute = el<HTMLButtonElement>('btn-mute');
const btnSettings = el<HTMLButtonElement>('btn-settings');
const btnHelp = el<HTMLButtonElement>('btn-help');
const helpModal = el<HTMLDivElement>('help-modal');
const helpText = Array.from(helpModal.querySelectorAll<HTMLElement>('[data-en]'), (node) => ({
  node,
  zh: node.textContent,
  en: node.dataset.en!,
}));
const winModal = el<HTMLDivElement>('win-modal');
const winTitle = el<HTMLDivElement>('win-title');
const winDesc = el<HTMLDivElement>('win-desc');

// Cached DOM keys so hot paths never thrash layout/innerHTML
let lastLocaleApplied: Locale | null = null;
let lastP0BallsKey = '';
let lastP1BallsKey = '';
let lastPowerPct = -1;
let lastCutText = '';

function handleFastTick(power: number, cutAngleDeg: number | null): void {
  const pct = Math.round(power * 100);
  if (pct !== lastPowerPct) {
    lastPowerPct = pct;
    powerFill.style.height = `${pct}%`;
    powerPct.textContent = `${pct}%`;
  }
  const cutText = cutAngleDeg !== null ? `${cutAngleDeg.toFixed(1)}°` : '--';
  if (cutText !== lastCutText) {
    lastCutText = cutText;
    teleCut.textContent = cutText;
  }
}

let controllerReady = false;
const controller = new GameController(
  canvasContainer,
  () => {
    if (controllerReady) renderHUD();
  },
  (power, cutAngleDeg) => {
    if (controllerReady) handleFastTick(power, cutAngleDeg);
  },
  () => helpModal.classList.contains('open') || winModal.classList.contains('open')
);
controllerReady = true;

// --- Interactive Spin Pad ---
let draggingSpin = false;
function updateSpinFromPointer(clientX: number, clientY: number): void {
  const rect = spinPad.getBoundingClientRect();
  const cx = rect.left + rect.width * 0.5;
  const cy = rect.top + rect.height * 0.5;
  const maxR = rect.width * 0.42;
  const nx = (clientX - cx) / maxR;
  const ny = -(clientY - cy) / maxR; // up is positive topspin
  controller.setTipOffset(nx, ny);
}

spinPad.addEventListener('pointerdown', (e) => {
  draggingSpin = true;
  spinPad.setPointerCapture(e.pointerId);
  updateSpinFromPointer(e.clientX, e.clientY);
});
spinPad.addEventListener('pointermove', (e) => {
  if (draggingSpin) updateSpinFromPointer(e.clientX, e.clientY);
});
spinPad.addEventListener('pointerup', () => {
  draggingSpin = false;
});
spinPad.addEventListener('pointercancel', () => {
  draggingSpin = false;
});

btnMobileSpin.addEventListener('click', () => {
  spinPanel.classList.toggle('mobile-open');
});

// Close mobile spin popover if user starts interacting with 3D table
canvasContainer.addEventListener('pointerdown', () => {
  if (spinPanel.classList.contains('mobile-open')) {
    spinPanel.classList.remove('mobile-open');
  }
});

el('btn-spin-reset').addEventListener('click', () => {
  controller.setTipOffset(0, 0);
  controller.setElevation(0);
  elevationSlider.value = '0';
});

elevationSlider.addEventListener('input', () => {
  controller.setElevation(Number(elevationSlider.value));
});

el('btn-chalk').addEventListener('click', () => {
  controller.chalkCue();
});

// --- Interactive Power Stroke Bar ---
let draggingPowerBar = false;
function updatePowerFromPointer(clientY: number): void {
  const rect = powerTrack.getBoundingClientRect();
  const ratio = 1 - (clientY - rect.top) / rect.height;
  controller.setPowerFromDrag(Math.max(0, Math.min(1, ratio)));
}

powerTrack.addEventListener('pointerdown', (e) => {
  if (!controller.canHumanInteract() || controller.match.ballInHand) return;
  draggingPowerBar = true;
  powerTrack.setPointerCapture(e.pointerId);
  updatePowerFromPointer(e.clientY);
});
powerTrack.addEventListener('pointermove', (e) => {
  if (draggingPowerBar) updatePowerFromPointer(e.clientY);
});
const releasePowerBar = () => {
  if (!draggingPowerBar) return;
  draggingPowerBar = false;
  controller.releasePowerDrag();
};
powerTrack.addEventListener('pointerup', releasePowerBar);
powerTrack.addEventListener('pointercancel', releasePowerBar);

// --- Top Controls & Settings Drawer ---
btnFineAim.addEventListener('click', () => controller.toggleFineAim());
btnCamera.addEventListener('click', () => controller.cycleCameraMode());
btnBih.addEventListener('click', () => controller.triggerPracticeBallInHand());
btnConfirmBih.addEventListener('click', () => controller.confirmBallInHand());
btnSlowmo.addEventListener('click', () => controller.setSlowMotion(!controller.settings.slowMotion));
btnMute.addEventListener('click', () => controller.toggleMute());
btnSettings.addEventListener('click', () => settingsDrawer.classList.toggle('open'));

function openModal(modal: HTMLElement): void {
  if (modal.classList.contains('open')) return;
  modal.classList.add('open');
  modal.focus();
}

window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || e.repeat) return;
  if (helpModal.classList.contains('open')) helpModal.classList.remove('open');
  else settingsDrawer.classList.remove('open');
});

btnHelp.addEventListener('click', () => openModal(helpModal));
el('btn-help-close').addEventListener('click', () => helpModal.classList.remove('open'));
helpModal.addEventListener('click', (e) => {
  if (e.target === helpModal) helpModal.classList.remove('open');
});

el('btn-win-close').addEventListener('click', () => {
  winModalDismissed = true;
  winModal.classList.remove('open');
});
el('btn-win-rematch').addEventListener('click', () => {
  winModalDismissed = false;
  winModal.classList.remove('open');
  controller.startNewMatch(controller.settings.mode, controller.settings.opponent);
});

el('btn-locale').addEventListener('click', () => {
  controller.setLocale(controller.settings.locale === 'zh' ? 'en' : 'zh');
});

el('btn-restart').addEventListener('click', () => {
  winModalDismissed = false;
  controller.startNewMatch(controller.settings.mode, controller.settings.opponent);
  settingsDrawer.classList.remove('open');
});

// Segmented setting buttons
const modeButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-mode]'));
const oppButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-opp]'));
const diffButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-diff]'));
const clothButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-cloth]'));
const assistButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-assist]'));

modeButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    winModalDismissed = false;
    controller.startNewMatch(btn.dataset.mode as GameMode, controller.settings.opponent);
  });
});

oppButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    winModalDismissed = false;
    controller.startNewMatch(controller.settings.mode, btn.dataset.opp as OpponentMode);
  });
});

diffButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    controller.setAIDifficulty(btn.dataset.diff as AIDifficulty);
  });
});

clothButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    controller.setClothTheme(btn.dataset.cloth as ClothTheme);
  });
});

assistButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    controller.setAimAssist(btn.dataset.assist as AimAssistLevel);
  });
});

function renderMiniBalls(
  container: HTMLElement,
  badges: Array<{ id: number; color: string; isStripe: boolean; pocketed: boolean }>,
  prevKey: string
): string {
  const nextKey = badges.map((b) => `${b.id}:${b.pocketed ? 1 : 0}`).join(',');
  if (nextKey === prevKey) return prevKey;
  container.innerHTML = badges
    .map(
      (b) =>
        `<div class="mini-ball ${b.isStripe ? 'stripe' : 'solid'} ${b.pocketed ? 'pocketed' : ''}" style="--ball-color:${b.color}"><span>${b.id}</span></div>`
    )
    .join('');
  return nextKey;
}

function applyLocaleText(locale: Locale): void {
  const zh = locale === 'zh';
  el('brand-sub').textContent = zh ? '真实3D台球物理引擎' : '3D Rigid-Body Pool Sim';
  el('lbl-fine').textContent = zh ? '微调' : 'Fine';
  el('lbl-settings').textContent = zh ? '设置' : 'Settings';
  el('lbl-slowmo').textContent = zh ? '慢动作' : 'Slow-Mo';
  el('lbl-bih').textContent = zh ? '摆母球' : 'Move Cue';
  el('lbl-confirm-bih').textContent = zh ? '确认摆放母球' : 'Confirm Cue Ball';
  el('lbl-drawer-title').textContent = zh ? '比赛与模拟设置' : 'Match & Simulation';
  el('lbl-mode').textContent = zh ? '游戏模式' : 'Game Mode';
  el('lbl-opponent').textContent = zh ? '对战模式' : 'Opponent';
  el('lbl-ai-diff').textContent = zh ? 'AI 难度' : 'AI Difficulty';
  el('lbl-cloth').textContent = zh ? '台呢颜色' : 'Cloth Felt';
  el('lbl-assist').textContent = zh ? '瞄准辅助线' : 'Aim Guide';
  el('lbl-restart').textContent = zh ? '重新开局 / 重新摆球' : 'New Rack / Restart';
  const spinTitle = zh ? '母球打点 & 加塞' : 'Cue Tip Spin Lab';
  el('lbl-spin-title').textContent = spinTitle;
  btnMobileSpin.title = spinTitle;
  btnMobileSpin.setAttribute('aria-label', zh ? '母球打点与加塞' : 'Cue tip position and spin');
  spinPad.title = zh ? '点击或拖动设置高杆/低杆/左右塞' : 'Click or drag to set follow, draw or sidespin';
  powerTrack.title = zh ? '向下或向上拖动蓄力，松手即出杆' : 'Drag up or down to charge. Release to shoot.';
  for (const text of helpText) text.node.textContent = zh ? text.zh : text.en;
  el('btn-spin-reset').textContent = zh ? '归中' : 'Reset';
  el('lbl-vert-spin').textContent = zh ? '高低杆:' : 'Follow/Draw:';
  el('lbl-side-spin').textContent = zh ? '加塞:' : 'English:';
  el('lbl-miscue-hint').textContent = zh ? '红虚线外易滑杆' : 'Outside dashed = miscue';
  el('lbl-elevation').textContent = zh ? '球杆仰角 (扎杆弧线)' : 'Cue Elevation (Massé)';
  el('lbl-chalk').textContent = zh ? '擦巧粉 (K)' : 'Chalk (K)';
  el('lbl-power').textContent = zh ? '拉杆出球' : 'Power';
  el('lbl-cut').textContent = zh ? '切角' : 'Cut';
  el('lbl-speed').textContent = zh ? '初速' : 'Speed';
  el('lbl-rpm-v').textContent = zh ? '高低转' : 'Top/Draw';
  el('lbl-rpm-s').textContent = zh ? '侧旋转' : 'Sidespin';

  el('mode-8ball').textContent = zh ? '8球' : '8-Ball';
  el('mode-9ball').textContent = zh ? '9球' : '9-Ball';
  el('mode-practice').textContent = zh ? '练习室' : 'Practice';
  el('opp-ai').textContent = zh ? '人机对战' : 'vs AI';
  el('opp-local').textContent = zh ? '本地双人' : '2P Local';
  el('diff-easy').textContent = zh ? '休闲' : 'Casual';
  el('diff-medium').textContent = zh ? '俱乐部' : 'Club';
  el('diff-pro').textContent = zh ? '职业' : 'Pro';
  el('cloth-blue').textContent = zh ? '赛用蓝' : 'Tour Blue';
  el('cloth-green').textContent = zh ? '经典绿' : 'Emerald';
  el('cloth-red').textContent = zh ? '酒红' : 'Burgundy';
  el('assist-full').textContent = zh ? '完整' : 'Full';
  el('assist-short').textContent = zh ? '短线' : 'Short';
  el('assist-off').textContent = zh ? '拟真关闭' : 'Off';
}

function renderHUD(): void {
  const { settings, match } = controller;
  const zh = settings.locale === 'zh';

  if (lastLocaleApplied !== settings.locale) {
    lastLocaleApplied = settings.locale;
    applyLocaleText(settings.locale);
  }

  // Camera & toggle button states
  const camLabels = {
    shooter: zh ? '击球视角' : 'Shooter',
    top: zh ? '俯视战术' : 'Top 2D',
    free: zh ? '自由环绕' : 'Free Orbit',
  };
  lblCamera.textContent = camLabels[controller.scene3d.cameraMode];
  btnFineAim.classList.toggle('active', controller.fineAimMode);
  btnSlowmo.classList.toggle('active', settings.slowMotion);
  btnMute.textContent = controller.sound.muted ? '🔇' : '🔊';
  btnBih.style.display = settings.mode === 'practice' ? 'inline-flex' : 'none';

  const showConfirmBih = match.ballInHand && controller.canHumanInteract();
  btnConfirmBih.style.display = showConfirmBih ? 'inline-flex' : 'none';

  modeButtons.forEach((b) => b.classList.toggle('active', b.dataset.mode === settings.mode));
  oppButtons.forEach((b) => b.classList.toggle('active', b.dataset.opp === settings.opponent));
  diffButtons.forEach((b) => b.classList.toggle('active', b.dataset.diff === settings.aiDifficulty));
  clothButtons.forEach((b) => b.classList.toggle('active', b.dataset.cloth === settings.clothTheme));
  assistButtons.forEach((b) => b.classList.toggle('active', b.dataset.assist === settings.aimAssist));

  // Scoreboard
  p0Slot.classList.toggle('active', match.currentPlayer === 0 && match.winner === null);
  p1Slot.classList.toggle('active', match.currentPlayer === 1 && match.winner === null);
  p1Slot.style.display = settings.mode === 'practice' ? 'none' : 'flex';

  p0Name.textContent = zh ? match.players[0].zhName : match.players[0].name;
  p1Name.textContent = zh ? match.players[1].zhName : match.players[1].name;
  p0Group.textContent = controller.getBallGroupLabel(0);
  p1Group.textContent = controller.getBallGroupLabel(1);

  lastP0BallsKey = renderMiniBalls(p0Balls, controller.getBallBadgesForPlayer(0), lastP0BallsKey);
  lastP1BallsKey = renderMiniBalls(p1Balls, controller.getBallBadgesForPlayer(1), lastP1BallsKey);

  modePill.textContent =
    settings.mode === '8ball'
      ? zh
        ? '标准 8球'
        : 'WPA 8-Ball'
      : settings.mode === '9ball'
      ? zh
        ? '标准 9球'
        : 'WPA 9-Ball'
      : zh
      ? '自由练习室'
      : 'Practice Lab';
  shotCounter.textContent = zh ? `第 ${match.shotCount} 杆` : `Shot #${match.shotCount}`;

  // Status Banner
  statusBanner.classList.remove('foul', 'good');
  if (showConfirmBih) {
    statusBanner.classList.add('good');
    statusBanner.textContent = match.behindHeadString
      ? zh
        ? '✋ 自由球：拖动/点击开球线后方空位摆放母球'
        : '✋ Ball in Hand: Drag/click behind the head string to place'
      : zh
      ? '✋ 自由球：拖动/点击台面任意空位摆放母球'
      : '✋ Ball in Hand: Drag/click any open spot to place cue ball';
  } else if (match.players[match.currentPlayer].isAI && match.winner === null) {
    statusBanner.textContent = zh ? '🤖 AI 正在分析球局与线路...' : '🤖 AI is lining up its shot...';
  } else if (match.lastOutcome) {
    if (match.lastOutcome.foul) statusBanner.classList.add('foul');
    else if (match.lastOutcome.continueTurn && match.shotCount > 0) statusBanner.classList.add('good');
    statusBanner.textContent = zh
      ? match.lastOutcome.statusMessageZh
      : match.lastOutcome.statusMessage;
  } else {
    statusBanner.textContent = controller.scene3d.isMobile
      ? zh
        ? '开球！单指拖动瞄准，双指缩放，拖动右侧力度条出杆。'
        : 'Break! Drag to aim, pinch to zoom, slide power bar to shoot.'
      : zh
      ? '开球！左键拖动瞄准（Shift/微调），长按空格或拖动右侧力度条出杆。'
      : 'Break shot! Drag to aim (Shift/Fine), hold Space or drag power bar to shoot.';
  }

  // Spin Pad & Mobile Trigger dot
  const { tipX, tipY } = controller.getTipOffset();
  const dotLeft = `${50 + tipX * 42}%`;
  const dotTop = `${50 - tipY * 42}%`;
  spinDot.style.left = dotLeft;
  spinDot.style.top = dotTop;
  mobileSpinDot.style.left = `${50 + tipX * 36}%`;
  mobileSpinDot.style.top = `${50 - tipY * 36}%`;

  const vertLabel =
    Math.abs(tipY) < 0.08
      ? zh
        ? '中杆'
        : 'Stun'
      : tipY > 0
      ? `${zh ? '高杆' : 'Top'} +${Math.round(tipY * 100)}%`
      : `${zh ? '低杆' : 'Draw'} ${Math.round(tipY * 100)}%`;
  const sideLabel =
    Math.abs(tipX) < 0.08
      ? zh
        ? '无塞'
        : 'Center'
      : tipX > 0
      ? `${zh ? '右塞' : 'Right'} +${Math.round(tipX * 100)}%`
      : `${zh ? '左塞' : 'Left'} ${Math.round(tipX * 100)}%`;
  valVertSpin.textContent = vertLabel;
  valSideSpin.textContent = sideLabel;

  const elev = Math.round(controller.getElevation());
  valElevation.textContent = `${elev}°`;
  if (Number(elevationSlider.value) !== elev) {
    elevationSlider.value = String(elev);
  }

  chalkBarFill.style.width = `${Math.round(controller.getChalkLevel() * 100)}%`;

  // Power & cut fast sync
  const preview = controller.getLastAimPreview();
  handleFastTick(
    controller.getCurrentPower(),
    preview && preview.hitType === 'ball' ? preview.cutAngleDeg : null
  );

  // Shot Telemetry
  const tel = controller.getLastTelemetry();
  if (tel) {
    teleSpeed.textContent = `${tel.initialSpeedMs.toFixed(2)} m/s`;
    teleRpmV.textContent = `${tel.topspinRpm >= 0 ? '+' : ''}${Math.round(tel.topspinRpm)} rpm`;
    teleRpmS.textContent = `${tel.sidespinRpm >= 0 ? '+' : ''}${Math.round(tel.sidespinRpm)} rpm`;
  } else {
    teleSpeed.textContent = '--';
    teleRpmV.textContent = '--';
    teleRpmS.textContent = '--';
  }

  // Winner Modal
  if (match.winner !== null && !winModalDismissed) {
    const winnerPlayer = match.players[match.winner];
    winTitle.textContent = zh
      ? `🏆 ${winnerPlayer.zhName} 获胜！`
      : `🏆 ${winnerPlayer.name} Wins!`;
    winDesc.textContent = zh
      ? match.lastOutcome?.statusMessageZh ?? ''
      : match.lastOutcome?.statusMessage ?? '';
    el('btn-win-close').textContent = zh ? '查看台面' : 'Inspect Table';
    el('btn-win-rematch').textContent = zh ? '再来一局' : 'Play Again';
    openModal(winModal);
  }
}

renderHUD();
