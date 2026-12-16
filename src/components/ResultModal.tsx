import { Flag, RotateCcw, Home, ShieldAlert } from 'lucide-react';
import { HudSnapshot } from '../game/types';

interface ResultModalProps {
  hud: HudSnapshot;
  isVictory: boolean;
  onRestart: () => void;
  onMenu: () => void;
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function ResultModal({ hud, isVictory, onRestart, onMenu }: ResultModalProps) {
  const { stats } = hud;
  const isNewBest = stats.score > 0 && stats.score >= hud.bestScore;

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-stone-950/80 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="result-modal-title"
    >
      <div className="w-full max-w-lg rounded-xl border border-stone-800 bg-stone-900 p-6 sm:p-8 shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-stone-800 pb-5">
          <div>
            <p
              className={`text-xs font-semibold tracking-wide ${
                isVictory ? 'text-emerald-400' : 'text-red-400'
              }`}
            >
              {isVictory ? 'Route Complete · Port Klang Reached' : `Wiped Out · ${stats.zoneReached}`}
            </p>
            <h2
              id="result-modal-title"
              className="mt-1 font-display text-4xl font-extrabold tracking-tight text-white"
            >
              {isVictory ? 'Arrived at Port Klang!' : 'Bike Wrecked'}
            </h2>
            <p className="mt-1.5 text-sm text-stone-400">{stats.causeOfEnd}</p>
          </div>
          <div
            className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border ${
              isVictory
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                : 'border-red-500/30 bg-red-500/10 text-red-400'
            }`}
          >
            {isVictory ? <Flag className="h-6 w-6" /> : <ShieldAlert className="h-6 w-6" />}
          </div>
        </div>

        {/* Score highlight */}
        <div className="mt-5 flex items-baseline justify-between border-b border-stone-800 pb-5">
          <div>
            <div className="text-xs text-stone-400">Final Score</div>
            <div className="mt-0.5 font-mono-tabular text-4xl font-bold text-amber-400">
              {stats.score.toLocaleString()}
            </div>
          </div>
          <div className="text-right">
            <div className="text-xs text-stone-400">
              {isNewBest ? 'New Personal Best' : 'Personal Best'}
            </div>
            <div className="mt-0.5 font-mono-tabular text-lg font-semibold text-stone-200">
              {hud.bestScore.toLocaleString()}
            </div>
          </div>
        </div>

        {/* Breakdown grid */}
        <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-xs text-stone-400">Distance Covered</dt>
            <dd className="mt-0.5 font-mono-tabular font-semibold text-stone-100">
              {stats.distanceKm.toFixed(2)} / {hud.totalKm.toFixed(1)} km
            </dd>
          </div>
          <div>
            <dt className="text-xs text-stone-400">Ride Time</dt>
            <dd className="mt-0.5 font-mono-tabular font-semibold text-stone-100">
              {formatDuration(stats.elapsedSeconds)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-stone-400">Top Speed</dt>
            <dd className="mt-0.5 font-mono-tabular font-semibold text-stone-100">
              {stats.topSpeedKmh} km/h
            </dd>
          </div>
          <div>
            <dt className="text-xs text-stone-400">Close Calls</dt>
            <dd className="mt-0.5 font-mono-tabular font-semibold text-emerald-400">
              {stats.nearMisses}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-stone-400">Hazards Hit</dt>
            <dd className="mt-0.5 font-mono-tabular font-semibold text-stone-100">
              {stats.obstaclesHit}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-stone-400">Pedestrians Sent Flying</dt>
            <dd className="mt-0.5 font-mono-tabular font-semibold text-yellow-300">
              {stats.pedestriansLaunchedByTraffic}
            </dd>
          </div>
        </dl>

        {/* Actions */}
        <div className="mt-7 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onRestart}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-amber-500 px-5 py-3 text-sm font-bold text-stone-950 transition-colors hover:bg-amber-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" />
            <span>Play Again</span>
          </button>
          <button
            type="button"
            onClick={onMenu}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-stone-700 bg-stone-800 px-5 py-3 text-sm font-semibold text-stone-200 transition-colors hover:bg-stone-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-400 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Home className="h-4 w-4" />
            <span>Main Menu</span>
          </button>
        </div>
      </div>
    </div>
  );
}
