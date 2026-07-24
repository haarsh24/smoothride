import { HandLandmarker, FilesetResolver, NormalizedLandmark } from '@mediapipe/tasks-vision';
import { GestureData, HandGestureState, LaneState } from '../types';

export class HandTrackerService {
  private handLandmarker: HandLandmarker | null = null;
  private videoElement: HTMLVideoElement | null = null;
  private canvasElement: HTMLCanvasElement | null = null;
  private canvasCtx: CanvasRenderingContext2D | null = null;
  private isRunning: boolean = false;
  private animFrameId: number | null = null;

  private onGestureCallback: ((data: GestureData) => void) | null = null;

  private mirror: boolean = true;

  // 3-State Gesture debouncing
  private pendingState: HandGestureState = 'center';
  private pendingStateFrames: number = 0;
  private confirmedLane: LaneState = 'center';
  private debounceThresholdFrames: number = 3; // 3-5 frames requirement

  public async initialize(): Promise<boolean> {
    try {
      const vision = await FilesetResolver.forVisionTasks(
        'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm'
      );
      this.handLandmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: `https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`,
          delegate: 'GPU',
        },
        runningMode: 'VIDEO',
        numHands: 2,
      });
      return true;
    } catch (err) {
      console.warn('MediaPipe GPU load failed, falling back to CPU', err);
      try {
        const vision = await FilesetResolver.forVisionTasks(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm'
        );
        this.handLandmarker = await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: `https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`,
            delegate: 'CPU',
          },
          runningMode: 'VIDEO',
          numHands: 2,
        });
        return true;
      } catch (cpuErr) {
        console.error('MediaPipe initialization failed:', cpuErr);
        return false;
      }
    }
  }

  public setDebounceThreshold(frames: number) {
    this.debounceThresholdFrames = Math.max(2, Math.min(8, frames));
  }

  public setMirror(mirror: boolean) {
    this.mirror = mirror;
  }

  public async startTracking(
    videoEl: HTMLVideoElement,
    canvasEl: HTMLCanvasElement,
    onGesture: (data: GestureData) => void
  ): Promise<boolean> {
    this.videoElement = videoEl;
    this.canvasElement = canvasEl;
    this.canvasCtx = canvasEl.getContext('2d');
    this.onGestureCallback = onGesture;

    if (!this.handLandmarker) {
      const success = await this.initialize();
      if (!success) return false;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 480 },
          height: { ideal: 270 },
          facingMode: 'user',
        },
        audio: false,
      });

      this.videoElement.srcObject = stream;
      await new Promise<void>((resolve) => {
        if (!this.videoElement) return resolve();
        this.videoElement.onloadedmetadata = () => {
          this.videoElement?.play();
          resolve();
        };
      });

      this.isRunning = true;
      this.predictLoop();
      return true;
    } catch (err) {
      console.error('Webcam permission error:', err);
      return false;
    }
  }

  public stopTracking() {
    this.isRunning = false;
    if (this.animFrameId) {
      cancelAnimationFrame(this.animFrameId);
      this.animFrameId = null;
    }

    if (this.videoElement && this.videoElement.srcObject) {
      const stream = this.videoElement.srcObject as MediaStream;
      stream.getTracks().forEach((track) => track.stop());
      this.videoElement.srcObject = null;
    }
  }

  private predictLoop = () => {
    if (!this.isRunning) return;

    if (
      this.handLandmarker &&
      this.videoElement &&
      this.videoElement.readyState >= 2
    ) {
      const startTimeMs = performance.now();
      const results = this.handLandmarker.detectForVideo(this.videoElement, startTimeMs);

      this.renderAndProcess(results);
    }

    this.animFrameId = requestAnimationFrame(this.predictLoop);
  };

  private renderAndProcess(results: any) {
    if (!this.canvasCtx || !this.canvasElement || !this.videoElement) return;

    const width = this.canvasElement.width || 480;
    const height = this.canvasElement.height || 270;

    // Clear canvas
    this.canvasCtx.save();
    this.canvasCtx.clearRect(0, 0, width, height);

    // Draw video background mirrored if requested
    if (this.mirror) {
      this.canvasCtx.translate(width, 0);
      this.canvasCtx.scale(-1, 1);
    }
    this.canvasCtx.drawImage(this.videoElement, 0, 0, width, height);

    let gestureData: GestureData = {
      detected: false,
      handState: 'none',
      confirmedLane: this.confirmedLane,
      steering: 0,
      steeringAngle: 0,
      actionLabel: 'No Hand Detected',
      confidence: 0,
      isConfirmed: false,
      frameCount: 0,
      handXNormalized: 0.5,
      handTiltDeg: 0,
      throttle: 0.7,
      continuousSteer: 0,
    };

    if (results && results.landmarks && results.landmarks.length > 0) {
      const numHands = results.landmarks.length;

      // Draw lightweight skeleton overlay for all detected hands
      for (let h = 0; h < numHands; h++) {
        this.drawLandmarks(results.landmarks[h], width, height);
      }

      if (numHands >= 2) {
        // Dual Hand Virtual Steering Wheel Mode
        gestureData = this.classifyTwoHands(results.landmarks[0], results.landmarks[1], width, height);
      } else {
        // Single Hand Gesture Mode
        const confidence = results.handedness?.[0]?.[0]?.score || 0.9;
        gestureData = this.classifyGesture(results.landmarks[0], confidence);
      }
    } else {
      // Reset pending state when hand lost
      this.pendingStateFrames = 0;
    }

    this.canvasCtx.restore();

    if (this.onGestureCallback) {
      this.onGestureCallback(gestureData);
    }
  }

  private classifyTwoHands(
    landmarks1: NormalizedLandmark[],
    landmarks2: NormalizedLandmark[],
    width: number,
    height: number
  ): GestureData {
    const c1 = { x: (landmarks1[0].x + landmarks1[9].x) / 2, y: (landmarks1[0].y + landmarks1[9].y) / 2 };
    const c2 = { x: (landmarks2[0].x + landmarks2[9].x) / 2, y: (landmarks2[0].y + landmarks2[9].y) / 2 };

    // Determine left vs right hand in camera space
    let leftHand = c1.x < c2.x ? c1 : c2;
    let rightHand = c1.x < c2.x ? c2 : c1;

    // Vector from left hand to right hand
    let dx = rightHand.x - leftHand.x;
    let dy = rightHand.y - leftHand.y; // positive dy = right hand lower = steering left

    let wheelAngleRad = Math.atan2(dy, dx);
    let wheelAngleDeg = (wheelAngleRad * 180) / Math.PI;

    if (this.mirror) {
      wheelAngleDeg = -wheelAngleDeg;
    }

    // Draw glowing Virtual Steering Wheel line between hands
    this.drawVirtualSteeringWheel(leftHand, rightHand, width, height, wheelAngleDeg);

    // Continuous smooth steering mapping (-1.0 left to +1.0 right)
    // Turning wheel by 25 degrees gives full lock; gentle turn gives slow smooth turn
    const rawContinuousSteer = Math.max(-1.0, Math.min(1.0, wheelAngleDeg / 25.0));

    // Dual-hand average position
    const avgX = (c1.x + c2.x) / 2;
    const avgY = (c1.y + c2.y) / 2;
    const rawThrottle = Math.max(0.2, Math.min(1.0, 1.0 - (avgY - 0.15) / 0.6));

    // Discrete lane classifier
    let rawState: HandGestureState = 'center';
    if (rawContinuousSteer < -0.2) {
      rawState = 'left';
    } else if (rawContinuousSteer > 0.2) {
      rawState = 'right';
    }

    if (rawState === this.pendingState) {
      this.pendingStateFrames++;
    } else {
      this.pendingState = rawState;
      this.pendingStateFrames = 1;
    }

    if (this.pendingStateFrames >= this.debounceThresholdFrames) {
      this.confirmedLane = rawState;
    }

    let actionLabel = `Dual-Hand Steering (${Math.round(wheelAngleDeg)}°)`;

    return {
      detected: true,
      handState: rawState,
      confirmedLane: this.confirmedLane,
      steering: Math.round(rawContinuousSteer * 10) / 10,
      steeringAngle: Math.round(wheelAngleDeg),
      actionLabel,
      confidence: 0.98,
      isConfirmed: true,
      frameCount: this.pendingStateFrames,
      handXNormalized: Math.round(avgX * 100) / 100,
      handTiltDeg: Math.round(wheelAngleDeg),
      throttle: Math.round(rawThrottle * 100) / 100,
      continuousSteer: Math.round(rawContinuousSteer * 100) / 100,
    };
  }

  private drawVirtualSteeringWheel(
    leftHand: { x: number; y: number },
    rightHand: { x: number; y: number },
    width: number,
    height: number,
    angleDeg: number
  ) {
    if (!this.canvasCtx) return;

    const x1 = leftHand.x * width;
    const y1 = leftHand.y * height;
    const x2 = rightHand.x * width;
    const y2 = rightHand.y * height;

    const midX = (x1 + x2) / 2;
    const midY = (y1 + y2) / 2;
    const distance = Math.hypot(x2 - x1, y2 - y1);
    const radius = Math.max(30, distance / 2);

    this.canvasCtx.save();
    this.canvasCtx.shadowBlur = 12;
    this.canvasCtx.shadowColor = '#38bdf8';

    // Glowing steering connecting line
    this.canvasCtx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
    this.canvasCtx.lineWidth = 4;
    this.canvasCtx.beginPath();
    this.canvasCtx.moveTo(x1, y1);
    this.canvasCtx.lineTo(x2, y2);
    this.canvasCtx.stroke();

    // Central Steering Wheel Circle
    this.canvasCtx.strokeStyle = '#0284c7';
    this.canvasCtx.lineWidth = 3;
    this.canvasCtx.beginPath();
    this.canvasCtx.arc(midX, midY, radius, 0, Math.PI * 2);
    this.canvasCtx.stroke();

    // Hand Grips
    this.canvasCtx.fillStyle = '#f0f9ff';
    this.canvasCtx.beginPath();
    this.canvasCtx.arc(x1, y1, 7, 0, Math.PI * 2);
    this.canvasCtx.arc(x2, y2, 7, 0, Math.PI * 2);
    this.canvasCtx.fill();

    this.canvasCtx.restore();
  }

  private classifyGesture(landmarks: NormalizedLandmark[], confidence: number): GestureData {
    const wrist = landmarks[0];
    const middleMcp = landmarks[9];

    // Normalized X position of hand center (0 to 1)
    let handX = (wrist.x + middleMcp.x) / 2;
    if (this.mirror) {
      handX = 1.0 - handX;
    }

    // Hand vertical position for throttle calculation (raising hand higher = 1.0 full speed, lowering = 0.2 idle)
    const handY = (wrist.y + middleMcp.y) / 2;
    const rawThrottle = Math.max(0.2, Math.min(1.0, 1.0 - (handY - 0.15) / 0.6));

    // Hand tilt angle calculation
    const dx = middleMcp.x - wrist.x;
    const dy = middleMcp.y - wrist.y;
    let angleRad = Math.atan2(dy, dx);
    let angleDeg = (angleRad * 180) / Math.PI + 90;
    if (this.mirror) {
      angleDeg = -angleDeg;
    }

    // 1. Raw 3-State Gesture Classifier
    let rawState: HandGestureState = 'center';

    // Check hand position OR hand tilt
    if (handX < 0.38 || angleDeg < -12) {
      rawState = 'left';
    } else if (handX > 0.62 || angleDeg > 12) {
      rawState = 'right';
    } else {
      rawState = 'center';
    }

    // 2. Debounce buffer check (require 3-5 consecutive matching frames)
    if (rawState === this.pendingState) {
      this.pendingStateFrames++;
    } else {
      this.pendingState = rawState;
      this.pendingStateFrames = 1;
    }

    const isConfirmed = this.pendingStateFrames >= this.debounceThresholdFrames;
    if (isConfirmed && (rawState === 'left' || rawState === 'center' || rawState === 'right')) {
      this.confirmedLane = rawState;
    }

    let actionLabel = 'Sliding CENTER';
    if (this.confirmedLane === 'left') {
      actionLabel = 'Sliding LEFT Lane';
    } else if (this.confirmedLane === 'right') {
      actionLabel = 'Sliding RIGHT Lane';
    }

    const steeringValue = this.confirmedLane === 'left' ? -1.0 : this.confirmedLane === 'right' ? 1.0 : 0.0;

    // Calculate continuous proportional steering angle from hand position & tilt
    const posSteer = (handX - 0.5) * 2.2; // -1.1 to +1.1
    const tiltSteer = angleDeg / 30.0; // -1.0 to +1.0
    const rawContinuousSteer = Math.max(-1.0, Math.min(1.0, posSteer * 0.6 + tiltSteer * 0.4));

    return {
      detected: true,
      handState: rawState,
      confirmedLane: this.confirmedLane,
      steering: steeringValue,
      steeringAngle: Math.round(angleDeg),
      actionLabel,
      confidence,
      isConfirmed,
      frameCount: this.pendingStateFrames,
      handXNormalized: Math.round(handX * 100) / 100,
      handTiltDeg: Math.round(angleDeg),
      throttle: Math.round(rawThrottle * 100) / 100,
      continuousSteer: Math.round(rawContinuousSteer * 100) / 100,
    };
  }

  private drawLandmarks(landmarks: NormalizedLandmark[], width: number, height: number) {
    if (!this.canvasCtx) return;

    // Simple skeleton joints
    const connections = [
      [0, 1], [1, 2], [2, 3], [3, 4], // Thumb
      [0, 5], [5, 6], [6, 7], [7, 8], // Index
      [5, 9], [9, 10], [10, 11], [11, 12], // Middle
      [9, 13], [13, 14], [14, 15], [15, 16], // Ring
      [13, 17], [17, 18], [18, 19], [19, 20], // Pinky
      [0, 17],
    ];

    this.canvasCtx.shadowBlur = 8;
    this.canvasCtx.shadowColor = '#38bdf8';
    this.canvasCtx.strokeStyle = '#38bdf8';
    this.canvasCtx.lineWidth = 2.5;

    for (const [i, j] of connections) {
      const p1 = landmarks[i];
      const p2 = landmarks[j];
      this.canvasCtx.beginPath();
      this.canvasCtx.moveTo(p1.x * width, p1.y * height);
      this.canvasCtx.lineTo(p2.x * width, p2.y * height);
      this.canvasCtx.stroke();
    }

    for (let i = 0; i < landmarks.length; i++) {
      const p = landmarks[i];
      this.canvasCtx.beginPath();
      this.canvasCtx.arc(p.x * width, p.y * height, i === 0 || i === 8 || i === 12 ? 4.5 : 2.5, 0, 2 * Math.PI);
      this.canvasCtx.fillStyle = i === 8 || i === 12 ? '#38bdf8' : '#ffffff';
      this.canvasCtx.fill();
    }

    this.canvasCtx.shadowBlur = 0;
  }
}

export const handTracker = new HandTrackerService();
