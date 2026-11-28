export type SoundEffect =
  | 'move'
  | 'capture'
  | 'build'
  | 'spawn'
  | 'explosion'
  | 'portal'
  | 'click'
  | 'turnStart'
  | 'victory'
  | 'coin';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private volume = 0.6;

  setConfig(muted: boolean, volume: number): void {
    this.muted = muted;
    this.volume = Math.max(0, Math.min(1, volume));
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || this.volume <= 0.01) return null;
    if (typeof window === 'undefined') return null;
    const ua = (navigator as unknown as { userActivation?: { hasBeenActive?: boolean } }).userActivation;
    if (ua && !ua.hasBeenActive) return null;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  play(effect: SoundEffect): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const gainMaster = this.volume * 0.25;

    switch (effect) {
      case 'click': {
        this.tone(ctx, 'triangle', 520, 420, now, 0.05, gainMaster * 0.5);
        break;
      }
      case 'move': {
        this.tone(ctx, 'sine', 240, 340, now, 0.09, gainMaster * 0.7);
        break;
      }
      case 'capture': {
        this.tone(ctx, 'sawtooth', 260, 110, now, 0.14, gainMaster * 0.9);
        this.tone(ctx, 'square', 420, 180, now + 0.02, 0.1, gainMaster * 0.5);
        break;
      }
      case 'build': {
        this.tone(ctx, 'triangle', 300, 450, now, 0.08, gainMaster * 0.8);
        this.tone(ctx, 'triangle', 450, 620, now + 0.07, 0.09, gainMaster * 0.8);
        break;
      }
      case 'spawn': {
        this.tone(ctx, 'sine', 330, 520, now, 0.11, gainMaster * 0.75);
        this.tone(ctx, 'triangle', 520, 660, now + 0.06, 0.1, gainMaster * 0.6);
        break;
      }
      case 'coin': {
        this.tone(ctx, 'sine', 980, 1320, now, 0.07, gainMaster * 0.45);
        this.tone(ctx, 'sine', 1320, 1660, now + 0.06, 0.1, gainMaster * 0.4);
        break;
      }
      case 'portal': {
        this.tone(ctx, 'sine', 220, 880, now, 0.22, gainMaster * 0.7);
        this.tone(ctx, 'triangle', 660, 320, now + 0.12, 0.18, gainMaster * 0.5);
        break;
      }
      case 'explosion': {
        this.noiseBurst(ctx, now, 0.42, gainMaster * 1.2);
        this.tone(ctx, 'sawtooth', 140, 38, now, 0.38, gainMaster * 1.1);
        break;
      }
      case 'turnStart': {
        this.tone(ctx, 'triangle', 440, 440, now, 0.1, gainMaster * 0.55);
        this.tone(ctx, 'triangle', 554, 554, now + 0.08, 0.12, gainMaster * 0.6);
        break;
      }
      case 'victory': {
        const notes = [523, 659, 784, 1046];
        notes.forEach((f, idx) => {
          this.tone(ctx, 'triangle', f, f * 1.02, now + idx * 0.11, 0.22, gainMaster * 0.75);
        });
        break;
      }
    }
  }

  private tone(
    ctx: AudioContext,
    type: OscillatorType,
    freqStart: number,
    freqEnd: number,
    startTime: number,
    duration: number,
    volume: number
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), startTime + duration);

    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  private noiseBurst(ctx: AudioContext, startTime: number, duration: number, volume: number): void {
    const bufferSize = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.35));
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, startTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start(startTime);
  }
}

export const soundEngine = new SoundEngine();
