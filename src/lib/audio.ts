// Synthesized Web Audio API chimes & focus ambient soundscapes (zero external asset dependencies)

class AudioEngine {
  private ctx: AudioContext | null = null;
  private ambientNodes: {
    source?: AudioNode;
    oscA?: OscillatorNode;
    oscB?: OscillatorNode;
    gain?: GainNode;
  } = {};
  private activeAmbient: 'none' | 'brown_noise' | 'rain' | 'binaural' = 'none';

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public playChime(kind: 'complete' | 'start' | 'tick' = 'complete', enabled = true): void {
    if (!enabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes =
      kind === 'complete'
        ? [523.25, 659.25, 783.99, 1046.5] // C5 E5 G5 C6
        : kind === 'start'
          ? [440, 554.37, 659.25] // A4 C#5 E5
          : [880];

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.11);

      gain.gain.setValueAtTime(0.0001, now + idx * 0.11);
      gain.gain.exponentialRampToValueAtTime(kind === 'tick' ? 0.04 : 0.14, now + idx * 0.11 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.11 + (kind === 'tick' ? 0.08 : 0.6));

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.11);
      osc.stop(now + idx * 0.11 + (kind === 'tick' ? 0.09 : 0.65));
    });
  }

  public startAmbient(
    mode: 'none' | 'brown_noise' | 'rain' | 'binaural',
    volume = 0.25,
  ): void {
    this.stopAmbient();
    this.activeAmbient = mode;
    if (mode === 'none') return;

    const ctx = this.ensureContext();
    if (!ctx) return;

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(Math.max(0.01, Math.min(0.6, volume)), ctx.currentTime);
    masterGain.connect(ctx.destination);

    if (mode === 'binaural') {
      // 200Hz left / 214Hz right (14Hz Beta alertness focus)
      const merger = ctx.createChannelMerger(2);
      const oscL = ctx.createOscillator();
      const oscR = ctx.createOscillator();
      oscL.type = 'sine';
      oscR.type = 'sine';
      oscL.frequency.value = 180;
      oscR.frequency.value = 194;

      const subGain = ctx.createGain();
      subGain.gain.value = 0.12;

      oscL.connect(merger, 0, 0);
      oscR.connect(merger, 0, 1);
      merger.connect(subGain);
      subGain.connect(masterGain);

      oscL.start();
      oscR.start();
      this.ambientNodes = { oscA: oscL, oscB: oscR, gain: masterGain };
      return;
    }

    // Generate 4 seconds of seamless noise buffer
    const bufferSize = ctx.sampleRate * 4;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      if (mode === 'brown_noise') {
        lastOut = (lastOut + 0.02 * white) / 1.02;
        data[i] = lastOut * 3.2;
      } else {
        // Rain-like pink/filtered texture
        lastOut = (lastOut + 0.05 * white) / 1.05;
        data[i] = (lastOut * 2.1 + white * 0.22) * 0.7;
      }
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = mode === 'brown_noise' ? 420 : 1250;

    source.connect(filter);
    filter.connect(masterGain);
    source.start();

    this.ambientNodes = { source, gain: masterGain };
  }

  public setAmbientVolume(volume: number): void {
    if (this.ambientNodes.gain && this.ctx) {
      this.ambientNodes.gain.gain.setTargetAtTime(
        Math.max(0.01, Math.min(0.6, volume)),
        this.ctx.currentTime,
        0.05,
      );
    }
  }

  public stopAmbient(): void {
    try {
      if (this.ambientNodes.source && 'stop' in this.ambientNodes.source) {
        (this.ambientNodes.source as AudioBufferSourceNode).stop();
      }
      this.ambientNodes.oscA?.stop();
      this.ambientNodes.oscB?.stop();
      this.ambientNodes.gain?.disconnect();
    } catch {
      // Ignore already stopped audio nodes
    }
    this.ambientNodes = {};
    this.activeAmbient = 'none';
  }

  public getActiveAmbient() {
    return this.activeAmbient;
  }
}

export const audioEngine = new AudioEngine();
