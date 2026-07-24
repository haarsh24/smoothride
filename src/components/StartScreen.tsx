import React, { useState } from 'react';
import { Play, Sliders, Hand, ShieldCheck } from 'lucide-react';

interface StartScreenProps {
  onStart: () => void;
  onCalibrate: () => void;
  currentHandDistance: number;
  trackingActive: boolean;
}

export const StartScreen: React.FC<StartScreenProps> = ({
  onStart,
  onCalibrate,
  currentHandDistance,
  trackingActive,
}) => {
  const [calibrated, setCalibrated] = useState(false);

  const handleCalibrateClick = () => {
    onCalibrate();
    setCalibrated(true);
  };

  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-md transition-all duration-300">
      <div className="w-full max-w-xl p-8 bg-slate-900/90 border border-slate-700/60 rounded-2xl shadow-2xl text-slate-100 flex flex-col items-center text-center">
        {/* Header Branding */}
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-cyan-400 text-xs font-semibold tracking-wider uppercase mb-3">
          <ShieldCheck className="w-4 h-4" /> MediaPipe Hand Tracking
        </div>
        
        <h1 className="text-4xl sm:text-5xl font-black tracking-tight bg-gradient-to-r from-cyan-400 via-sky-200 to-indigo-400 bg-clip-text text-transparent mb-2">
          SMOOTHRIDE
        </h1>
        <p className="text-slate-300 text-sm sm:text-base max-w-md mb-8">
          A soothing, hand-tracked driving experience. Hold up your hands and steer through sweeping curves.
        </p>

        {/* 3-Step Guide */}
        <div className="grid grid-cols-3 gap-3 w-full mb-8 text-left">
          <div className="p-3 bg-slate-800/60 border border-slate-700/50 rounded-xl flex flex-col items-center text-center">
            <div className="w-9 h-9 rounded-lg bg-cyan-500/20 text-cyan-400 flex items-center justify-center mb-2">
              <Hand className="w-5 h-5" />
            </div>
            <span className="text-xs font-semibold text-slate-200">1. Both Hands Up</span>
            <span className="text-[11px] text-slate-400 mt-1">Form a virtual steering wheel</span>
          </div>

          <div className="p-3 bg-slate-800/60 border border-slate-700/50 rounded-xl flex flex-col items-center text-center">
            <div className="w-9 h-9 rounded-lg bg-indigo-500/20 text-indigo-400 flex items-center justify-center mb-2">
              <Sliders className="w-5 h-5" />
            </div>
            <span className="text-xs font-semibold text-slate-200">2. Rotate to Steer</span>
            <span className="text-[11px] text-slate-400 mt-1">Tilt left or right to turn</span>
          </div>

          <div className="p-3 bg-slate-800/60 border border-slate-700/50 rounded-xl flex flex-col items-center text-center">
            <div className="w-9 h-9 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center mb-2">
              <Play className="w-5 h-5" />
            </div>
            <span className="text-xs font-semibold text-slate-200">3. Height = Speed</span>
            <span className="text-[11px] text-slate-400 mt-1">Raise hands for throttle</span>
          </div>
        </div>

        {/* Live Calibration Status & Action */}
        <div className="w-full p-4 mb-8 bg-slate-800/40 border border-slate-700/40 rounded-xl flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="text-left">
            <div className="text-xs font-medium text-slate-300">
              Hand Distance Calibration:
            </div>
            <div className="text-sm font-semibold text-cyan-400">
              {trackingActive
                ? `Detected distance: ${(currentHandDistance * 100).toFixed(0)} px`
                : 'Waiting for webcam preview...'}
            </div>
          </div>

          <button
            onClick={handleCalibrateClick}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-700 active:bg-slate-600 border border-slate-600 rounded-lg text-xs font-semibold text-cyan-300 transition-colors flex items-center gap-2 whitespace-nowrap"
          >
            <Sliders className="w-4 h-4" />
            {calibrated ? 'Recalibrate' : 'Calibrate Position'}
          </button>
        </div>

        {/* Start Button */}
        <button
          onClick={onStart}
          className="w-full py-4 px-8 bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 active:scale-[0.99] text-white font-bold text-lg rounded-xl shadow-lg shadow-cyan-500/25 transition-all flex items-center justify-center gap-3 cursor-pointer"
        >
          <Play className="w-6 h-6 fill-current" />
          START DRIVING
        </button>
      </div>
    </div>
  );
};
