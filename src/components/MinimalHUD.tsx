import React from 'react';
import {
  Sun,
  Sunset,
  Moon,
  Leaf,
  Volume2,
  VolumeX,
  Compass,
  Settings,
  AlertTriangle,
  Trophy,
  Gauge,
} from 'lucide-react';
import { EnvironmentPreset, PlayerBikeState } from '../types';

interface MinimalHUDProps {
  bikeState: PlayerBikeState;
  environment: EnvironmentPreset;
  onEnvironmentChange: (env: EnvironmentPreset) => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onOpenSettings: () => void;
}

export const MinimalHUD: React.FC<MinimalHUDProps> = ({
  bikeState,
  environment,
  onEnvironmentChange,
  soundEnabled,
  onToggleSound,
  onOpenSettings,
}) => {
  const bestScore = parseInt(localStorage.getItem('smoothride_best_score') || '0', 10);

  return (
    <div className="absolute inset-0 pointer-events-none p-4 sm:p-6 flex flex-col justify-between select-none z-30">
      {/* TOP ROW: Speedometer & Off-Road Badge (Left) + Score & Quick Tools (Right) */}
      <div className="flex items-start justify-between w-full">
        {/* Speedometer & Status */}
        <div className="pointer-events-auto flex items-center gap-3">
          <div className="bg-slate-900/80 backdrop-blur-md border border-slate-800/80 rounded-2xl px-5 py-3 shadow-2xl flex items-center gap-3">
            <Gauge className="w-6 h-6 text-cyan-400" />
            <div>
              <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">SPEED</div>
              <div className="text-2xl sm:text-3xl font-black font-mono tracking-tight text-white leading-none">
                {Math.round(bikeState.speed)}{' '}
                <span className="text-xs font-semibold text-slate-400">KM/H</span>
              </div>
            </div>
          </div>

          {/* Off-Road Grass Warning Badge */}
          {bikeState.isOffRoad && (
            <div className="animate-bounce bg-red-500/20 backdrop-blur-md border border-red-500/50 rounded-2xl px-3.5 py-2 flex items-center gap-2 text-red-400 shadow-lg shadow-red-500/10">
              <AlertTriangle className="w-4 h-4 animate-pulse" />
              <span className="text-xs font-bold tracking-wider uppercase">OFF-ROAD</span>
            </div>
          )}
        </div>

        {/* Score & Quick Settings Bar */}
        <div className="pointer-events-auto flex items-center gap-2">
          {/* Gates Score Badge */}
          <div className="bg-slate-900/80 backdrop-blur-md border border-slate-800/80 rounded-2xl px-4 py-2.5 shadow-xl flex items-center gap-3">
            <Trophy className="w-4 h-4 text-amber-400" />
            <div className="flex items-center gap-2 font-mono text-xs font-bold">
              <span className="text-amber-300">SCORE: {bikeState.score}</span>
              <span className="text-slate-600">|</span>
              <span className="text-slate-400">BEST: {Math.max(bestScore, bikeState.score)}</span>
            </div>
          </div>

          {/* Environment & Sound Bar */}
          <div className="bg-slate-900/80 backdrop-blur-md border border-slate-800/80 rounded-2xl p-1.5 shadow-xl flex items-center gap-1">
            <button
              onClick={() => onEnvironmentChange('sunset')}
              className={`p-1.5 rounded-xl transition-all ${
                environment === 'sunset'
                  ? 'bg-amber-500/20 text-amber-400 border border-amber-500/40'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
              }`}
              title="Golden Hour Sunset"
            >
              <Sunset className="w-4 h-4" />
            </button>

            <button
              onClick={() => onEnvironmentChange('daylight')}
              className={`p-1.5 rounded-xl transition-all ${
                environment === 'daylight'
                  ? 'bg-sky-500/20 text-sky-400 border border-sky-500/40'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
              }`}
              title="Clear Daylight"
            >
              <Sun className="w-4 h-4" />
            </button>

            <button
              onClick={() => onEnvironmentChange('autumn')}
              className={`p-1.5 rounded-xl transition-all ${
                environment === 'autumn'
                  ? 'bg-orange-500/20 text-orange-400 border border-orange-500/40'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
              }`}
              title="Autumn Landscape"
            >
              <Leaf className="w-4 h-4" />
            </button>

            <button
              onClick={() => onEnvironmentChange('night')}
              className={`p-1.5 rounded-xl transition-all ${
                environment === 'night'
                  ? 'bg-indigo-500/20 text-indigo-400 border border-indigo-500/40'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
              }`}
              title="Indigo Night Drive"
            >
              <Moon className="w-4 h-4" />
            </button>

            <div className="h-4 w-px bg-slate-800 mx-0.5" />

            <button
              onClick={onToggleSound}
              className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800/60 transition-all"
              title={soundEnabled ? 'Mute Audio' : 'Unmute Audio'}
            >
              {soundEnabled ? <Volume2 className="w-4 h-4 text-cyan-400" /> : <VolumeX className="w-4 h-4 text-slate-500" />}
            </button>

            <div className="h-4 w-px bg-slate-800 mx-0.5" />

            {/* Settings Button */}
            <button
              onClick={onOpenSettings}
              className="p-1.5 rounded-xl text-slate-400 hover:text-cyan-400 hover:bg-slate-800/60 transition-all"
              title="Open Settings"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* BOTTOM ROW: Distance Counter */}
      <div className="flex items-end justify-end w-full pointer-events-auto">
        <div className="bg-slate-900/80 backdrop-blur-md border border-slate-800/80 rounded-2xl px-4 py-2 shadow-xl flex items-center gap-2">
          <Compass className="w-4 h-4 text-cyan-400" />
          <span className="text-xs text-slate-400 font-semibold uppercase tracking-wider">Distance:</span>
          <span className="text-sm font-mono font-bold text-white">
            {bikeState.distance.toFixed(2)} km
          </span>
        </div>
      </div>
    </div>
  );
};
