import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameController } from './gameController';

vi.mock('../render/billiardsScene', () => ({
  BilliardsScene: class {
    renderer = { domElement: new EventTarget() };
    cameraMode = 'shooter';
    syncBalls() {}
    updateCueStick() {}
    updateAimGuides() {}
    updatePlacementOverlay() {}
    updateCamera() {}
    render() {}
    dispose() {}
  },
}));

describe('GameController keyboard input', () => {
  let game: GameController;
  let frame: FrameRequestCallback;
  let modalOpen: boolean;

  beforeEach(() => {
    vi.stubGlobal('window', new EventTarget());
    vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false, activeElement: null }));
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      frame = callback;
      return 1;
    });
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    modalOpen = false;
    const container = { classList: { toggle: vi.fn() } } as unknown as HTMLElement;
    game = new GameController(container, undefined, undefined, () => modalOpen);
    game.sound.muted = true;
  });

  afterEach(() => {
    game.destroy();
    vi.unstubAllGlobals();
  });

  function key(code: string, type = 'keydown', repeat = false): boolean {
    const event = new Event(type, { cancelable: true });
    Object.assign(event, { code, repeat, key: code === 'ShiftLeft' ? 'Shift' : code });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  }

  it.each(['modal', 'control'])('leaves shortcuts to the active %s', (target) => {
    const chalk = vi.spyOn(game, 'chalkCue');
    modalOpen = target === 'modal';
    if (!modalOpen) Object.assign(document, { activeElement: { matches: () => true } });
    key('KeyC');
    key('KeyK');
    expect(key('Space')).toBe(false);
    expect(game.getCurrentPower()).toBe(0);
    expect(game.scene3d.cameraMode).toBe('shooter');
    expect(chalk).not.toHaveBeenCalled();
  });

  it.each(['focusin', 'blur', 'visibilitychange'])('drops held keys and charge on %s', (type) => {
    const preview = game.getLastAimPreview();
    key('KeyA');
    key('ShiftLeft');
    key('Space');
    expect(game.getCurrentPower()).toBeGreaterThan(0);
    (type === 'blur' ? window : document).dispatchEvent(new Event(type));
    expect(game.getCurrentPower()).toBe(0);

    // Focus returned while the physical keys were still down.
    key('KeyA', 'keydown', true);
    key('Space', 'keydown', true);
    key('Space', 'keyup');
    frame(performance.now() + 50);
    frame(performance.now() + 100);
    expect(game.getLastAimPreview()).toBe(preview);
    expect(game.getLastTelemetry()).toBeNull();
    expect(game.getCurrentPower()).toBe(0);
  });

  it('cancels release behind a modal and still accepts a fresh shot', () => {
    key('Space');
    modalOpen = true;
    key('Space', 'keyup');
    expect(game.getCurrentPower()).toBe(0);
    modalOpen = false;
    expect(key('Space')).toBe(true);
    key('Space', 'keyup');
    frame(performance.now() + 50);
    frame(performance.now() + 100);
    expect(game.getLastTelemetry()).not.toBeNull();
  });
});
