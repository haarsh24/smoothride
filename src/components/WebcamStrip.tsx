import React, { useRef, useEffect, useState } from 'react';
import { Camera, Maximize2, Minimize2 } from 'lucide-react';
import { handTracker } from '../services/handTracker';
import { GestureData, LaneState } from '../types';

interface WebcamStripProps {
  onGesture: (data: GestureData) => void;
  currentLane: LaneState;
  isTracking: boolean;
  onToggleTracking: () => void;
  mirror?: boolean;
}

export const WebcamStrip: React.FC<WebcamStripProps> = ({
  onGesture,
  isTracking,
  onToggleTracking,
  mirror = true,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [gestureData, setGestureData] = useState<GestureData | null>(null);
  const [initError, setInitError] = useState<string | null>(null);
  const [isExpanded, setIsExpanded] = useState<boolean>(false);

  useEffect(() => {
    handTracker.setMirror(mirror);
  }, [mirror]);

  useEffect(() => {
    let active = true;

    async function start() {
      if (!videoRef.current || !canvasRef.current || !isTracking) return;

      try {
        const success = await handTracker.startTracking(
          videoRef.current,
          canvasRef.current,
          (data) => {
            if (!active) return;
            setGestureData(data);
            onGesture(data);
          }
        );

        if (!success && active) {
          setInitError('Cam access failed');
        }
      } catch (err) {
        if (active) setInitError('Tracker error');
      }
    }

    if (isTracking) {
      start();
    } else {
      handTracker.stopTracking();
    }

    return () => {
      active = false;
      handTracker.stopTracking();
    };
  }, [isTracking, onGesture]);

  const angle = gestureData?.steeringAngle ?? 0;
  const isDetected = gestureData?.detected ?? false;
  const isDualHand = gestureData?.actionLabel?.includes('Dual-Hand');

  return (
    <div className="absolute top-4 left-4 z-40 select-none pointer-events-auto flex flex-col gap-1.5">
      {/* Live Webcam Tracking Container */}
      <div
        className={`relative bg-slate-900/85 backdrop-blur-md rounded-2xl overflow-hidden shadow-2xl transition-all duration-200 border ${
          isDetected
            ? 'border-cyan-500/60 shadow-cyan-500/10'
            : 'border-slate-800 shadow-slate-950/50'
        } ${isExpanded ? 'w-56 h-36' : 'w-40 h-24'}`}
      >
        {/* Hidden video element */}
        <video ref={videoRef} className="hidden" playsInline muted />

        {/* Canvas with skeletal landmark & steering wheel overlays */}
        <canvas
          ref={canvasRef}
          width={220}
          height={130}
          className={`w-full h-full object-cover ${mirror ? 'transform scale-x-[-1]' : ''}`}
        />

        {!isTracking && (
          <div className="absolute inset-0 bg-slate-950/90 flex flex-col items-center justify-center text-slate-400 gap-1 p-2 text-center">
            <Camera className="w-6 h-6 text-slate-500" />
            <span className="text-[10px] font-semibold text-slate-400">Camera Off</span>
          </div>
        )}

        {initError && (
          <div className="absolute inset-0 bg-rose-950/90 p-2 text-center flex flex-col items-center justify-center text-[10px] text-rose-300 font-medium gap-1">
            <span>{initError}</span>
            <span className="text-[9px] text-rose-400">Allow camera permissions</span>
          </div>
        )}

        {/* Top Badges */}
        <div className="absolute top-2 left-2 right-2 flex items-center justify-between pointer-events-none">
          <div className="flex items-center gap-1">
            {isDualHand ? (
              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-cyan-500 text-slate-950 uppercase tracking-tight shadow-sm">
                2H Wheel
              </span>
            ) : isDetected ? (
              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-500/90 text-slate-950 uppercase tracking-tight shadow-sm">
                1H Tilt
              </span>
            ) : (
              <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded-full bg-slate-800/80 text-slate-400">
                Searching
              </span>
            )}
          </div>

          <div
            className={`w-2.5 h-2.5 rounded-full border border-slate-900 transition-all ${
              isDetected
                ? 'bg-emerald-400 shadow-sm shadow-emerald-400 scale-110'
                : 'bg-amber-400/60'
            }`}
            title={isDetected ? 'Hand Tracked' : 'Searching for hands'}
          />
        </div>

        {/* Bottom Live Angle Indicator */}
        {isDetected && (
          <div className="absolute bottom-1.5 left-2 bg-slate-950/80 backdrop-blur-sm border border-slate-800 px-2 py-0.5 rounded-lg text-[10px] font-mono text-cyan-300 font-bold">
            {angle > 0 ? `+${angle}°` : `${angle}°`}
          </div>
        )}

        {/* Camera controls */}
        <div className="absolute bottom-1.5 right-1.5 flex items-center gap-1 bg-slate-950/70 p-0.5 rounded-lg border border-slate-800/80">
          <button
            onClick={() => setIsExpanded(!isExpanded)}
            className="p-1 rounded text-slate-400 hover:text-white transition-colors"
            title={isExpanded ? 'Minimize Video' : 'Expand Video'}
          >
            {isExpanded ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
          </button>
          <button
            onClick={onToggleTracking}
            className="p-1 rounded text-slate-400 hover:text-white transition-colors"
            title={isTracking ? 'Disable Camera' : 'Enable Camera'}
          >
            <Camera className="w-3 h-3" />
          </button>
        </div>
      </div>
    </div>
  );
};
