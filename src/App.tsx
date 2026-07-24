import React, { useRef, useEffect, useState, useCallback } from 'react';
import { SlowRoadsEngine } from './game/threeEngine';
import { WebcamStrip } from './components/WebcamStrip';
import { MinimalHUD } from './components/MinimalHUD';
import { StartScreen } from './components/StartScreen';
import { SettingsPanel } from './components/SettingsPanel';
import { sound } from './services/audio';
import { handTracker } from './services/handTracker';
import { EnvironmentPreset, GameSettings, GestureData, LaneState, PlayerBikeState } from './types';

export default function App() {
  const threeContainerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SlowRoadsEngine | null>(null);

  // Gameplay & Onboarding State
  const [hasStarted, setHasStarted] = useState<boolean>(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [environment, setEnvironment] = useState<EnvironmentPreset>('sunset');
  const [currentLane, setCurrentLane] = useState<LaneState>('center');
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [isTracking, setIsTracking] = useState<boolean>(true);

  // User Settings
  const [settings, setSettings] = useState<GameSettings>({
    cameraPreset: 'chase',
    mirrorVideo: true,
    steeringSensitivity: 5,
    environment: 'sunset',
  });

  // Telemetry & Hand Tracking
  const [bikeState, setBikeState] = useState<PlayerBikeState>({
    currentLane: 'center',
    targetX: 0,
    currentX: 0,
    speed: 75,
    distance: 0,
    timeDriven: 0,
    leanAngle: 0,
    throttle: 0.7,
    isOffRoad: false,
    score: 0,
  });

  // Initialize Three.js Engine
  useEffect(() => {
    if (threeContainerRef.current && !engineRef.current) {
      const engine = new SlowRoadsEngine();
      engine.init(threeContainerRef.current, (stats) => {
        setBikeState({ ...stats });
      });
      engineRef.current = engine;
    }

    return () => {
      if (engineRef.current) {
        engineRef.current.destroy();
        engineRef.current = null;
      }
    };
  }, []);

  // Sync Environment & Settings
  const handleEnvironmentChange = (env: EnvironmentPreset) => {
    setEnvironment(env);
    setSettings((prev) => ({ ...prev, environment: env }));
    if (engineRef.current) {
      engineRef.current.setEnvironment(env);
    }
  };

  const handleUpdateSettings = (newSettings: Partial<GameSettings>) => {
    setSettings((prev) => {
      const updated = { ...prev, ...newSettings };
      if (newSettings.cameraPreset && engineRef.current) {
        engineRef.current.setCameraPreset(newSettings.cameraPreset);
      }
      if (newSettings.environment && engineRef.current) {
        engineRef.current.setEnvironment(newSettings.environment);
        setEnvironment(newSettings.environment);
      }
      if (newSettings.steeringSensitivity !== undefined) {
        handTracker.setDebounceThreshold(11 - newSettings.steeringSensitivity);
      }
      return updated;
    });
  };

  const handleCalibrate = () => {
    const dist = handTracker.getLastHandDistance();
    handTracker.setCalibrationBaseline(dist);
  };

  // Sync Gesture Data from Top Webcam Strip
  const handleGestureUpdate = useCallback((gesture: GestureData) => {
    if (gesture.detected) {
      const confirmed = gesture.isConfirmed ? gesture.confirmedLane : currentLane;
      setCurrentLane(confirmed);
      if (engineRef.current) {
        engineRef.current.setLane(confirmed, gesture.throttle, gesture.continuousSteer);
      }
    } else {
      // Auto-center steering when hands are temporarily out of frame
      if (engineRef.current) {
        engineRef.current.setLane('center', 0.6, 0);
      }
    }
  }, [currentLane]);

  // Keyboard controls for sliding lanes
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      let newLane: LaneState | null = null;
      if (e.key === 'a' || e.key === 'A' || e.key === 'ArrowLeft') {
        newLane = 'left';
      } else if (e.key === 'd' || e.key === 'D' || e.key === 'ArrowRight') {
        newLane = 'right';
      } else if (e.key === 's' || e.key === 'S' || e.key === 'w' || e.key === 'W' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        newLane = 'center';
      }

      if (newLane) {
        setCurrentLane(newLane);
        if (engineRef.current) {
          engineRef.current.setLane(newLane);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleToggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    sound.setMuted(!next);
  };

  return (
    <div className="flex flex-col h-screen w-screen bg-slate-950 font-sans overflow-hidden select-none">
      {/* 1. Onboarding Start Overlay */}
      {!hasStarted && (
        <StartScreen
          onStart={() => setHasStarted(true)}
          onCalibrate={handleCalibrate}
          currentHandDistance={handTracker.getLastHandDistance()}
          trackingActive={isTracking}
        />
      )}

      {/* 2. Top Compact Pinned Webcam Strip for Turn Feedback */}
      <WebcamStrip
        onGesture={handleGestureUpdate}
        currentLane={currentLane}
        isTracking={isTracking}
        onToggleTracking={() => setIsTracking((prev) => !prev)}
        mirror={settings.mirrorVideo}
      />

      {/* 3. Main Game Viewport - Three.js Canvas */}
      <div className="relative flex-1 w-full overflow-hidden bg-slate-950">
        <div ref={threeContainerRef} className="w-full h-full block" />

        {/* 4. Minimalist Overlay HUD */}
        <MinimalHUD
          bikeState={bikeState}
          environment={environment}
          onEnvironmentChange={handleEnvironmentChange}
          soundEnabled={soundEnabled}
          onToggleSound={handleToggleSound}
          onOpenSettings={() => setIsSettingsOpen(true)}
        />
      </div>

      {/* 5. Driver Settings Drawer Panel */}
      <SettingsPanel
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        settings={settings}
        onUpdateSettings={handleUpdateSettings}
        soundEnabled={soundEnabled}
        onToggleSound={handleToggleSound}
      />
    </div>
  );
}
