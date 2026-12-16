import { useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Play, Volume2, VolumeX } from 'lucide-react';
import { BEST_TIME_STORAGE_KEY, ROUTE_ZONES, TOTAL_ROUTE_KM } from '../game/constants';
import heroCoverImg from '../assets/images/klang_street_ride_hero_1797403670261.jpg';

const HERO_IMAGE_PATH = heroCoverImg;

interface TitleScreenProps {
  bestScore: number;
  muted: boolean;
  onToggleMute: () => void;
  onStart: () => void;
}

function readBestTime(): string | null {
  try {
    const raw = localStorage.getItem(BEST_TIME_STORAGE_KEY);
    if (!raw) return null;
    const secs = parseFloat(raw);
    if (!Number.isFinite(secs)) return null;
    const mins = Math.floor(secs / 60);
    const rem = Math.floor(secs % 60);
    return `${mins}:${rem.toString().padStart(2, '0')}`;
  } catch {
    return null;
  }
}

export function TitleScreen({ bestScore, muted, onToggleMute, onStart }: TitleScreenProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const bestTime = readBestTime();

  return (
    <div className="relative h-full w-full overflow-y-auto bg-stone-950 text-stone-100">
      {/* Main 1440px-ready container */}
      <div className="mx-auto flex min-h-full max-w-6xl flex-col justify-between px-6 py-6 sm:px-10 sm:py-8">
        {/* Clean top row */}
        <header className="flex items-center justify-between gap-6 border-b border-stone-800/80 pb-4">
          <div className="font-display text-2xl font-extrabold tracking-wide text-stone-100 whitespace-nowrap shrink-0">
            KLANG RUN
          </div>
          <div className="hidden sm:flex items-center gap-3 text-xs font-medium text-stone-400">
            <span>Bandar Bukit Raja</span>
            <span aria-hidden="true">→</span>
            <span>Klang Town</span>
            <span aria-hidden="true">→</span>
            <span>Port Klang</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular text-stone-300">{TOTAL_ROUTE_KM.toFixed(1)} km</span>
          </div>
          <button
            type="button"
            onClick={onToggleMute}
            className="inline-flex items-center gap-2 rounded-lg border border-stone-800 bg-stone-900 px-3.5 py-2 text-xs font-medium text-stone-200 transition-colors hover:border-stone-700 hover:bg-stone-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {muted ? <VolumeX className="h-4 w-4 text-stone-400" /> : <Volume2 className="h-4 w-4 text-amber-400" />}
            <span>{muted ? 'Audio Muted' : 'Audio On'}</span>
          </button>
        </header>

        {/* Primary Hero Section */}
        <main className="my-auto py-6">
          <div className="relative overflow-hidden rounded-xl border border-stone-800 bg-stone-900">
            {/* Hero Cover Artwork with resilient fallback */}
            <div className="relative h-[300px] sm:h-[380px] lg:h-[420px] w-full overflow-hidden bg-gradient-to-br from-stone-900 via-amber-950/40 to-stone-950">
              {!imgFailed ? (
                <img
                  src={HERO_IMAGE_PATH}
                  alt="Motorcyclist weaving through a sunlit Klang street past shophouses and delivery riders toward Port Klang cranes"
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="h-full w-full object-cover object-center"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-amber-900/30 via-stone-900 to-stone-950">
                  <span className="font-display text-5xl font-extrabold tracking-wider text-amber-500/40">
                    BUKIT RAJA → PORT KLANG
                  </span>
                </div>
              )}

              {/* Measured contrast scrim for 4.5:1+ legibility */}
              <div className="absolute inset-0 bg-gradient-to-r from-stone-950/95 via-stone-950/75 to-stone-950/25" />
              <div className="absolute inset-0 bg-gradient-to-t from-stone-950 via-transparent to-stone-950/25" />

              {/* Hero Copy & Single Dominant Primary CTA */}
              <div className="absolute inset-0 flex flex-col justify-end p-6 sm:p-10 lg:max-w-2xl">
                <p className="text-xs font-medium tracking-wide text-amber-400">
                  Bukit Raja, Klang to Port Klang · 5 Escalating Street Zones
                </p>
                <h1 className="mt-2 font-display text-5xl font-extrabold leading-[0.95] tracking-tight text-white sm:text-6xl lg:text-7xl [text-wrap:balance]">
                  Survive the Ride to Port Klang
                </h1>
                <p className="mt-3 max-w-xl text-sm leading-relaxed text-stone-300 sm:text-base">
                  Weave your kapcai through potholes, scattered nails, shattered liquor bottles, blown lorry tyres, reckless no-signal lane-cutters, speeding Grab &amp; Foodpanda riders, and fearless jaywalkers raising one hand to cross.
                </p>

                <div className="mt-6 flex flex-wrap items-center gap-6">
                  <button
                    type="button"
                    onClick={onStart}
                    className="inline-flex items-center gap-2.5 rounded-lg bg-amber-500 px-7 py-3.5 text-base font-bold text-stone-950 transition-transform duration-150 hover:bg-amber-400 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Play className="h-5 w-5 fill-stone-950" />
                    <span>Start Ride</span>
                  </button>

                  <div className="flex items-center gap-4 text-xs text-stone-300">
                    <div>
                      <span className="text-stone-400">Best Score </span>
                      <span className="font-mono-tabular text-sm font-semibold text-white">
                        {bestScore.toLocaleString()}
                      </span>
                    </div>
                    {bestTime && (
                      <>
                        <span className="text-stone-600" aria-hidden="true">·</span>
                        <div>
                          <span className="text-stone-400">Fastest Arrival </span>
                          <span className="font-mono-tabular text-sm font-semibold text-emerald-400">
                            {bestTime}
                          </span>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Clean unboxed bottom strip: Controls + Street Hazards + Route */}
            <div className="grid grid-cols-1 gap-8 border-t border-stone-800 bg-stone-900/95 p-6 sm:p-8 lg:grid-cols-12">
              {/* Controls */}
              <div className="lg:col-span-4">
                <h2 className="font-display text-lg font-bold tracking-wide text-stone-100">
                  Bike Controls
                </h2>
                <div className="mt-3 space-y-2.5 text-sm text-stone-300">
                  <div className="flex items-center justify-between border-b border-stone-800/80 pb-2">
                    <span className="text-stone-400">Accelerate / Brake</span>
                    <span className="inline-flex items-center gap-1.5 font-mono-tabular text-xs font-semibold text-stone-100">
                      <kbd className="inline-flex h-7 w-7 items-center justify-center rounded border border-stone-700 bg-stone-800">
                        <ArrowUp className="h-3.5 w-3.5" />
                      </kbd>
                      <kbd className="inline-flex h-7 w-7 items-center justify-center rounded border border-stone-700 bg-stone-800">
                        <ArrowDown className="h-3.5 w-3.5" />
                      </kbd>
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-b border-stone-800/80 pb-2">
                    <span className="text-stone-400">Steer Left / Right</span>
                    <span className="inline-flex items-center gap-1.5 font-mono-tabular text-xs font-semibold text-stone-100">
                      <kbd className="inline-flex h-7 w-7 items-center justify-center rounded border border-stone-700 bg-stone-800">
                        <ArrowLeft className="h-3.5 w-3.5" />
                      </kbd>
                      <kbd className="inline-flex h-7 w-7 items-center justify-center rounded border border-stone-700 bg-stone-800">
                        <ArrowRight className="h-3.5 w-3.5" />
                      </kbd>
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-stone-400">
                    <span>WASD keys &amp; touch buttons also supported</span>
                    <span className="font-mono-tabular text-stone-300">P · Pause</span>
                  </div>
                </div>
              </div>

              {/* Watch Out For */}
              <div className="lg:col-span-5 lg:border-l lg:border-stone-800 lg:pl-8">
                <h2 className="font-display text-lg font-bold tracking-wide text-stone-100">
                  What Awaits on the Street
                </h2>
                <ul className="mt-3 grid grid-cols-1 gap-2.5 text-sm text-stone-300 sm:grid-cols-2">
                  <li>
                    <span className="font-semibold text-amber-400">Road Debris</span>
                    <p className="text-xs leading-relaxed text-stone-400">
                      Potholes, glinting nails, shattered liquor bottles, blown tyres &amp; slick oil.
                    </p>
                  </li>
                  <li>
                    <span className="font-semibold text-red-400">Reckless Drivers</span>
                    <p className="text-xs leading-relaxed text-stone-400">
                      Cars &amp; vans swerving sharply into your lane without ever using a signal.
                    </p>
                  </li>
                  <li>
                    <span className="font-semibold text-emerald-400">Delivery Speedsters</span>
                    <p className="text-xs leading-relaxed text-stone-400">
                      Fast Grab &amp; Foodpanda riders blasting up from behind and cutting lanes.
                    </p>
                  </li>
                  <li>
                    <span className="font-semibold text-yellow-300">Hand-Raising Crossers</span>
                    <p className="text-xs leading-relaxed text-stone-400">
                      Pedestrians raising one hand expecting you to stop—cars may send them flying.
                    </p>
                  </li>
                </ul>
              </div>

              {/* Route Checkpoints */}
              <div className="lg:col-span-3 lg:border-l lg:border-stone-800 lg:pl-8">
                <h2 className="font-display text-lg font-bold tracking-wide text-stone-100">
                  Route Stages
                </h2>
                <ol className="mt-3 space-y-1.5 text-xs">
                  {ROUTE_ZONES.map((z, idx) => (
                    <li key={z.id} className="flex items-center justify-between text-stone-300">
                      <span className="truncate pr-2">
                        <span className="font-mono-tabular text-stone-500 mr-1.5">0{idx + 1}.</span>
                        {z.shortName}
                      </span>
                      <span className="font-mono-tabular text-stone-500 shrink-0">
                        {z.startKm.toFixed(1)} km
                      </span>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </div>
        </main>

        {/* Quiet footer hint */}
        <footer className="flex items-center justify-between pt-2 text-xs text-stone-500">
          <span>Press Enter or Space to start immediately</span>
          <span>Dynamic weather · Monsoon downpours flood the road and slow traffic</span>
        </footer>
      </div>
    </div>
  );
}
