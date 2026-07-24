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

  // 3-State Gesture debouncing & Temporal Filters
  private pendingState: HandGestureState = 'center';
  private pendingStateFrames: number = 0;
  private confirmedLane: LaneState = 'center';
  private debounceThresholdFrames: number = 3; // 3-5 frames requirement

  // Temporal Smoothing & Hand Loss Grace Period
  private missingFrames: number = 0;
  private readonly missingFrameGraceLimit: number = 12; // ~0.2-0.4s grace period
  private lastGoodGesture: GestureData | null = null;
  private wasHandDetected: boolean = false;

  private smoothedWheelAngle: number = 0;
  private smoothedThrottle: number = 0.7;
  private readonly wheelSmoothingAlpha: number = 0.25;

  private calibrationBaselineDistance: number = 0.35;
  private lastHandDistance: number = 0.35;

  public getLastHandDistance(): number {
    return this.lastHandDistance;
  }

  public setCalibrationBaseline(distance: number) {
    if (distance > 0.05) {
      this.calibrationBaselineDistance = distance;
    }
  }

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

    const hasHands = results && results.landmarks && results.landmarks.length > 0;

    if (hasHands) {
      const isFirstDetection = !this.wasHandDetected;
      this.wasHandDetected = true;
      this.missingFrames = 0;

      const numHands = results.landmarks.length;

      // Draw lightweight skeleton overlay for all detected hands
      for (let h = 0; h < numHands; h++) {
        this.drawLandmarks(results.landmarks[h], width, height);
      }

      if (numHands >= 2) {
        // Dual Hand Virtual Steering Wheel Mode
        const h0Label = results.handedness?.[0]?.[0]?.categoryName;
        const h1Label = results.handedness?.[1]?.[0]?.categoryName;
        gestureData = this.classifyTwoHands(
          results.landmarks[0],
          results.landmarks[1],
          h0Label,
          h1Label,
          width,
          height,
          isFirstDetection
        );
      } else {
        // Single Hand Gesture Mode
        const confidence = results.handedness?.[0]?.[0]?.score || 0.9;
        gestureData = this.classifyGesture(results.landmarks[0], confidence, isFirstDetection);
      }

      this.lastGoodGesture = gestureData;
    } else {
      this.missingFrames++;
      if (this.missingFrames <= this.missingFrameGraceLimit && this.lastGoodGesture) {
        // Hold last good gesture data during brief detection flicker
        gestureData = {
          ...this.lastGoodGesture,
          detected: true,
        };
      } else {
        this.wasHandDetected = false;
        this.pendingStateFrames = 0;
      }
    }

    this.canvasCtx.restore();

    if (this.onGestureCallback) {
      this.onGestureCallback(gestureData);
    }
  }

  private classifyTwoHands(
    landmarks1: NormalizedLandmark[],
    landmarks2: NormalizedLandmark[],
    h1Label: string | undefined,
    h2Label: string | undefined,
    width: number,
    height: number,
    isFirstDetection: boolean
  ): GestureData {
    const c1 = { x: (landmarks1[0].x + landmarks1[9].x) / 2, y: (landmarks1[0].y + landmarks1[9].y) / 2 };
    const c2 = { x: (landmarks2[0].x + landmarks2[9].x) / 2, y: (landmarks2[0].y + landmarks2[9].y) / 2 };

    // Determine left vs right hand using MediaPipe handedness labels
    let leftHandCam = c1;
    let rightHandCam = c2;

    if (h1Label === 'Left' && h2Label === 'Right') {
      leftHandCam = c1;
      rightHandCam = c2;
    } else if (h1Label === 'Right' && h2Label === 'Left') {
      leftHandCam = c2;
      rightHandCam = c1;
    } else {
      // Fallback x-position heuristic in screen space
      const p1X = this.mirror ? 1.0 - c1.x : c1.x;
      const p2X = this.mirror ? 1.0 - c2.x : c2.x;
      leftHandCam = p1X < p2X ? c1 : c2;
      rightHandCam = p1X < p2X ? c2 : c1;
    }

    // Convert hand points to user screen space (0..1)
    const pLeft = { x: this.mirror ? 1.0 - leftHandCam.x : leftHandCam.x, y: leftHandCam.y };
    const pRight = { x: this.mirror ? 1.0 - rightHandCam.x : rightHandCam.x, y: rightHandCam.y };

    // Vector from left hand to right hand in screen coordinates
    const dx = pRight.x - pLeft.x;
    const dy = pRight.y - pLeft.y; // positive dy = right hand lower = steering right

    const handDist = Math.hypot(dx, dy);
    this.lastHandDistance = handDist;

    const rawWheelAngleRad = Math.atan2(dy, dx);
    const rawWheelAngleDeg = (rawWheelAngleRad * 180) / Math.PI;

    // Temporal EMA Low-Pass Filter on wheel angle
    if (isFirstDetection) {
      this.smoothedWheelAngle = rawWheelAngleDeg;
    } else {
      this.smoothedWheelAngle += (rawWheelAngleDeg - this.smoothedWheelAngle) * this.wheelSmoothingAlpha;
    }
    const wheelAngleDeg = this.smoothedWheelAngle;

    // Draw glowing Virtual Steering Wheel line between hands using raw camera points
    this.drawVirtualSteeringWheel(leftHandCam, rightHandCam, width, height, wheelAngleDeg);

    // Continuous smooth steering mapping scaled by calibration baseline distance
    const baseDist = Math.max(0.1, this.calibrationBaselineDistance);
    const currentDist = Math.max(0.1, handDist);
    const normRatio = baseDist / currentDist;
    const steerDivisor = Math.max(16.0, Math.min(36.0, 25.0 * Math.sqrt(normRatio)));

    const rawContinuousSteer = Math.max(-1.0, Math.min(1.0, wheelAngleDeg / steerDivisor));

    // Dual-hand average position for throttle (0.0 crawl/stop to 1.0 full speed)
    const avgX = (c1.x + c2.x) / 2;
    const avgY = (c1.y + c2.y) / 2;
    const rawThrottle = Math.max(0.0, Math.min(1.0, 1.0 - (avgY - 0.15) / 0.6));

    if (isFirstDetection) {
      this.smoothedThrottle = rawThrottle;
    } else {
      this.smoothedThrottle += (rawThrottle - this.smoothedThrottle) * this.wheelSmoothingAlpha;
    }
    const throttle = this.smoothedThrottle;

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

    const actionLabel = `Dual-Hand Steering (${Math.round(wheelAngleDeg)}°)`;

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
      throttle: Math.round(throttle * 100) / 100,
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

  private classifyGesture(
    landmarks: NormalizedLandmark[],
    confidence: number,
    isFirstDetection: boolean
  ): GestureData {
    const wrist = landmarks[0];
    const middleMcp = landmarks[9];

    // Normalized X position of hand center (0 to 1)
    let handX = (wrist.x + middleMcp.x) / 2;
    if (this.mirror) {
      handX = 1.0 - handX;
    }

    // Hand vertical position for throttle calculation
    const handY = (wrist.y + middleMcp.y) / 2;
    const rawThrottle = Math.max(0.0, Math.min(1.0, 1.0 - (handY - 0.15) / 0.6));

    if (isFirstDetection) {
      this.smoothedThrottle = rawThrottle;
    } else {
      this.smoothedThrottle += (rawThrottle - this.smoothedThrottle) * this.wheelSmoothingAlpha;
    }
    const throttle = this.smoothedThrottle;

    // Hand tilt angle calculation
    const dx = middleMcp.x - wrist.x;
    const dy = middleMcp.y - wrist.y;
    let angleRad = Math.atan2(dy, dx);
    let rawAngleDeg = (angleRad * 180) / Math.PI + 90;
    if (this.mirror) {
      rawAngleDeg = -rawAngleDeg;
    }

    if (isFirstDetection) {
      this.smoothedWheelAngle = rawAngleDeg;
    } else {
      this.smoothedWheelAngle += (rawAngleDeg - this.smoothedWheelAngle) * this.wheelSmoothingAlpha;
    }
    const angleDeg = this.smoothedWheelAngle;

    // 1. Raw 3-State Gesture Classifier
    let rawState: HandGestureState = 'center';

    if (handX < 0.38 || angleDeg < -12) {
      rawState = 'left';
    } else if (handX > 0.62 || angleDeg > 12) {
      rawState = 'right';
    } else {
      rawState = 'center';
    }

    // 2. Debounce buffer check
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
    const posSteer = (handX - 0.5) * 2.2;
    const tiltSteer = angleDeg / 30.0;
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
      throttle: Math.round(throttle * 100) / 100,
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
