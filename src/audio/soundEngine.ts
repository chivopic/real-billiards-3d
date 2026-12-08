import { TABLE } from '../physics/constants';
import { PhysicsEvent } from '../physics/types';

/**
 * Procedural Web Audio billiards acoustic synthesizer.
 * Zero external audio assets required — models real phenolic ball clacks,
 * leather cue tip strikes, miscue clanks, rubber cushion thuds, pocket drops, and chalking.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  public muted = false;
  private lastBallClackTime = 0;

  public unlock(): void {
    if (this.muted) return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 0.6;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  public playEvents(events: PhysicsEvent[]): void {
    if (this.muted || events.length === 0) return;
    this.unlock();
    if (!this.ctx) return;

    for (const ev of events) {
      const pan = Math.max(-0.85, Math.min(0.85, ev.x / TABLE.HALF_LENGTH));
      switch (ev.type) {
        case 'cue_strike':
          this.playCueStrike(ev.speed, pan, Boolean(ev.miscue));
          break;
        case 'ball_ball':
          this.playBallClack(ev.speed, pan);
          break;
        case 'ball_cushion':
          this.playCushionThud(ev.speed, pan);
          break;
        case 'ball_pocket_drop':
          this.playPocketDrop(ev.speed, pan);
          break;
        case 'ball_pocketed':
          this.playPocketSettle(pan);
          break;
      }
    }
  }

  private createPanner(pan: number): AudioNode {
    const ctx = this.ctx!;
    if (typeof ctx.createStereoPanner === 'function') {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      p.connect(ctx.destination);
      return p;
    }
    return ctx.destination;
  }

  private playCueStrike(speed: number, pan: number, miscue: boolean): void {
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const dest = this.createPanner(pan);
    const gainLevel = Math.max(0.08, Math.min(0.75, speed / 7.5));

    // Crisp wood-tip transient oscillator
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = miscue ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(miscue ? 1350 : 520 + speed * 38, now);
    osc.frequency.exponentialRampToValueAtTime(miscue ? 420 : 120, now + (miscue ? 0.09 : 0.045));

    g.gain.setValueAtTime(gainLevel, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (miscue ? 0.11 : 0.055));

    osc.connect(g);
    g.connect(dest);
    osc.start(now);
    osc.stop(now + 0.12);

    // Subtle leather-tip click burst
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = miscue ? 3400 : 1650;
      filter.Q.value = 2.4;

      const ng = ctx.createGain();
      ng.gain.setValueAtTime(gainLevel * 0.55, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.032);

      src.connect(filter);
      filter.connect(ng);
      ng.connect(dest);
      src.start(now);
      src.stop(now + 0.04);
    }
  }

  private playBallClack(speed: number, pan: number): void {
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    // Prevent audio saturation during explosive 15-ball break
    if (now - this.lastBallClackTime < 0.008 && speed < 1.5) return;
    this.lastBallClackTime = now;

    const dest = this.createPanner(pan);
    const amp = Math.max(0.03, Math.min(0.78, Math.pow(speed / 6.5, 0.78)));

    // Phenolic resin balls have sharp high-frequency dual-mode ringing (~2.4kHz & ~4.7kHz)
    const freqs = [2380 + (Math.random() - 0.5) * 140, 4650 + (Math.random() - 0.5) * 240];
    for (let i = 0; i < freqs.length; i++) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freqs[i], now);
      osc.frequency.exponentialRampToValueAtTime(freqs[i] * 0.86, now + 0.028);

      const modeAmp = amp * (i === 0 ? 0.62 : 0.34);
      g.gain.setValueAtTime(modeAmp, now);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.032);

      osc.connect(g);
      g.connect(dest);
      osc.start(now);
      osc.stop(now + 0.036);
    }

    // Crisp micro-impulse noise transient
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 1800;

      const ng = ctx.createGain();
      ng.gain.setValueAtTime(amp * 0.45, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.015);

      src.connect(hp);
      hp.connect(ng);
      ng.connect(dest);
      src.start(now);
      src.stop(now + 0.02);
    }
  }

  private playCushionThud(speed: number, pan: number): void {
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const dest = this.createPanner(pan);
    const amp = Math.max(0.03, Math.min(0.55, speed / 7.0));

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145 + speed * 8, now);
    osc.frequency.exponentialRampToValueAtTime(58, now + 0.085);

    g.gain.setValueAtTime(amp, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.095);

    osc.connect(g);
    g.connect(dest);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  private playPocketDrop(speed: number, pan: number): void {
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const dest = this.createPanner(pan);
    const amp = Math.max(0.14, Math.min(0.45, speed / 5.0));

    // Soft leather pocket rattle
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.exponentialRampToValueAtTime(78, now + 0.14);

    g.gain.setValueAtTime(amp, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

    osc.connect(g);
    g.connect(dest);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  private playPocketSettle(pan: number): void {
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const dest = this.createPanner(pan);

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(128, now);
    osc.frequency.exponentialRampToValueAtTime(64, now + 0.09);
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

    osc.connect(g);
    g.connect(dest);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  public playChalk(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx || !this.noiseBuffer) return;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      const start = now + i * 0.09;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 3200 + i * 450;
      bp.Q.value = 3.2;

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(0.16, start + 0.025);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.08);

      src.connect(bp);
      bp.connect(g);
      g.connect(ctx.destination);
      src.start(start);
      src.stop(start + 0.085);
    }
  }
}
