// Web Audio API Synthesizer for Realistic Motorbike Audio & Soothing Theme Ambience
import { EnvironmentPreset } from '../types';

class SoundEngine {
  private ctx: AudioContext | null = null;
  
  // Real Motorbike Engine Synthesizer Nodes
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  
  // Tire Carving / Steering Friction Noise
  private tireNoiseNode: AudioBufferSourceNode | null = null;
  private tireFilter: BiquadFilterNode | null = null;
  private tireGain: GainNode | null = null;

  // Soothing Theme Background Ambience Nodes
  private ambientOsc1: OscillatorNode | null = null;
  private ambientOsc2: OscillatorNode | null = null;
  private ambientFilter: BiquadFilterNode | null = null;
  private ambientGain: GainNode | null = null;
  private currentEnvPreset: EnvironmentPreset | null = null;

  // Off-Road Grass Rumble Nodes
  private rumbleNoiseNode: AudioBufferSourceNode | null = null;
  private rumbleFilter: BiquadFilterNode | null = null;
  private rumbleGain: GainNode | null = null;

  private isMuted: boolean = false;

  private initCtx() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  public setMuted(muted: boolean) {
    this.isMuted = muted;
    if (muted) {
      if (this.engineGain) this.engineGain.gain.setTargetAtTime(0, this.ctx?.currentTime || 0, 0.05);
      if (this.ambientGain) this.ambientGain.gain.setTargetAtTime(0, this.ctx?.currentTime || 0, 0.1);
      if (this.tireGain) this.tireGain.gain.setTargetAtTime(0, this.ctx?.currentTime || 0, 0.05);
    } else {
      if (this.currentEnvPreset) {
        this.updateAmbientTheme(this.currentEnvPreset);
      }
    }
  }

  // --- 1. Tesla Cybertruck EV Futuristic Motor & Drive Sound ---
  public startEngine() {
    this.initCtx();
    if (!this.ctx || this.engineOsc1 || this.isMuted) return;

    try {
      this.engineOsc1 = this.ctx.createOscillator();
      this.engineOsc2 = this.ctx.createOscillator();
      this.engineGain = this.ctx.createGain();
      this.engineFilter = this.ctx.createBiquadFilter();

      // Tesla EV motor synth: Sine + Triangle for smooth high-tech electric glide
      this.engineOsc1.type = 'sine';
      this.engineOsc2.type = 'triangle';

      this.engineOsc1.frequency.setValueAtTime(110, this.ctx.currentTime);
      this.engineOsc2.frequency.setValueAtTime(55, this.ctx.currentTime);

      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.setValueAtTime(400, this.ctx.currentTime);
      this.engineFilter.Q.setValueAtTime(1.5, this.ctx.currentTime);

      this.engineGain.gain.setValueAtTime(0.05, this.ctx.currentTime);

      this.engineOsc1.connect(this.engineFilter);
      this.engineOsc2.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.ctx.destination);

      this.engineOsc1.start();
      this.engineOsc2.start();

      // Start tire steering noise setup
      this.initTireNoise();
    } catch (e) {
      console.warn('EV Motor sound init error', e);
    }
  }

  public updateEngine(speedRatio: number, throttle: number) {
    if (!this.ctx || !this.engineOsc1 || !this.engineFilter || !this.engineGain) {
      if (speedRatio > 0.01) this.startEngine();
      return;
    }

    if (this.isMuted) return;

    // Cybertruck Futuristic EV pitch sweep (clean electric hum ascending with speed)
    const baseFreq = 80 + speedRatio * 220 + throttle * 40;
    const subFreq = baseFreq * 0.5;
    const filterFreq = 300 + speedRatio * 1500 + throttle * 400;
    const gainVol = 0.03 + speedRatio * 0.08 + throttle * 0.03;

    this.engineOsc1.frequency.setTargetAtTime(baseFreq, this.ctx.currentTime, 0.06);
    if (this.engineOsc2) {
      this.engineOsc2.frequency.setTargetAtTime(subFreq, this.ctx.currentTime, 0.06);
    }
    this.engineFilter.frequency.setTargetAtTime(filterFreq, this.ctx.currentTime, 0.06);
    this.engineGain.gain.setTargetAtTime(gainVol, this.ctx.currentTime, 0.06);
  }

  // --- 2. Real Tire Steering Friction Sound (Left / Right leaning) ---
  private initTireNoise() {
    if (!this.ctx) return;
    try {
      const bufferSize = this.ctx.sampleRate * 2.0;
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      this.tireNoiseNode = this.ctx.createBufferSource();
      this.tireNoiseNode.buffer = buffer;
      this.tireNoiseNode.loop = true;

      this.tireFilter = this.ctx.createBiquadFilter();
      this.tireFilter.type = 'bandpass';
      this.tireFilter.frequency.setValueAtTime(1400, this.ctx.currentTime);
      this.tireFilter.Q.setValueAtTime(4.0, this.ctx.currentTime);

      this.tireGain = this.ctx.createGain();
      this.tireGain.gain.setValueAtTime(0, this.ctx.currentTime);

      this.tireNoiseNode.connect(this.tireFilter);
      this.tireFilter.connect(this.tireGain);
      this.tireGain.connect(this.ctx.destination);

      this.tireNoiseNode.start();
    } catch (e) {}
  }

  public updateSteeringSound(dxLateralDelta: number) {
    if (!this.ctx || !this.tireGain || this.isMuted) return;
    
    // dxLateralDelta represents turning intensity
    const turnIntensity = Math.min(1.0, Math.abs(dxLateralDelta) * 1.5);
    const targetGain = turnIntensity > 0.08 ? turnIntensity * 0.09 : 0.0;

    this.tireGain.gain.setTargetAtTime(targetGain, this.ctx.currentTime, 0.06);
  }

  // --- Off-Road Rumble Sound ---
  private initRumbleNoise() {
    if (!this.ctx) return;
    try {
      const bufferSize = this.ctx.sampleRate * 2.0;
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      this.rumbleNoiseNode = this.ctx.createBufferSource();
      this.rumbleNoiseNode.buffer = buffer;
      this.rumbleNoiseNode.loop = true;

      this.rumbleFilter = this.ctx.createBiquadFilter();
      this.rumbleFilter.type = 'lowpass';
      this.rumbleFilter.frequency.setValueAtTime(160, this.ctx.currentTime);

      this.rumbleGain = this.ctx.createGain();
      this.rumbleGain.gain.setValueAtTime(0, this.ctx.currentTime);

      this.rumbleNoiseNode.connect(this.rumbleFilter);
      this.rumbleFilter.connect(this.rumbleGain);
      this.rumbleGain.connect(this.ctx.destination);

      this.rumbleNoiseNode.start();
    } catch (e) {}
  }

  public setOffRoadRumble(isOffRoad: boolean) {
    this.initCtx();
    if (!this.ctx) return;
    if (!this.rumbleNoiseNode) this.initRumbleNoise();
    if (!this.rumbleGain) return;

    const targetVol = isOffRoad && !this.isMuted ? 0.18 : 0.0;
    this.rumbleGain.gain.setTargetAtTime(targetVol, this.ctx.currentTime, 0.08);
  }

  // --- Gate Collection Chime Sound ---
  public playGateChime() {
    this.initCtx();
    if (!this.ctx || this.isMuted) return;

    try {
      const now = this.ctx.currentTime;
      const osc1 = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc1.type = 'sine';
      osc2.type = 'sine';

      // Crisp musical chime (C5 -> G5 sweep)
      osc1.frequency.setValueAtTime(523.25, now); // C5
      osc1.frequency.exponentialRampToValueAtTime(1046.50, now + 0.15); // C6
      osc2.frequency.setValueAtTime(659.25, now); // E5
      osc2.frequency.exponentialRampToValueAtTime(1318.51, now + 0.15); // E6

      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(this.ctx.destination);

      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + 0.36);
      osc2.stop(now + 0.36);
    } catch (e) {}
  }

  // --- 3. Slow Soothing Background Theme Ambience ---
  public updateAmbientTheme(environment: EnvironmentPreset) {
    this.currentEnvPreset = environment;
    this.initCtx();
    if (!this.ctx || this.isMuted) return;

    try {
      if (!this.ambientOsc1) {
        this.ambientOsc1 = this.ctx.createOscillator();
        this.ambientOsc2 = this.ctx.createOscillator();
        this.ambientFilter = this.ctx.createBiquadFilter();
        this.ambientGain = this.ctx.createGain();

        this.ambientOsc1.type = 'sine';
        this.ambientOsc2.type = 'triangle';

        this.ambientFilter.type = 'lowpass';
        this.ambientFilter.frequency.setValueAtTime(450, this.ctx.currentTime);

        this.ambientGain.gain.setValueAtTime(0.04, this.ctx.currentTime);

        this.ambientOsc1.connect(this.ambientFilter);
        this.ambientOsc2.connect(this.ambientFilter);
        this.ambientFilter.connect(this.ambientGain);
        this.ambientGain.connect(this.ctx.destination);

        this.ambientOsc1.start();
        this.ambientOsc2.start();
      }

      // Smoothly transition ambient chord frequencies based on sky theme
      let freq1 = 174.61; // F3
      let freq2 = 261.63; // C4
      let cutoff = 350;

      switch (environment) {
        case 'sunset':
          // Warm Golden Hour Major 7th Pad
          freq1 = 174.61; // F3
          freq2 = 220.00; // A3
          cutoff = 420;
          break;

        case 'daylight':
          // Peaceful Morning Sky Chord
          freq1 = 261.63; // C4
          freq2 = 329.63; // E4
          cutoff = 550;
          break;

        case 'autumn':
          // Warm Acoustic Amber Low Drone
          freq1 = 110.00; // A2
          freq2 = 164.81; // E3
          cutoff = 380;
          break;

        case 'night':
          // Deep Soothing Indigo Space Hum
          freq1 = 98.00; // G2
          freq2 = 146.83; // D3
          cutoff = 280;
          break;
      }

      this.ambientOsc1.frequency.setTargetAtTime(freq1, this.ctx.currentTime, 1.2);
      this.ambientOsc2.frequency.setTargetAtTime(freq2, this.ctx.currentTime, 1.2);
      this.ambientFilter.frequency.setTargetAtTime(cutoff, this.ctx.currentTime, 1.2);
      this.ambientGain.gain.setTargetAtTime(0.04, this.ctx.currentTime, 0.5);
    } catch (e) {
      console.warn('Ambient sound update error', e);
    }
  }

  public stopEngine() {
    if (this.engineOsc1) {
      try {
        this.engineOsc1.stop();
        this.engineOsc1.disconnect();
        this.engineOsc2?.stop();
        this.engineOsc2?.disconnect();
      } catch (e) {}
      this.engineOsc1 = null;
      this.engineOsc2 = null;
      this.engineGain = null;
      this.engineFilter = null;
    }
  }
}

export const sound = new SoundEngine();

