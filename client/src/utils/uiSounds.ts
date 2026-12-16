/**
 * Micro-feedback sonoro sintetizado via Web Audio API (inspirado em Bencho).
 * Zero arquivos externos; desativado por padrao para nao interferir na trilha de RPG,
 * podendo ser ativado a qualquer momento pelo usuario.
 */

const STORAGE_KEY = 'ambiencia_ui_sounds';

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    try {
      audioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function isUiSoundsEnabled(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setUiSoundsEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
}

function playTone(
  freq: number,
  durationSec: number,
  gainPeak: number,
  type: OscillatorType = 'sine',
  endFreq?: number
): void {
  if (!isUiSoundsEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq) {
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + durationSec);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.01);
  } catch {
    // Non-fatal
  }
}

export const uiSounds = {
  tap(): void {
    playTone(520, 0.022, 0.035, 'triangle', 340);
  },
  sceneSwitch(): void {
    playTone(392, 0.075, 0.04, 'sine', 523.25);
  },
  pulse(): void {
    playTone(660, 0.085, 0.03, 'sine', 880);
  },
  success(): void {
    playTone(587.33, 0.065, 0.035, 'sine', 783.99);
  },
};
