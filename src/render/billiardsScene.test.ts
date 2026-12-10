import { describe, expect, it } from 'vitest';
import { shouldHideOverheadLamp } from './billiardsScene';

describe('BilliardsScene overhead lamp visibility', () => {
  it('hides the overhead lamp during ball-in-hand regardless of camera height', () => {
    expect(shouldHideOverheadLamp('shooter', true, 0.6, 2.55)).toBe(true);
    expect(shouldHideOverheadLamp('shooter', true, 2.55, 2.55)).toBe(true);
    expect(shouldHideOverheadLamp('free', true, 0.9, 0.9)).toBe(true);
  });

  it('hides the overhead lamp in top camera mode and high camera elevations', () => {
    expect(shouldHideOverheadLamp('top', false, 2.55, 2.55)).toBe(true);
    expect(shouldHideOverheadLamp('top', false, 0.6, 2.55)).toBe(true);
    // Exiting ball-in-hand while camera is still descending through the lamp plane
    expect(shouldHideOverheadLamp('shooter', false, 2.1, 0.6)).toBe(true);
    // High free-orbit or pitched-up shooter camera
    expect(shouldHideOverheadLamp('free', false, 1.66, 1.66)).toBe(true);
    expect(shouldHideOverheadLamp('shooter', false, 0.9, 1.55)).toBe(true);
  });

  it('keeps the overhead lamp visible on low shooter and low free-orbit cameras', () => {
    expect(shouldHideOverheadLamp('shooter', false, 0.6, 0.6)).toBe(false);
    expect(shouldHideOverheadLamp('free', false, 0.9, 0.9)).toBe(false);
  });
});
