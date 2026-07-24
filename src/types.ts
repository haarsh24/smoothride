export type ControlMode = 'gesture' | 'keyboard';

export type LaneState = 'left' | 'center' | 'right';

export type EnvironmentPreset = 'sunset' | 'daylight' | 'autumn' | 'night';

export type HandGestureState = 'left' | 'center' | 'right' | 'none';

export interface GestureData {
  detected: boolean;
  handState: HandGestureState; // 3-state classifier
  confirmedLane: LaneState; // debounced lane state after 3-5 consecutive frames
  steering: number; // -1.0 to 1.0 normalized
  steeringAngle: number; // degrees -45 to +45
  actionLabel: string; // e.g. "Lane: LEFT", "Lane: CENTER", "Lane: RIGHT"
  confidence: number;
  isConfirmed: boolean; // multi-frame gesture confirmation state
  frameCount: number; // consecutive stable gesture frame count
  handXNormalized: number; // 0 (left) to 1 (right) of camera frame
  handTiltDeg: number;
  throttle: number; // 0.0 (idle) to 1.0 (full speed)
  continuousSteer: number; // -1.0 (full left) to 1.0 (full right) continuous steering wheel angle
}

export interface PlayerBikeState {
  currentLane: LaneState;
  targetX: number; // target lateral position (-1.0, 0.0, 1.0)
  currentX: number; // current smooth lerp position
  speed: number; // km/h continuous auto-acceleration
  distance: number; // km driven
  timeDriven: number; // seconds
  leanAngle: number; // visual tilt during lane transition
  throttle: number; // 0.0 to 1.0 throttle control
  isOffRoad: boolean; // whether car is outside white road edge markings
  score: number; // gates collected score
}

export interface GameSettings {
  soundEnabled?: boolean;
  musicEnabled?: boolean;
  controlMode?: ControlMode;
  environment: EnvironmentPreset;
  cameraPreset: 'chase' | 'close' | 'far' | 'cockpit';
  mirrorVideo: boolean;
  steeringSensitivity: number; // 1 to 10 scale
  autoAccelerate?: boolean;
  debounceThreshold?: number;
}
