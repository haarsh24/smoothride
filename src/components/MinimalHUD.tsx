import React from 'react';
import {
  Sun,
  Sunset,
  Moon,
  Leaf,
  Volume2,
  VolumeX,
  Compass,
} from 'lucide-react';
import { EnvironmentPreset, PlayerBikeState } from '../types';

interface MinimalHUDProps {
  bikeState: PlayerBikeState;
  environment: EnvironmentPreset;
  onEnvironmentChange: (env: EnvironmentPreset) => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
}

export const MinimalHUD: React.FC<MinimalHUDProps> = ({
  bikeState,
  environment,
  onEnvironmentChange,
  soundEnabled,
  onToggleSound,
}) => {
  return (
    <div className="absolute inset-0 pointer-events-none p-4 flex flex-col justify-between select-none z-30">
      {/* TOP BAR: Environment Selectors & Sound Toggle (Right) */}
      <div className="flex items-start justify-end w-full gap-2">
        <div className="pointer-events-auto bg-slate-900/80 backdrop-blur-md border border-slate-800/80 rounded-2xl p-1.5 shadow-xl flex items-center gap-1">
          {/* Atmosphere Selectors */}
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

          {/* Audio Toggle */}
          <button
            onClick={onToggleSound}
            className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800/60 transition-all"
            title={soundEnabled ? 'Mute Audio' : 'Unmute Audio'}
          >
            {soundEnabled ? <Volume2 className="w-4 h-4 text-cyan-400" /> : <VolumeX className="w-4 h-4 text-slate-500" />}
          </button>
        </div>
      </div>

      {/* BOTTOM BAR: Distance Indicator */}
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

