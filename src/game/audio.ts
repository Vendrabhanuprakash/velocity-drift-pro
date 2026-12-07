export class RacingAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private driftFilter: BiquadFilterNode | null = null;
  private driftGain: GainNode | null = null;
  private nitroGain: GainNode | null = null;
  private gravelGain: GainNode | null = null;
  private initialized = false;
  private muted = false;

  public unlock(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.42;
      master.connect(ctx.destination);
      this.masterGain = master;

      // Dual-oscillator V12 Supercar Engine Synth
      const engFilter = ctx.createBiquadFilter();
      engFilter.type = 'lowpass';
      engFilter.frequency.value = 420;
      engFilter.Q.value = 2.2;

      const engGain = ctx.createGain();
      engGain.gain.value = 0.08;

      const osc1 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.value = 68;

      const osc2 = ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.value = 136;

      osc1.connect(engFilter);
      osc2.connect(engFilter);
      engFilter.connect(engGain);
      engGain.connect(master);

      osc1.start();
      osc2.start();

      this.engineOsc1 = osc1;
      this.engineOsc2 = osc2;
      this.engineGain = engGain;

      // White-noise buffer for Tire Screech, Nitro Jet, & Off-track Gravel
      const bufSize = ctx.sampleRate * 2;
      const noiseBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      // Drift tire screech (bandpass filtered noise)
      const driftSrc = ctx.createBufferSource();
      driftSrc.buffer = noiseBuf;
      driftSrc.loop = true;
      const driftFilt = ctx.createBiquadFilter();
      driftFilt.type = 'bandpass';
      driftFilt.frequency.value = 1350;
      driftFilt.Q.value = 5.5;
      const driftG = ctx.createGain();
      driftG.gain.value = 0;
      driftSrc.connect(driftFilt);
      driftFilt.connect(driftG);
      driftG.connect(master);
      driftSrc.start();
      this.driftFilter = driftFilt;
      this.driftGain = driftG;

      // Nitro whoosh (highpass filtered noise)
      const nitroSrc = ctx.createBufferSource();
      nitroSrc.buffer = noiseBuf;
      nitroSrc.loop = true;
      const nitroFilt = ctx.createBiquadFilter();
      nitroFilt.type = 'bandpass';
      nitroFilt.frequency.value = 680;
      nitroFilt.Q.value = 1.4;
      const nitroG = ctx.createGain();
      nitroG.gain.value = 0;
      nitroSrc.connect(nitroFilt);
      nitroFilt.connect(nitroG);
      nitroG.connect(master);
      nitroSrc.start();
      this.nitroGain = nitroG;

      // Off-track gravel rumble
      const gravSrc = ctx.createBufferSource();
      gravSrc.buffer = noiseBuf;
      gravSrc.loop = true;
      const gravFilt = ctx.createBiquadFilter();
      gravFilt.type = 'lowpass';
      gravFilt.frequency.value = 260;
      const gravG = ctx.createGain();
      gravG.gain.value = 0;
      gravSrc.connect(gravFilt);
      gravFilt.connect(gravG);
      gravG.connect(master);
      gravSrc.start();
      this.gravelGain = gravG;

      this.initialized = true;
    } catch {
      // AudioContext unavailable; gracefully no-op
    }
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (this.masterGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(mute ? 0 : 0.42, now);
    }
  }

  public suspend(): void {
    if (!this.ctx) return;
    if (this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(0, now);
    }
    if (this.ctx.state === 'running') {
      void this.ctx.suspend();
    }
  }

  public resume(): void {
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(this.muted ? 0 : 0.42, now);
    }
  }

  public updateTelemetry(
    speedRatio: number,
    rpmRatio: number,
    isDrifting: boolean,
    isBoosting: boolean,
    isOffTrack: boolean,
    isPlaying: boolean
  ): void {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;

    if (!isPlaying) {
      this.engineGain?.gain.setTargetAtTime(0, now, 0.06);
      this.driftGain?.gain.setTargetAtTime(0, now, 0.05);
      this.nitroGain?.gain.setTargetAtTime(0, now, 0.05);
      this.gravelGain?.gain.setTargetAtTime(0, now, 0.05);
      return;
    }

    const baseFreq = 58 + rpmRatio * 145 + (isBoosting ? 36 : 0);
    this.engineOsc1?.frequency.setTargetAtTime(baseFreq, now, 0.04);
    this.engineOsc2?.frequency.setTargetAtTime(baseFreq * 1.99, now, 0.04);
    this.engineGain?.gain.setTargetAtTime(0.08 + speedRatio * 0.14, now, 0.05);

    this.driftGain?.gain.setTargetAtTime(isDrifting && !isOffTrack ? 0.14 : 0, now, 0.05);
    if (this.driftFilter) {
      this.driftFilter.frequency.setTargetAtTime(1150 + speedRatio * 480, now, 0.06);
    }

    this.nitroGain?.gain.setTargetAtTime(isBoosting ? 0.24 : 0, now, 0.05);
    this.gravelGain?.gain.setTargetAtTime(isOffTrack && speedRatio > 0.08 ? 0.22 * speedRatio : 0, now, 0.05);
  }

  public playImpact(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(150, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.28);
    g.gain.setValueAtTime(0.45, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.31);
  }

  public playBeep(highPitch: boolean): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(highPitch ? 880 : 440, now);
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (highPitch ? 0.32 : 0.18));
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.35);
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.initialized = false;
  }
}
