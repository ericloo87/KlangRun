import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Cloud,
  CloudLightning,
  CloudRain,
  Home,
  Pause,
  Play,
  RotateCcw,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ResultModal } from './components/ResultModal';
import { TitleScreen } from './components/TitleScreen';
import {
  BEST_SCORE_STORAGE_KEY,
  CRUISE_SPEED_KMH,
  MAX_SPEED_KMH,
  ROUTE_ZONES,
  TOTAL_ROUTE_KM,
} from './game/constants';
import { KlangRunEngine } from './game/engine';
import { SoundEngine } from './game/sound';
import { HudSnapshot, InputState, WeatherKind } from './game/types';

function loadInitialBestScore(): number {
  try {
    const val = localStorage.getItem(BEST_SCORE_STORAGE_KEY);
    return val ? Math.max(0, parseInt(val, 10) || 0) : 0;
  } catch {
    return 0;
  }
}

function getInitialHud(): HudSnapshot {
  const bestScore = loadInitialBestScore();
  return {
    screen: 'TITLE_MENU',
    speedKmh: CRUISE_SPEED_KMH,
    maxSpeedKmh: MAX_SPEED_KMH,
    effectiveMaxSpeedKmh: MAX_SPEED_KMH,
    hp: 100,
    maxHp: 100,
    distanceKm: 0,
    totalKm: TOTAL_ROUTE_KM,
    score: 0,
    bestScore,
    nearMissStreak: 0,
    zoneIndex: 0,
    zoneName: ROUTE_ZONES[0].name,
    zoneSubtitle: ROUTE_ZONES[0].subtitle,
    weather: 'sunny',
    weatherLabel: 'Sunny',
    roadConditionLabel: 'Dry Asphalt',
    rainIntensity: 0,
    floodLevel: 0,
    difficultyPercent: 0,
    elapsedSeconds: 0,
    zoneBannerText: null,
    rearWarnings: [],
    stats: {
      score: 0,
      distanceKm: 0,
      elapsedSeconds: 0,
      topSpeedKmh: CRUISE_SPEED_KMH,
      nearMisses: 0,
      obstaclesHit: 0,
      pedestriansLaunchedByTraffic: 0,
      zoneReached: ROUTE_ZONES[0].name,
      causeOfEnd: '',
    },
  };
}

function WeatherIcon({ weather, className }: { weather: WeatherKind; className?: string }) {
  switch (weather) {
    case 'sunny':
      return <Sun className={className} />;
    case 'overcast':
      return <Cloud className={className} />;
    case 'rain':
      return <CloudRain className={className} />;
    case 'monsoon_flood':
      return <CloudLightning className={className} />;
  }
}

function getIntegrityStatus(hp: number): { label: string; colorClass: string; barClass: string } {
  if (hp >= 70) {
    return { label: 'Solid', colorClass: 'text-emerald-400', barClass: 'bg-emerald-500' };
  }
  if (hp >= 38) {
    return { label: 'Battered', colorClass: 'text-amber-400', barClass: 'bg-amber-500' };
  }
  return { label: 'Critical', colorClass: 'text-red-400', barClass: 'bg-red-500' };
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<KlangRunEngine | null>(null);
  const soundRef = useRef<SoundEngine | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(() => getInitialHud());
  const [muted, setMuted] = useState(false);

  // Initialize game engine & canvas loop once
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const sound = new SoundEngine();
    soundRef.current = sound;

    const engine = new KlangRunEngine(canvas, sound, (snapshot) => {
      setHud(snapshot);
    });
    engineRef.current = engine;
    engine.startLoop();

    const handleResize = () => engine.resizeCanvas();
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  // Keyboard controls (Arrows + WASD + Pause + Quick Start/Restart)
  useEffect(() => {
    const mapKey = (code: string): keyof InputState | null => {
      if (code === 'ArrowUp' || code === 'KeyW') return 'up';
      if (code === 'ArrowDown' || code === 'KeyS') return 'down';
      if (code === 'ArrowLeft' || code === 'KeyA') return 'left';
      if (code === 'ArrowRight' || code === 'KeyD') return 'right';
      return null;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const engine = engineRef.current;
      if (!engine) return;

      const screen = engine.getScreen();

      if (e.code === 'KeyP' || e.code === 'Escape') {
        if (screen === 'PLAYING' || screen === 'PAUSED') {
          e.preventDefault();
          engine.togglePause();
        }
        return;
      }

      if ((e.code === 'Enter' || e.code === 'Space') && screen === 'TITLE_MENU') {
        e.preventDefault();
        engine.startNewRide();
        return;
      }

      if ((e.code === 'Enter' || e.code === 'KeyR') && (screen === 'GAME_OVER' || screen === 'VICTORY')) {
        e.preventDefault();
        engine.startNewRide();
        return;
      }

      const mapped = mapKey(e.code);
      if (mapped) {
        e.preventDefault();
        engine.setInput(mapped, true);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const engine = engineRef.current;
      if (!engine) return;
      const mapped = mapKey(e.code);
      if (mapped) {
        e.preventDefault();
        engine.setInput(mapped, false);
      }
    };

    const onBlur = () => {
      engineRef.current?.clearInputs();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  const handleStart = useCallback(() => {
    engineRef.current?.startNewRide();
  }, []);

  const handlePauseToggle = useCallback(() => {
    engineRef.current?.togglePause();
  }, []);

  const handleReturnMenu = useCallback(() => {
    engineRef.current?.returnToMenu();
  }, []);

  const handleToggleMute = useCallback(() => {
    if (!soundRef.current) return;
    const nextMuted = soundRef.current.toggleMute();
    setMuted(nextMuted);
  }, []);

  const setTouchInput = useCallback((key: keyof InputState, pressed: boolean) => {
    engineRef.current?.setInput(key, pressed);
  }, []);

  const progressPercent = Math.min(100, (hud.distanceKm / hud.totalKm) * 100);
  const speedPercent = Math.min(100, (hud.speedKmh / hud.maxSpeedKmh) * 100);
  const integrity = getIntegrityStatus(hud.hp);
  const isTitle = hud.screen === 'TITLE_MENU';

  return (
    <div className="relative h-dvh w-screen overflow-hidden bg-stone-950 text-stone-100 select-none">
      {/* Active Play & Persistent Canvas Stage */}
      <div
        className={`flex h-full w-full flex-col touch-none lg:grid lg:grid-cols-[280px_minmax(0,1fr)_280px] ${
          isTitle ? 'pointer-events-none opacity-0' : 'opacity-100'
        }`}
      >
        {/* Mobile/Tablet Compact Top HUD Bar */}
        <header className="flex items-center justify-between gap-3 border-b border-stone-800 bg-stone-900/95 px-4 py-2.5 lg:hidden">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <div className="truncate font-display text-lg font-bold leading-none text-white">
                {hud.zoneName}
              </div>
              <span className="text-stone-600" aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 text-xs font-medium text-sky-300 shrink-0">
                <WeatherIcon weather={hud.weather} className="h-3.5 w-3.5" />
                <span>{hud.weatherLabel}</span>
              </span>
            </div>
            <div className="mt-1 flex items-center gap-2 text-xs text-stone-400">
              <span className="font-mono-tabular text-amber-400">
                {hud.distanceKm.toFixed(1)}/{hud.totalKm.toFixed(0)} km
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular text-stone-200">{hud.speedKmh} km/h</span>
              <span aria-hidden="true">·</span>
              <span className={`font-mono-tabular font-semibold ${integrity.colorClass}`}>
                HP {hud.hp}
              </span>
              {hud.floodLevel >= 0.2 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular text-sky-400">
                    Flood {Math.round(hud.floodLevel * 100)}%
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="font-mono-tabular text-sm font-bold text-stone-100 mr-1">
              {hud.score.toLocaleString()}
            </span>
            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-stone-800 bg-stone-950 text-stone-300 cursor-pointer"
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4 text-amber-400" />}
            </button>
            <button
              type="button"
              onClick={handlePauseToggle}
              aria-label={hud.screen === 'PAUSED' ? 'Resume game' : 'Pause game'}
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-stone-800 bg-stone-950 text-stone-300 cursor-pointer"
            >
              {hud.screen === 'PAUSED' ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
            </button>
          </div>
        </header>

        {/* Desktop Left Sidebar: Route Map from Bukit Raja to Port Klang */}
        <aside className="hidden lg:flex flex-col justify-between border-r border-stone-800 bg-stone-900/75 p-6">
          <div>
            <div className="flex items-center justify-between border-b border-stone-800 pb-4">
              <span className="font-display text-2xl font-extrabold tracking-wide text-white">
                KLANG RUN
              </span>
              <span className="font-mono-tabular text-xs font-semibold text-amber-400">
                {hud.distanceKm.toFixed(1)} / {hud.totalKm.toFixed(1)} km
              </span>
            </div>

            {/* Route Progress Bar */}
            <div className="mt-5">
              <div className="flex items-baseline justify-between text-xs text-stone-400">
                <span>Route Progress</span>
                <span className="font-mono-tabular font-semibold text-stone-200">
                  {Math.round(progressPercent)}%
                </span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-stone-800">
                <div
                  className="h-full bg-amber-500 transition-[width] duration-150"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>

            {/* Vertical 5-Stage Klang Checkpoint List */}
            <ol className="mt-6 space-y-3.5">
              {ROUTE_ZONES.map((zone, idx) => {
                const isActive = idx === hud.zoneIndex;
                const isPassed = idx < hud.zoneIndex;
                return (
                  <li
                    key={zone.id}
                    className={`rounded-lg border px-3.5 py-2.5 transition-colors ${
                      isActive
                        ? 'border-amber-500/50 bg-stone-800/90'
                        : 'border-stone-800/60 bg-stone-900/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-sm font-semibold ${
                          isActive
                            ? 'text-amber-400'
                            : isPassed
                            ? 'text-emerald-400'
                            : 'text-stone-400'
                        }`}
                      >
                        {zone.shortName}
                      </span>
                      <span className="font-mono-tabular text-xs text-stone-500">
                        {isPassed ? 'Cleared' : `${zone.startKm.toFixed(1)} km`}
                      </span>
                    </div>
                    {isActive && (
                      <p className="mt-1 text-xs leading-snug text-stone-300">{zone.subtitle}</p>
                    )}
                  </li>
                );
              })}
            </ol>
          </div>

          {/* Weather & Road Flood Condition + Escalating Street Intensity */}
          <div className="space-y-4 border-t border-stone-800 pt-4">
            <div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-stone-400">Weather</span>
                <span className="inline-flex items-center gap-1.5 font-semibold text-stone-100">
                  <WeatherIcon
                    weather={hud.weather}
                    className={`h-3.5 w-3.5 ${
                      hud.weather === 'sunny'
                        ? 'text-amber-400'
                        : hud.weather === 'overcast'
                        ? 'text-stone-300'
                        : 'text-sky-400'
                    }`}
                  />
                  <span>{hud.weatherLabel}</span>
                </span>
              </div>
              <div className="mt-2 flex items-baseline justify-between text-xs">
                <span className="text-stone-400">{hud.roadConditionLabel}</span>
                <span className="font-mono-tabular font-semibold text-sky-300">
                  {Math.round(hud.floodLevel * 100)}%
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-stone-800">
                <div
                  className="h-full bg-sky-400 transition-[width] duration-200"
                  style={{ width: `${Math.round(hud.floodLevel * 100)}%` }}
                />
              </div>
              {hud.floodLevel >= 0.25 && (
                <p className="mt-1.5 text-[11px] leading-snug text-sky-300/90">
                  Flood drag active · top speed capped at{' '}
                  <span className="font-mono-tabular font-semibold">{hud.effectiveMaxSpeedKmh} km/h</span>
                </p>
              )}
            </div>

            <div className="border-t border-stone-800/80 pt-3">
              <div className="flex items-baseline justify-between text-xs text-stone-400">
                <span>Traffic Intensity</span>
                <span className="font-mono-tabular font-semibold text-stone-200">
                  {hud.difficultyPercent}%
                </span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-stone-800">
                <div
                  className="h-full bg-gradient-to-r from-emerald-500 via-amber-500 to-red-500 transition-[width] duration-200"
                  style={{ width: `${Math.max(8, hud.difficultyPercent)}%` }}
                />
              </div>
              <p className="mt-2 text-xs text-stone-500">
                Remaining to Port Klang:{' '}
                <span className="font-mono-tabular text-stone-300">
                  {Math.max(0, hud.totalKm - hud.distanceKm).toFixed(2)} km
                </span>
              </p>
            </div>
          </div>
        </aside>

        {/* Center Game Canvas Viewport */}
        <main className="relative flex min-h-0 min-w-0 flex-1 items-center justify-center bg-stone-950 p-1.5 sm:p-3">
          <div className="relative flex h-full w-full min-h-0 min-w-0 items-center justify-center">
            <canvas
              ref={canvasRef}
              width={760}
              height={900}
              className="game-canvas-fit block rounded-lg border border-stone-800 shadow-2xl"
            />

            {/* Brief Zone Transition Banner (top of road, non-blocking) */}
            {hud.zoneBannerText && hud.screen === 'PLAYING' && (
              <div className="pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 rounded-lg border border-emerald-400/50 bg-emerald-900/90 px-5 py-2 text-center shadow-lg">
                <div className="font-display text-lg font-extrabold tracking-wider text-white whitespace-nowrap">
                  {hud.zoneBannerText}
                </div>
              </div>
            )}
          </div>
        </main>

        {/* Desktop Right Sidebar: Speedometer, Bike Integrity, Score & Controls */}
        <aside className="hidden lg:flex flex-col justify-between border-l border-stone-800 bg-stone-900/75 p-6">
          <div className="space-y-6">
            {/* Speedometer */}
            <div className="border-b border-stone-800 pb-5">
              <div className="flex items-baseline justify-between">
                <span className="text-xs font-medium text-stone-400">Speed</span>
                {hud.floodLevel >= 0.25 && (
                  <span className="text-[11px] font-medium text-sky-400">Flood Drag</span>
                )}
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="font-mono-tabular text-5xl font-bold tracking-tight text-white">
                  {hud.speedKmh}
                </span>
                <span className="text-sm font-medium text-stone-400">km/h</span>
              </div>
              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-stone-800">
                <div
                  className={`h-full transition-[width] duration-75 ${
                    hud.floodLevel >= 0.35
                      ? 'bg-sky-400'
                      : hud.speedKmh > 105
                      ? 'bg-amber-400'
                      : 'bg-sky-400'
                  }`}
                  style={{ width: `${speedPercent}%` }}
                />
              </div>
              <div className="mt-1.5 flex justify-between font-mono-tabular text-[11px] text-stone-500">
                <span>22</span>
                <span>75</span>
                <span>{hud.effectiveMaxSpeedKmh} km/h cap</span>
              </div>
            </div>

            {/* Bike Integrity (non-hue-only: bar + numbers + explicit status label) */}
            <div className="border-b border-stone-800 pb-5">
              <div className="flex items-baseline justify-between">
                <span className="text-xs font-medium text-stone-400">Bike Integrity</span>
                <span className={`text-xs font-semibold ${integrity.colorClass}`}>
                  {hud.hp}/{hud.maxHp} · {integrity.label}
                </span>
              </div>
              <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-stone-800">
                <div
                  className={`h-full transition-[width] duration-150 ${integrity.barClass}`}
                  style={{ width: `${Math.max(0, (hud.hp / hud.maxHp) * 100)}%` }}
                />
              </div>
            </div>

            {/* Score & Near-Miss Streak */}
            <div className="space-y-3 border-b border-stone-800 pb-5">
              <div className="flex items-baseline justify-between">
                <span className="text-xs text-stone-400">Score</span>
                <span className="font-mono-tabular text-2xl font-bold text-amber-400">
                  {hud.score.toLocaleString()}
                </span>
              </div>
              <div className="flex items-baseline justify-between text-xs">
                <span className="text-stone-400">Best Score</span>
                <span className="font-mono-tabular font-semibold text-stone-200">
                  {hud.bestScore.toLocaleString()}
                </span>
              </div>
              <div className="flex items-baseline justify-between text-xs">
                <span className="text-stone-400">Close-Call Streak</span>
                <span className="font-mono-tabular font-semibold text-emerald-400">
                  {hud.nearMissStreak > 0 ? `x${hud.nearMissStreak}` : '0'}
                </span>
              </div>
            </div>

            {/* Quick Action Buttons */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handlePauseToggle}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-stone-700 bg-stone-800 px-3 py-2.5 text-xs font-semibold text-stone-100 transition-colors hover:bg-stone-700 cursor-pointer whitespace-nowrap"
              >
                {hud.screen === 'PAUSED' ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                <span>{hud.screen === 'PAUSED' ? 'Resume' : 'Pause'}</span>
              </button>
              <button
                type="button"
                onClick={handleToggleMute}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-stone-700 bg-stone-800 px-3 py-2.5 text-xs font-semibold text-stone-100 transition-colors hover:bg-stone-700 cursor-pointer whitespace-nowrap"
              >
                {muted ? <VolumeX className="h-3.5 w-3.5 text-stone-400" /> : <Volume2 className="h-3.5 w-3.5 text-amber-400" />}
                <span>{muted ? 'Muted' : 'Sound'}</span>
              </button>
            </div>
          </div>

          {/* Compact Key Legend */}
          <div className="border-t border-stone-800 pt-4 text-xs text-stone-400 space-y-1.5">
            <div className="flex items-center justify-between">
              <span>Throttle / Brake</span>
              <span className="font-mono-tabular text-stone-200">↑ / ↓</span>
            </div>
            <div className="flex items-center justify-between">
              <span>Steer Bike</span>
              <span className="font-mono-tabular text-stone-200">← / →</span>
            </div>
            <div className="flex items-center justify-between">
              <span>Pause</span>
              <span className="font-mono-tabular text-stone-200">P / Esc</span>
            </div>
          </div>
        </aside>

        {/* Mobile/Tablet Touch Controls Footer */}
        <div className="flex items-center justify-between gap-4 border-t border-stone-800 bg-stone-900/95 px-4 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] touch-none lg:hidden">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onContextMenu={(e) => e.preventDefault()}
              onPointerDown={(e) => {
                e.preventDefault();
                setTouchInput('left', true);
              }}
              onPointerUp={() => setTouchInput('left', false)}
              onPointerLeave={() => setTouchInput('left', false)}
              onPointerCancel={() => setTouchInput('left', false)}
              aria-label="Steer left"
              className="flex h-12 w-14 items-center justify-center rounded-lg border border-stone-700 bg-stone-800 text-stone-100 touch-none active:bg-amber-500 active:text-stone-950"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              onContextMenu={(e) => e.preventDefault()}
              onPointerDown={(e) => {
                e.preventDefault();
                setTouchInput('right', true);
              }}
              onPointerUp={() => setTouchInput('right', false)}
              onPointerLeave={() => setTouchInput('right', false)}
              onPointerCancel={() => setTouchInput('right', false)}
              aria-label="Steer right"
              className="flex h-12 w-14 items-center justify-center rounded-lg border border-stone-700 bg-stone-800 text-stone-100 touch-none active:bg-amber-500 active:text-stone-950"
            >
              <ArrowRight className="h-5 w-5" />
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onContextMenu={(e) => e.preventDefault()}
              onPointerDown={(e) => {
                e.preventDefault();
                setTouchInput('down', true);
              }}
              onPointerUp={() => setTouchInput('down', false)}
              onPointerLeave={() => setTouchInput('down', false)}
              onPointerCancel={() => setTouchInput('down', false)}
              aria-label="Brake"
              className="flex h-12 w-14 items-center justify-center rounded-lg border border-stone-700 bg-stone-800 text-red-400 touch-none active:bg-red-500 active:text-white"
            >
              <ArrowDown className="h-5 w-5" />
            </button>
            <button
              type="button"
              onContextMenu={(e) => e.preventDefault()}
              onPointerDown={(e) => {
                e.preventDefault();
                setTouchInput('up', true);
              }}
              onPointerUp={() => setTouchInput('up', false)}
              onPointerLeave={() => setTouchInput('up', false)}
              onPointerCancel={() => setTouchInput('up', false)}
              aria-label="Accelerate"
              className="flex h-12 w-14 items-center justify-center rounded-lg border border-amber-500/60 bg-amber-500 text-stone-950 touch-none active:bg-amber-400"
            >
              <ArrowUp className="h-5 w-5" />
            </button>
          </div>
        </div>
      </div>

      {/* Title Screen Overlay */}
      {isTitle && (
        <div className="fixed inset-0 z-20">
          <TitleScreen
            bestScore={hud.bestScore}
            muted={muted}
            onToggleMute={handleToggleMute}
            onStart={handleStart}
          />
        </div>
      )}

      {/* Pause Modal */}
      {hud.screen === 'PAUSED' && (
        <div
          className="fixed inset-0 z-30 flex items-center justify-center bg-stone-950/75 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pause-title"
        >
          <div className="w-full max-w-sm rounded-xl border border-stone-800 bg-stone-900 p-6 shadow-2xl">
            <p className="text-xs font-medium text-amber-400">{hud.zoneName}</p>
            <h2 id="pause-title" className="mt-1 font-display text-4xl font-extrabold text-white">
              Ride Paused
            </h2>
            <p className="mt-1.5 text-sm text-stone-400">
              {hud.distanceKm.toFixed(2)} km covered · {hud.speedKmh} km/h
            </p>
            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={handlePauseToggle}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-amber-500 px-5 py-3 text-sm font-bold text-stone-950 transition-colors hover:bg-amber-400 cursor-pointer"
              >
                <Play className="h-4 w-4 fill-stone-950" />
                <span>Resume Ride</span>
              </button>
              <button
                type="button"
                onClick={handleStart}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-stone-700 bg-stone-800 px-5 py-2.5 text-sm font-semibold text-stone-100 transition-colors hover:bg-stone-700 cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Restart from Bukit Raja</span>
              </button>
              <button
                type="button"
                onClick={handleReturnMenu}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-stone-800 bg-stone-950 px-5 py-2.5 text-sm font-medium text-stone-300 transition-colors hover:bg-stone-800 cursor-pointer"
              >
                <Home className="h-4 w-4" />
                <span>Main Menu</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Victory or Game Over Modal */}
      {(hud.screen === 'VICTORY' || hud.screen === 'GAME_OVER') && (
        <ResultModal
          hud={hud}
          isVictory={hud.screen === 'VICTORY'}
          onRestart={handleStart}
          onMenu={handleReturnMenu}
        />
      )}
    </div>
  );
}
