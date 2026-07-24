import React from 'react';
import { X, Camera, Sliders, FlipHorizontal, Volume2, VolumeX, Sun, Sunset, Moon, Leaf } from 'lucide-react';
import { EnvironmentPreset, GameSettings } from '../types';

interface SettingsPanelProps {
  isOpen: boolean;
  onClose: () => void;
  settings: GameSettings;
  onUpdateSettings: (newSettings: Partial<GameSettings>) => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
}

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  isOpen,
  onClose,
  settings,
  onUpdateSettings,
  soundEnabled,
  onToggleSound,
}) => {
  if (!isOpen) return null;

  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-md">
      <div className="w-full max-w-md p-6 bg-slate-900/95 border border-slate-700/80 rounded-2xl shadow-2xl text-slate-100 relative pointer-events-auto">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 mb-4 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <Sliders className="w-5 h-5 text-cyan-400" />
            <h2 className="text-lg font-bold">Driver Settings</h2>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Settings Form */}
        <div className="space-y-5">
          {/* Camera View */}
          <div>
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2 block flex items-center gap-1.5">
              <Camera className="w-3.5 h-3.5 text-cyan-400" /> Camera Perspective
            </label>
            <div className="grid grid-cols-4 gap-2">
              {(['chase', 'close', 'far', 'cockpit'] as const).map((mode) => (
                <button
                  key={mode}
                  onClick={() => onUpdateSettings({ cameraPreset: mode })}
                  className={`py-2 px-1 rounded-xl text-xs font-semibold capitalize transition-all border ${
                    settings.cameraPreset === mode
                      ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/50 shadow-sm'
                      : 'bg-slate-800/60 text-slate-400 border-slate-700/60 hover:bg-slate-800 hover:text-slate-200'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          {/* Mirror Toggle */}
          <div className="flex items-center justify-between p-3 bg-slate-800/40 border border-slate-700/50 rounded-xl">
            <div className="flex items-center gap-2">
              <FlipHorizontal className="w-4 h-4 text-slate-300" />
              <div>
                <div className="text-sm font-medium">Mirror Video Feed</div>
                <div className="text-xs text-slate-400">Flips camera horizontally for natural hand steering</div>
              </div>
            </div>
            <button
              onClick={() => onUpdateSettings({ mirrorVideo: !settings.mirrorVideo })}
              className={`w-12 h-6 rounded-full transition-colors relative flex items-center p-0.5 ${
                settings.mirrorVideo ? 'bg-cyan-500' : 'bg-slate-700'
              }`}
            >
              <div
                className={`w-5 h-5 rounded-full bg-white transition-transform ${
                  settings.mirrorVideo ? 'translate-x-6' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Sensitivity Slider */}
          <div>
            <div className="flex justify-between items-center mb-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Steering Responsiveness
              </label>
              <span className="text-xs font-mono font-bold text-cyan-400">
                {settings.steeringSensitivity}x
              </span>
            </div>
            <input
              type="range"
              min="1"
              max="10"
              value={settings.steeringSensitivity}
              onChange={(e) => onUpdateSettings({ steeringSensitivity: parseInt(e.target.value, 10) })}
              className="w-full accent-cyan-400 cursor-pointer h-2 bg-slate-800 rounded-lg appearance-none"
            />
          </div>

          {/* Atmosphere Picker */}
          <div>
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2 block">
              Atmosphere Environment
            </label>
            <div className="grid grid-cols-4 gap-2">
              {[
                { id: 'sunset', name: 'Sunset', icon: Sunset, color: 'amber' },
                { id: 'daylight', name: 'Daylight', icon: Sun, color: 'sky' },
                { id: 'autumn', name: 'Autumn', icon: Leaf, color: 'orange' },
                { id: 'night', name: 'Night', icon: Moon, color: 'indigo' },
              ].map((env) => {
                const Icon = env.icon;
                const isSelected = settings.environment === env.id;
                return (
                  <button
                    key={env.id}
                    onClick={() => onUpdateSettings({ environment: env.id as EnvironmentPreset })}
                    className={`py-2 px-2 rounded-xl text-xs font-semibold flex flex-col items-center gap-1 transition-all border ${
                      isSelected
                        ? 'bg-slate-800 text-white border-cyan-500/60 shadow-sm'
                        : 'bg-slate-800/40 text-slate-400 border-slate-700/50 hover:bg-slate-800 hover:text-slate-200'
                    }`}
                  >
                    <Icon className={`w-4 h-4 ${isSelected ? 'text-cyan-400' : 'text-slate-400'}`} />
                    <span className="capitalize">{env.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Sound Mute Toggle */}
          <div className="flex items-center justify-between p-3 bg-slate-800/40 border border-slate-700/50 rounded-xl">
            <div className="flex items-center gap-2">
              {soundEnabled ? <Volume2 className="w-4 h-4 text-cyan-400" /> : <VolumeX className="w-4 h-4 text-slate-400" />}
              <span className="text-sm font-medium">Engine & Ambience Sound</span>
            </div>
            <button
              onClick={onToggleSound}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                soundEnabled
                  ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                  : 'bg-slate-800 text-slate-400 border-slate-700'
              }`}
            >
              {soundEnabled ? 'Enabled' : 'Muted'}
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="mt-6 pt-4 border-t border-slate-800 flex justify-end">
          <button
            onClick={onClose}
            className="px-5 py-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs rounded-xl transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
