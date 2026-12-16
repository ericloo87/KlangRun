import {
  ACCEL_RATE,
  BEST_SCORE_STORAGE_KEY,
  BEST_TIME_STORAGE_KEY,
  BRAKE_RATE,
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  CAR_COLORS,
  COAST_DECEL_RATE,
  CONTAINER_COLORS,
  CRUISE_SPEED_KMH,
  KMH_TO_KM_PER_SEC,
  KMH_TO_PX_PER_SEC,
  LANE_COUNT,
  MAX_SPEED_KMH,
  MIN_SPEED_KMH,
  PEDESTRIAN_SHOUTS,
  PLAYER_Y,
  ROAD_LEFT,
  ROAD_RIGHT,
  ROUTE_ZONES,
  STEER_ACCEL,
  STEER_DRAG,
  STEER_MAX_VX,
  TOTAL_ROUTE_KM,
  getLaneCenterX,
  getZoneForDistance,
} from './constants';
import { renderGameCanvas } from './renderer';
import { SoundEngine } from './sound';
import {
  FallenTree,
  FloatingCallout,
  GameScreen,
  HudSnapshot,
  InputState,
  ObstacleKind,
  OverheadGantry,
  Particle,
  Pedestrian,
  PlayerState,
  RoadObstacle,
  RoadsideProp,
  TrafficVehicle,
  VehicleKind,
  WeatherKind,
} from './types';

interface WeatherMeta {
  label: string;
  targetRain: number;
  targetCloud: number;
  targetFlood: number;
  banner: string;
}

const WEATHER_CONFIG: Record<WeatherKind, WeatherMeta> = {
  sunny: {
    label: 'Sunny',
    targetRain: 0,
    targetCloud: 0,
    targetFlood: 0,
    banner: 'SUNNY SKIES · ROAD DRYING',
  },
  overcast: {
    label: 'Overcast',
    targetRain: 0,
    targetCloud: 0.6,
    targetFlood: 0,
    banner: 'STORM CLOUDS GATHERING',
  },
  rain: {
    label: 'Rainy',
    targetRain: 0.58,
    targetCloud: 0.85,
    targetFlood: 0.58,
    banner: 'RAIN STARTED · ROAD FLOODING',
  },
  monsoon_flood: {
    label: 'Monsoon Storm',
    targetRain: 1.0,
    targetCloud: 1.0,
    targetFlood: 1.0,
    banner: 'HEAVY MONSOON · DEEP FLASH FLOOD!',
  },
};

function getRoadConditionLabel(floodLevel: number, rainIntensity: number): string {
  if (floodLevel >= 0.72) return 'Deep Flash Flood';
  if (floodLevel >= 0.35) return 'Flooded Road';
  if (floodLevel >= 0.12 || rainIntensity > 0.25) return 'Wet & Pooling';
  return 'Dry Asphalt';
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export class KlangRunEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private sound: SoundEngine;
  private onHudUpdate: (snapshot: HudSnapshot) => void;

  private rafId: number | null = null;
  private lastFrameTs = 0;
  private hudEmitAccum = 0;
  private nextId = 1;

  private screen: GameScreen = 'TITLE_MENU';
  private input: InputState = { up: false, down: false, left: false, right: false };

  private roadOffset = 0;
  private distanceKm = 0;
  private elapsedSeconds = 0;
  private score = 0;
  private bestScore = 0;
  private topSpeedKmh = CRUISE_SPEED_KMH;
  private nearMisses = 0;
  private nearMissStreak = 0;
  private obstaclesHit = 0;
  private pedestriansLaunchedByTraffic = 0;
  private causeOfEnd = '';

  private currentZoneIndex = 0;
  private zoneBannerText: string | null = null;
  private zoneBannerTimer = 0;

  private shakeTimer = 0;
  private shakeIntensity = 0;
  private timeSec = 0;
  private finishLineY: number | null = null;
  private finishSpawned = false;

  // Dynamic weather & flood simulation
  private weather: WeatherKind = 'sunny';
  private weatherTimer = 18;
  private rainIntensity = 0;
  private cloudCover = 0;
  private floodLevel = 0;
  private lightningFlash = 0;
  private lightningTimer = 6;
  private splashTimer = 0;

  // Spawn timers
  private obstacleTimer = 1.1;
  private trafficTimer = 1.4;
  private deliveryTimer = 4.2;
  private pedestrianTimer = 6.2;
  private propTimer = 0;
  private treeFallCooldown = 4.5;
  private smokeTimer = 0;
  private skidTimer = 0;

  private player: PlayerState;
  private obstacles: RoadObstacle[] = [];
  private fallenTrees: FallenTree[] = [];
  private vehicles: TrafficVehicle[] = [];
  private pedestrians: Pedestrian[] = [];
  private gantries: OverheadGantry[] = [];
  private props: RoadsideProp[] = [];
  private particles: Particle[] = [];
  private callouts: FloatingCallout[] = [];
  private rearWarnings: { lane: number; kind: 'grab_bike' | 'foodpanda_bike'; urgency: number }[] = [];

  constructor(
    canvas: HTMLCanvasElement,
    sound: SoundEngine,
    onHudUpdate: (snapshot: HudSnapshot) => void
  ) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not initialize 2D canvas context');
    }
    this.ctx = context;
    this.sound = sound;
    this.onHudUpdate = onHudUpdate;

    this.bestScore = this.loadBestScore();
    this.player = this.createInitialPlayer();
    this.seedInitialRoadsideProps();
    this.resizeCanvas();
  }

  private loadBestScore(): number {
    try {
      const saved = localStorage.getItem(BEST_SCORE_STORAGE_KEY);
      return saved ? Math.max(0, parseInt(saved, 10) || 0) : 0;
    } catch {
      return 0;
    }
  }

  private saveRecords(victory: boolean): void {
    try {
      const roundedScore = Math.floor(this.score);
      if (roundedScore > this.bestScore) {
        this.bestScore = roundedScore;
        localStorage.setItem(BEST_SCORE_STORAGE_KEY, String(roundedScore));
      }
      if (victory) {
        const prevTimeRaw = localStorage.getItem(BEST_TIME_STORAGE_KEY);
        const prevTime = prevTimeRaw ? parseFloat(prevTimeRaw) : Infinity;
        if (this.elapsedSeconds < prevTime) {
          localStorage.setItem(BEST_TIME_STORAGE_KEY, this.elapsedSeconds.toFixed(1));
        }
      }
    } catch {
      // Ignore storage failures in restricted contexts
    }
  }

  private createInitialPlayer(): PlayerState {
    return {
      x: getLaneCenterX(1) + 20,
      y: PLAYER_Y,
      vx: 0,
      speedKmh: CRUISE_SPEED_KMH,
      width: 28,
      height: 58,
      leanAngle: 0,
      hp: 100,
      maxHp: 100,
      invulnTimer: 0,
      wobbleTimer: 0,
      wobblePhase: 0,
      braking: false,
      accelerating: false,
      hitFlash: 0,
    };
  }

  public resizeCanvas(): void {
    const dpr = Math.max(1.5, Math.min(window.devicePixelRatio || 1, 2));
    this.canvas.width = Math.round(CANVAS_WIDTH * dpr);
    this.canvas.height = Math.round(CANVAS_HEIGHT * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  public startLoop(): void {
    if (this.rafId !== null) return;
    this.lastFrameTs = performance.now();
    const tick = (now: number) => {
      const rawDt = (now - this.lastFrameTs) / 1000;
      this.lastFrameTs = now;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));

      this.update(dt);
      this.render();

      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
    this.emitHud(true);
  }

  public destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.sound.stopEngine();
  }

  public setInput(key: keyof InputState, pressed: boolean): void {
    this.input[key] = pressed;
  }

  public clearInputs(): void {
    this.input.up = false;
    this.input.down = false;
    this.input.left = false;
    this.input.right = false;
  }

  public getScreen(): GameScreen {
    return this.screen;
  }

  public startNewRide(): void {
    this.player = this.createInitialPlayer();
    this.roadOffset = 0;
    this.distanceKm = 0;
    this.elapsedSeconds = 0;
    this.score = 0;
    this.topSpeedKmh = CRUISE_SPEED_KMH;
    this.nearMisses = 0;
    this.nearMissStreak = 0;
    this.obstaclesHit = 0;
    this.pedestriansLaunchedByTraffic = 0;
    this.causeOfEnd = '';

    this.currentZoneIndex = 0;
    this.zoneBannerText = 'DEPARTING BANDAR BUKIT RAJA';
    this.zoneBannerTimer = 2.8;

    this.obstacles = [];
    this.fallenTrees = [];
    this.vehicles = [];
    this.pedestrians = [];
    this.gantries = [];
    this.particles = [];
    this.callouts = [];
    this.rearWarnings = [];
    this.finishLineY = null;
    this.finishSpawned = false;

    // Start Sunny in Bukit Raja, with first weather shift arriving naturally ~16-22s into the ride
    this.weather = 'sunny';
    this.weatherTimer = randRange(15, 21);
    this.rainIntensity = 0;
    this.cloudCover = 0;
    this.floodLevel = 0;
    this.lightningFlash = 0;
    this.lightningTimer = randRange(4, 8);
    this.splashTimer = 0;
    this.treeFallCooldown = 4.0;

    this.obstacleTimer = 1.2;
    this.trafficTimer = 1.5;
    this.deliveryTimer = 4.0;
    this.pedestrianTimer = 5.5;

    this.seedInitialRoadsideProps();

    // Starting overhead Bukit Raja highway gantry
    this.gantries.push({
      id: this.nextId++,
      y: 120,
      title: 'BANDAR BUKIT RAJA',
      subtitle: 'HEADING TO PORT KLANG',
      kmMark: '0.0 KM',
    });

    this.clearInputs();
    this.screen = 'PLAYING';
    this.sound.startEngine();
    this.sound.playZoneChime();
    this.emitHud(true);
  }

  public togglePause(): void {
    if (this.screen === 'PLAYING') {
      this.screen = 'PAUSED';
      this.clearInputs();
      this.sound.stopEngine();
      this.emitHud(true);
    } else if (this.screen === 'PAUSED') {
      this.screen = 'PLAYING';
      this.sound.startEngine();
      this.emitHud(true);
    }
  }

  public returnToMenu(): void {
    this.screen = 'TITLE_MENU';
    this.clearInputs();
    this.sound.stopEngine();
    this.emitHud(true);
  }

  private seedInitialRoadsideProps(): void {
    this.props = [];
    for (let y = -80; y <= CANVAS_HEIGHT + 80; y += 110) {
      this.spawnRoadsideProp('left', y);
      this.spawnRoadsideProp('right', y + 40);
    }
  }

  private getDifficulty(): number {
    // Smoothly scales from 0.0 at Bukit Raja to 1.0 approaching Port Klang
    return clamp(this.distanceKm / TOTAL_ROUTE_KM, 0, 1);
  }

  private update(dt: number): void {
    this.timeSec += dt;

    if (this.screen === 'TITLE_MENU') {
      // Gentle scenic cruise in the background
      this.roadOffset += 160 * dt;
      this.updateProps(dt, 160);
      return;
    }

    if (this.screen !== 'PLAYING') {
      return;
    }

    const difficulty = this.getDifficulty();
    this.elapsedSeconds += dt;

    // 0. Update dynamic tropical weather & flash-flood accumulation
    this.updateWeather(dt, difficulty);

    // 1. Update player speed (Up = accelerate, Down = brake)
    // When the road floods, water drag slows the bike down and makes it struggle to accelerate!
    this.player.accelerating = this.input.up && !this.input.down;
    this.player.braking = this.input.down;

    const effectiveMaxSpeed = MAX_SPEED_KMH - this.floodLevel * 48; // 132 km/h dry -> 84 km/h deep flood
    const effectiveCruise = CRUISE_SPEED_KMH - this.floodLevel * 20; // 56 km/h dry -> 36 km/h deep flood
    const effectiveMinSpeed = MIN_SPEED_KMH - this.floodLevel * 4;
    // Struggling acceleration in floodwater (up to 62% weaker acceleration + subtle engine bog stutter)
    const bogPulse =
      this.floodLevel > 0.35
        ? 0.88 + Math.sin(this.timeSec * 14) * 0.12 * this.floodLevel
        : 1;
    const effectiveAccel = ACCEL_RATE * (1 - this.floodLevel * 0.62) * bogPulse;
    const floodWaterDrag = this.floodLevel * 22; // Continuous standing water resistance

    if (this.input.up) {
      // Bike struggles harder to push past water drag as speed increases in flood
      const speedRatioInFlood = clamp((this.player.speedKmh - 30) / 70, 0, 1);
      const netAccel = effectiveAccel - floodWaterDrag * 0.42 * speedRatioInFlood;
      this.player.speedKmh += Math.max(4.5, netAccel) * dt;
    } else if (this.input.down) {
      this.player.speedKmh -= (BRAKE_RATE + floodWaterDrag * 0.5) * dt;
    } else {
      // Standing water slows coasting vehicles down much faster
      if (this.player.speedKmh > effectiveCruise + 1) {
        this.player.speedKmh -= (COAST_DECEL_RATE + floodWaterDrag) * dt;
      } else if (this.player.speedKmh < effectiveCruise - 1) {
        this.player.speedKmh += COAST_DECEL_RATE * 0.65 * (1 - this.floodLevel * 0.45) * dt;
      }
    }

    // If flood rises while player is already going faster than the flood cap, water smoothly drags them down
    if (this.player.speedKmh > effectiveMaxSpeed) {
      this.player.speedKmh = Math.max(
        effectiveMaxSpeed,
        this.player.speedKmh - (28 + this.floodLevel * 26) * dt
      );
    }
    this.player.speedKmh = clamp(this.player.speedKmh, effectiveMinSpeed, MAX_SPEED_KMH);
    if (this.player.speedKmh > this.topSpeedKmh) {
      this.topSpeedKmh = this.player.speedKmh;
    }

    // 2. Update horizontal bike movement (Left / Right arrows — slightly heavier drag in floodwater)
    let steerDir = 0;
    if (this.input.left) steerDir -= 1;
    if (this.input.right) steerDir += 1;

    if (this.player.wobbleTimer > 0) {
      this.player.wobbleTimer = Math.max(0, this.player.wobbleTimer - dt);
      this.player.wobblePhase += dt;
      // Oil slick causes slight sideways drift
      this.player.vx += Math.sin(this.player.wobblePhase * 18) * 320 * dt;
    }

    const steerFactor = 1 - this.floodLevel * 0.24;
    if (steerDir !== 0) {
      this.player.vx += steerDir * STEER_ACCEL * steerFactor * dt;
    } else {
      const drag = STEER_DRAG * (1 - this.floodLevel * 0.22);
      this.player.vx -= this.player.vx * Math.min(1, drag * dt);
      if (Math.abs(this.player.vx) < 4) this.player.vx = 0;
    }
    const maxSteerVx = STEER_MAX_VX * steerFactor;
    this.player.vx = clamp(this.player.vx, -maxSteerVx, maxSteerVx);

    this.player.x += this.player.vx * dt;
    const minX = ROAD_LEFT + 22;
    const maxX = ROAD_RIGHT - 22;
    if (this.player.x < minX) {
      this.player.x = minX;
      this.player.vx = Math.max(0, this.player.vx);
    } else if (this.player.x > maxX) {
      this.player.x = maxX;
      this.player.vx = Math.min(0, this.player.vx);
    }

    const targetLean = clamp((this.player.vx / STEER_MAX_VX) * 0.24, -0.24, 0.24);
    this.player.leanAngle += (targetLean - this.player.leanAngle) * Math.min(1, dt * 14);

    if (this.player.invulnTimer > 0) {
      this.player.invulnTimer = Math.max(0, this.player.invulnTimer - dt);
    }
    if (this.player.hitFlash > 0) {
      this.player.hitFlash = Math.max(0, this.player.hitFlash - dt * 2.2);
    }

    // 3. Advance world scrolling & distance
    const worldSpeedPx = this.player.speedKmh * KMH_TO_PX_PER_SEC;
    this.roadOffset += worldSpeedPx * dt;
    const deltaKm = this.player.speedKmh * KMH_TO_KM_PER_SEC * dt;
    this.distanceKm = Math.min(TOTAL_ROUTE_KM, this.distanceKm + deltaKm);

    // Distance & speed score drip (riding faster rewards more points!)
    const speedMultiplier = 0.75 + (this.player.speedKmh / MAX_SPEED_KMH) * 1.1;
    this.score += deltaKm * 950 * speedMultiplier;

    // Engine sound pitch follows km/h + rain ambience & flood bogging
    this.sound.updateEngine(
      this.player.speedKmh,
      this.player.accelerating,
      this.player.braking,
      this.rainIntensity,
      this.floodLevel
    );

    // Water spray splashes kicked up by player bike when road is flooded
    if (this.floodLevel > 0.14 && this.player.speedKmh > 20) {
      this.splashTimer -= dt;
      if (this.splashTimer <= 0) {
        this.splashTimer = Math.max(0.025, 0.08 - this.floodLevel * 0.045);
        const side = Math.random() < 0.5 ? -1 : 1;
        this.particles.push({
          x: this.player.x + side * randRange(6, 11),
          y: this.player.y + randRange(6, 22),
          vx: side * randRange(36, 95) * (0.6 + this.floodLevel * 0.7),
          vy: worldSpeedPx * 0.35 + randRange(25, 80),
          size: randRange(2.5, 5.5) * (0.7 + this.floodLevel * 0.5),
          color: this.floodLevel > 0.45 ? '#c7bfb0' : '#d6d3d1',
          alpha: 0.68,
          life: randRange(0.22, 0.42),
          maxLife: 0.42,
          shape: 'splash',
          rotation: 0,
          vRot: 0,
        });
      }
    }

    // Brake skid marks & low-HP engine smoke
    if (this.player.braking && this.player.speedKmh > 65) {
      this.skidTimer -= dt;
      if (this.skidTimer <= 0) {
        this.skidTimer = 0.03;
        this.particles.push({
          x: this.player.x,
          y: this.player.y + 24,
          vx: 0,
          vy: worldSpeedPx,
          size: 5,
          color: 'rgba(15, 15, 15, 0.48)',
          alpha: 0.7,
          life: 0.55,
          maxLife: 0.55,
          shape: 'skid',
          rotation: 0,
          vRot: 0,
        });
      }
    }
    if (this.player.hp <= 35) {
      this.smokeTimer -= dt;
      if (this.smokeTimer <= 0) {
        this.smokeTimer = 0.09;
        this.particles.push({
          x: this.player.x + randRange(-5, 5),
          y: this.player.y + 22,
          vx: randRange(-18, 18),
          vy: randRange(40, 90),
          size: randRange(4, 8),
          color: '#a1a1aa',
          alpha: 0.5,
          life: 0.5,
          maxLife: 0.5,
          shape: 'smoke',
          rotation: 0,
          vRot: 0,
        });
      }
    }

    // 4. Zone progression & overhead highway gantries
    const { zone, index } = getZoneForDistance(this.distanceKm);
    if (index > this.currentZoneIndex) {
      this.currentZoneIndex = index;
      this.zoneBannerText = `ENTERING ${zone.name.toUpperCase()}`;
      this.zoneBannerTimer = 3.1;
      this.sound.playZoneChime();
      this.gantries.push({
        id: this.nextId++,
        y: -70,
        title: zone.gantryText,
        subtitle: zone.subtitle.toUpperCase(),
        kmMark: `${this.distanceKm.toFixed(1)} KM`,
      });
    }
    if (this.zoneBannerTimer > 0) {
      this.zoneBannerTimer -= dt;
      if (this.zoneBannerTimer <= 0) {
        this.zoneBannerText = null;
      }
    }

    // Spawn Port Klang Finish Arch & Checkered Line right near 11.78 km
    if (!this.finishSpawned && this.distanceKm >= TOTAL_ROUTE_KM - 0.22) {
      this.finishSpawned = true;
      this.finishLineY = -120;
      this.gantries.push({
        id: this.nextId++,
        y: -145,
        title: 'WELCOME TO PORT KLANG',
        subtitle: 'PELABUHAN KLANG TERMINAL',
        kmMark: '12.0 KM',
        isFinish: true,
      });
    }
    if (this.finishLineY !== null) {
      this.finishLineY += worldSpeedPx * dt;
      if (this.finishLineY >= this.player.y - 10 || this.distanceKm >= TOTAL_ROUTE_KM) {
        this.triggerVictory();
        return;
      }
    }

    // 5. Spawning systems (gradually increasing difficulty until end of game)
    const stopSpawningAhead = this.distanceKm >= TOTAL_ROUTE_KM - 0.35;
    if (!stopSpawningAhead) {
      this.updateSpawners(dt, difficulty);
    }

    // 6. Update entities
    this.updateProps(dt, worldSpeedPx);
    this.updateFallenTrees(dt, worldSpeedPx);
    this.updateGantries(dt, worldSpeedPx);
    this.updateObstacles(dt, worldSpeedPx);
    this.updateVehicles(dt, worldSpeedPx, difficulty);
    this.updatePedestrians(dt, worldSpeedPx);
    this.updateParticles(dt);
    this.updateCallouts(dt);

    // 7. Camera shake decay
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    }

    // 8. Emit HUD updates at ~20Hz
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.05) {
      this.hudEmitAccum = 0;
      this.emitHud(false);
    }
  }

  private updateSpawners(dt: number, difficulty: number): void {
    // Road obstacles: potholes, nails, broken liquor bottles, punctured tyres, oil slicks
    this.obstacleTimer -= dt;
    if (this.obstacleTimer <= 0) {
      this.spawnObstacle(difficulty);
      const minGap = 1.45 - difficulty * 0.92; // 1.45s early -> 0.53s late
      const maxGap = 2.4 - difficulty * 1.35; // 2.4s early -> 1.05s late
      this.obstacleTimer = randRange(Math.max(0.42, minGap), Math.max(0.85, maxGap));
    }

    // Regular & reckless cars / vans / Port Klang container lorries
    this.trafficTimer -= dt;
    if (this.trafficTimer <= 0) {
      this.spawnTrafficVehicle(difficulty);
      const minGap = 1.75 - difficulty * 1.05; // 1.75s -> 0.70s
      const maxGap = 2.8 - difficulty * 1.5; // 2.8s -> 1.3s
      this.trafficTimer = randRange(Math.max(0.58, minGap), Math.max(1.05, maxGap));
    }

    // Fast Grab & Foodpanda delivery motorcycles cutting lane-to-lane!
    this.deliveryTimer -= dt;
    if (this.deliveryTimer <= 0) {
      this.spawnDeliveryRider(difficulty);
      const minGap = 5.4 - difficulty * 3.1; // 5.4s early -> 2.3s late
      const maxGap = 8.4 - difficulty * 4.4; // 8.4s early -> 4.0s late
      this.deliveryTimer = randRange(Math.max(1.9, minGap), Math.max(3.4, maxGap));
    }

    // Hand-raising jaywalking pedestrians
    this.pedestrianTimer -= dt;
    if (this.pedestrianTimer <= 0) {
      this.spawnPedestrian(difficulty);
      const minGap = 6.0 - difficulty * 3.2; // 6.0s -> 2.8s
      const maxGap = 9.5 - difficulty * 4.7; // 9.5s -> 4.8s
      this.pedestrianTimer = randRange(Math.max(2.3, minGap), Math.max(4.0, maxGap));
    }
  }

  private spawnObstacle(difficulty: number): void {
    const lane = Math.floor(Math.random() * LANE_COUNT);
    const x = getLaneCenterX(lane) + randRange(-26, 26);
    const y = -70;

    // Avoid stacking right on top of another obstacle
    if (this.obstacles.some((o) => Math.abs(o.x - x) < 56 && Math.abs(o.y - y) < 110)) {
      return;
    }

    // Weighted obstacle pool that evolves along the route from Bukit Raja -> Port Klang
    const roll = Math.random();
    let kind: ObstacleKind = 'pothole';
    if (difficulty < 0.25) {
      // Early Bukit Raja: mostly potholes & occasional nails/bottles
      if (roll < 0.5) kind = 'pothole';
      else if (roll < 0.74) kind = 'nails';
      else if (roll < 0.9) kind = 'broken_bottle';
      else kind = 'punctured_tyre';
    } else if (difficulty < 0.65) {
      // Mid Klang: full mix of potholes, nails, broken bottles, tyres, oil slicks
      if (roll < 0.28) kind = 'pothole';
      else if (roll < 0.5) kind = 'nails';
      else if (roll < 0.72) kind = 'broken_bottle';
      else if (roll < 0.88) kind = 'punctured_tyre';
      else kind = 'oil_slick';
    } else {
      // Industrial & Port Klang: lots of blown truck tyres, broken bottles, nails & potholes
      if (roll < 0.24) kind = 'pothole';
      else if (roll < 0.45) kind = 'nails';
      else if (roll < 0.67) kind = 'broken_bottle';
      else if (roll < 0.9) kind = 'punctured_tyre';
      else kind = 'oil_slick';
    }

    const sizeMap: Record<ObstacleKind, { w: number; h: number }> = {
      pothole: { w: 58, h: 42 },
      nails: { w: 46, h: 36 },
      broken_bottle: { w: 46, h: 36 },
      punctured_tyre: { w: 54, h: 48 },
      oil_slick: { w: 66, h: 46 },
    };
    const dims = sizeMap[kind];

    this.obstacles.push({
      id: this.nextId++,
      kind,
      x,
      y,
      width: dims.w,
      height: dims.h,
      rotation: randRange(-0.4, 0.4),
      hit: false,
      nearMissed: false,
      seed: Math.floor(Math.random() * 100),
    });
  }

  private spawnTrafficVehicle(difficulty: number): void {
    // Pick a lane that isn't immediately blocked at the spawn edge
    const candidateLanes = [0, 1, 2, 3].sort(() => Math.random() - 0.5);
    let chosenLane = -1;
    for (const lane of candidateLanes) {
      const lx = getLaneCenterX(lane);
      const blocked = this.vehicles.some((v) => Math.abs(v.x - lx) < 62 && v.y < 140);
      if (!blocked) {
        chosenLane = lane;
        break;
      }
    }
    if (chosenLane === -1) return;

    // Ensure we never form an impossible 4-lane solid wall across the road
    const carsNearTop = this.vehicles.filter((v) => v.y < 230 && v.y > -200);
    if (carsNearTop.length >= 3) return;

    const roll = Math.random();
    let kind: VehicleKind = 'myvi';
    if (difficulty > 0.45 && roll < 0.22 + difficulty * 0.16) {
      kind = 'lorry';
    } else if (roll < 0.46) {
      kind = 'myvi';
    } else if (roll < 0.78) {
      kind = 'sedan';
    } else {
      kind = 'van';
    }

    let width = 56;
    let height = 98;
    let speedKmh = randRange(36, 54);
    let color = pick(CAR_COLORS);
    let secondaryColor = 'rgba(255,255,255,0.18)';

    if (kind === 'myvi') {
      width = 54;
      height = 88;
      speedKmh = randRange(42, 62 + difficulty * 14);
    } else if (kind === 'sedan') {
      width = 56;
      height = 104;
      speedKmh = randRange(40, 58 + difficulty * 12);
    } else if (kind === 'van') {
      width = 60;
      height = 114;
      color = Math.random() < 0.7 ? '#f4f4f5' : '#cbd5e1';
      secondaryColor = '#e4e4e7';
      speedKmh = randRange(38, 52);
    } else if (kind === 'lorry') {
      width = 68;
      height = 192;
      const cargo = pick(CONTAINER_COLORS);
      color = cargo.body;
      secondaryColor = cargo.stripe;
      speedKmh = randRange(32, 46);
    }

    // Reckless lane-cutting probability rises from 20% in Bukit Raja to 68% near Port Klang
    const recklessChance = kind === 'lorry' ? 0.12 + difficulty * 0.18 : 0.22 + difficulty * 0.46;
    const reckless = Math.random() < recklessChance;

    const x = getLaneCenterX(chosenLane);
    this.vehicles.push({
      id: this.nextId++,
      kind,
      x,
      y: -height * 0.8 - 40,
      width,
      height,
      lane: chosenLane,
      targetLane: chosenLane,
      targetX: x,
      speedKmh,
      baseSpeedKmh: speedKmh,
      color,
      secondaryColor,
      reckless,
      hasSwitched: false,
      switchCooldown: randRange(0.5, 1.4),
      laneSwitchDir: 0,
      alertTimer: 0,
      leanAngle: 0,
      fromBehind: false,
      honked: false,
      nearMissed: false,
      hitPlayer: false,
      brakingTimer: 0,
    });
  }

  private spawnDeliveryRider(difficulty: number): void {
    const kind: 'grab_bike' | 'foodpanda_bike' =
      Math.random() < 0.52 ? 'grab_bike' : 'foodpanda_bike';

    // Majority rocket up VERY fast from behind; others weave aggressively ahead at high speed
    const fromBehind = Math.random() < 0.64 + difficulty * 0.14;
    const lane = Math.floor(Math.random() * LANE_COUNT);

    // Avoid spawning immediately on top of the player's exact lane if coming from behind
    const playerLane = clamp(
      Math.floor((this.player.x - ROAD_LEFT) / ((ROAD_RIGHT - ROAD_LEFT) / LANE_COUNT)),
      0,
      LANE_COUNT - 1
    );
    const spawnLane =
      fromBehind && lane === playerLane && Math.random() < 0.6
        ? (lane + (Math.random() < 0.5 ? 1 : 3)) % LANE_COUNT
        : lane;
    const spawnX = getLaneCenterX(spawnLane);

    // Overtakers blast past faster than the player; forward weavers cruise fast & slice lane-to-lane
    const speedKmh = fromBehind
      ? Math.max(this.player.speedKmh + randRange(36, 58 + difficulty * 22), 108)
      : Math.min(this.player.speedKmh - randRange(12, 24), randRange(68, 94));

    this.vehicles.push({
      id: this.nextId++,
      kind,
      x: spawnX,
      y: fromBehind ? CANVAS_HEIGHT + 135 : -90,
      width: 30,
      height: 58,
      lane: spawnLane,
      targetLane: spawnLane,
      targetX: spawnX,
      speedKmh: Math.max(38, speedKmh),
      baseSpeedKmh: Math.max(38, speedKmh),
      color: kind === 'grab_bike' ? '#00b14f' : '#e11d74',
      secondaryColor: '#ffffff',
      reckless: true,
      hasSwitched: false,
      switchCooldown: randRange(0.28, 0.72),
      laneSwitchDir: 0,
      alertTimer: 0,
      leanAngle: 0,
      fromBehind,
      honked: false,
      nearMissed: false,
      hitPlayer: false,
      brakingTimer: 0,
    });
  }

  private spawnPedestrian(difficulty: number): void {
    const fromLeft = Math.random() < 0.5;
    const facingDir: 1 | -1 = fromLeft ? 1 : -1;
    // When walking from left->right, raising their RIGHT hand faces oncoming traffic (downward/southbound relative to player).
    // Let's explicitly support both left and right raised hands as described in the prompt!
    const raisedHand: 'left' | 'right' = fromLeft
      ? Math.random() < 0.72
        ? 'right'
        : 'left'
      : Math.random() < 0.72
      ? 'left'
      : 'right';

    const shirts = ['#f97316', '#38bdf8', '#facc15', '#a855f7', '#fb7185', '#4ade80', '#f5f5f4'];
    const pants = ['#1e293b', '#334155', '#44403c', '#1e3a8a'];
    const skins = ['#d6a37a', '#b57b52', '#e8be9e', '#8d5b3c'];
    const bags = ['#ef4444', '#facc15', '#3b82f6', '#22c55e'];

    const walkSpeed = randRange(72, 108 + difficulty * 32);

    this.pedestrians.push({
      id: this.nextId++,
      x: fromLeft ? ROAD_LEFT - 14 : ROAD_RIGHT + 14,
      y: randRange(-60, 140),
      vx: facingDir * walkSpeed,
      vy: 0,
      width: 24,
      height: 24,
      facingDir,
      raisedHand,
      shirtColor: pick(shirts),
      pantsColor: pick(pants),
      skinTone: pick(skins),
      walkPhase: Math.random() * Math.PI * 2,
      state: 'walking',
      z: 0,
      vz: 0,
      spinAngle: 0,
      spinSpeed: 0,
      hitBy: null,
      nearMissed: false,
      shoutText: pick(PEDESTRIAN_SHOUTS),
      hasBag: Math.random() < 0.65,
      bagColor: pick(bags),
      hasUmbrella: this.rainIntensity > 0.25 && Math.random() < 0.72,
      umbrellaColor: pick(['#ef4444', '#3b82f6', '#facc15', '#a855f7', '#10b981', '#ec4899']),
    });
  }

  private spawnRoadsideProp(side: 'left' | 'right', y: number): void {
    const { zone } = getZoneForDistance(this.distanceKm);
    const x = side === 'left' ? randRange(24, ROAD_LEFT - 42) : randRange(ROAD_RIGHT + 42, CANVAS_WIDTH - 24);

    let kind: RoadsideProp['kind'] = 'palm';
    let color = '#166534';
    let accentColor = '#f59e0b';
    let scale = randRange(0.88, 1.12);

    if (zone.sceneryStyle === 'suburb') {
      const r = Math.random();
      if (r < 0.62) {
        kind = 'palm';
      } else if (r < 0.85) {
        kind = 'lamp';
        scale = 1;
      } else {
        kind = 'stall';
        color = pick(['#dc2626', '#2563eb', '#16a34a']);
        accentColor = '#fef08a';
      }
    } else if (zone.sceneryStyle === 'commercial') {
      const r = Math.random();
      if (r < 0.45) {
        kind = 'shophouse';
        color = pick(['#9a3412', '#b45309', '#7f1d1d', '#3f6212']);
        accentColor = pick(['#ef4444', '#0284c7', '#eab308', '#16a34a']);
      } else if (r < 0.72) {
        kind = 'stall';
        color = pick(['#e11d48', '#0284c7', '#ea580c']);
        accentColor = '#fafaf9';
      } else {
        kind = 'palm';
      }
    } else if (zone.sceneryStyle === 'bridge') {
      kind = Math.random() < 0.55 ? 'lamp' : 'river_pillar';
      scale = 1;
    } else if (zone.sceneryStyle === 'industrial') {
      const r = Math.random();
      if (r < 0.42) {
        kind = 'warehouse';
        accentColor = pick(['#f59e0b', '#0284c7', '#dc2626']);
      } else if (r < 0.72) {
        kind = 'container_stack';
        const c = pick(CONTAINER_COLORS);
        color = c.body;
        accentColor = c.stripe;
      } else if (r < 0.9) {
        kind = 'palm';
      } else {
        kind = 'lamp';
        scale = 1;
      }
    } else {
      // Port Klang Terminal!
      const r = Math.random();
      if (r < 0.44) {
        kind = 'port_crane';
        scale = 1.05;
      } else if (r < 0.84) {
        kind = 'container_stack';
        const c = pick(CONTAINER_COLORS);
        color = c.body;
        accentColor = c.stripe;
      } else {
        kind = 'lamp';
        scale = 1;
      }
    }

    const clampedX =
      kind === 'lamp' || kind === 'river_pillar'
        ? side === 'left'
          ? ROAD_LEFT - 18
          : ROAD_RIGHT + 18
        : kind === 'shophouse' || kind === 'warehouse'
        ? side === 'left'
          ? 44
          : CANVAS_WIDTH - 44
        : kind === 'port_crane'
        ? side === 'left'
          ? 28
          : CANVAS_WIDTH - 28
        : x;

    this.props.push({
      id: this.nextId++,
      side,
      x: clampedX,
      y,
      kind,
      color,
      accentColor,
      scale,
    });
  }

  private updateProps(dt: number, worldSpeedPx: number): void {
    this.propTimer -= dt * (worldSpeedPx / 320);
    if (this.propTimer <= 0) {
      this.propTimer = randRange(0.28, 0.48);
      this.spawnRoadsideProp('left', -90);
      this.spawnRoadsideProp('right', -120);
    }

    if (this.treeFallCooldown > 0) {
      this.treeFallCooldown = Math.max(0, this.treeFallCooldown - dt);
    }

    const isRaining = this.rainIntensity > 0.24 && this.screen === 'PLAYING';
    const nearFinish = this.distanceKm >= TOTAL_ROUTE_KM - 0.5;

    for (let i = this.props.length - 1; i >= 0; i--) {
      const prop = this.props[i];
      prop.y += worldSpeedPx * dt;

      // During rain/monsoon, roadside trees have a random chance to crack and fall across the road!
      if (
        isRaining &&
        !nearFinish &&
        prop.kind === 'palm' &&
        this.treeFallCooldown <= 0 &&
        prop.y >= -10 &&
        prop.y <= 155
      ) {
        const hasNearbyFallen = this.fallenTrees.some((t) => Math.abs(t.y - prop.y) < 340);
        const fallChancePerSec = 0.42 + this.rainIntensity * 0.78;
        if (!hasNearbyFallen && Math.random() < fallChancePerSec * dt) {
          this.triggerRoadsideTreeFall(prop);
          this.props.splice(i, 1);
          this.treeFallCooldown = randRange(5.8, 9.8) - this.rainIntensity * 1.4;
          continue;
        }
      }

      if (prop.y > CANVAS_HEIGHT + 140) {
        this.props.splice(i, 1);
      }
    }
  }

  private triggerRoadsideTreeFall(prop: RoadsideProp): void {
    // Anchor stump cleanly on the grassy verge just outside the curb
    const baseX = prop.side === 'left' ? ROAD_LEFT - 26 : ROAD_RIGHT + 26;
    // Trunk length reaches across ~1.6 to 2.1 lanes, always leaving ~2 lanes open to dodge!
    const length = randRange(205, 265);

    this.fallenTrees.push({
      id: this.nextId++,
      side: prop.side,
      baseX,
      y: prop.y,
      length,
      state: 'cracking',
      timer: 0.42,
      fallProgress: 0,
      tiltY: randRange(-0.14, 0.2),
      scale: prop.scale,
      hitPlayer: false,
      nearMissed: false,
    });

    this.sound.playTreeCrack();
    this.spawnBurst(baseX, prop.y, '#166534', 10, 'shard');
    this.addCallout(
      prop.side === 'left' ? ROAD_LEFT + 95 : ROAD_RIGHT - 95,
      Math.max(46, prop.y + 16),
      'TREE FALLING!',
      '#fbbf24',
      1.1
    );
  }

  private updateFallenTrees(dt: number, worldSpeedPx: number): void {
    const p = this.player;

    for (let i = this.fallenTrees.length - 1; i >= 0; i--) {
      const tree = this.fallenTrees[i];
      tree.y += worldSpeedPx * dt;

      if (tree.state === 'cracking') {
        tree.timer -= dt;
        if (tree.timer <= 0) {
          tree.state = 'falling';
          tree.timer = 0.52;
        }
      } else if (tree.state === 'falling') {
        tree.timer -= dt;
        const rawT = clamp(1 - tree.timer / 0.52, 0, 1);
        // Accelerating gravitational topple
        tree.fallProgress = rawT * rawT;
        if (tree.timer <= 0) {
          tree.fallProgress = 1;
          tree.state = 'fallen';
          this.sound.playTreeCrash(this.floodLevel > 0.2);
          this.triggerShake(0.24, 6);

          // Dramatic impact burst of leaves & murky flood splash along the fallen crown!
          const dir = tree.side === 'left' ? 1 : -1;
          const midX = tree.baseX + dir * tree.length * 0.6;
          const crownX = tree.baseX + dir * tree.length;
          const crownY = tree.y + tree.tiltY * tree.length;
          this.spawnBurst(crownX, crownY, '#15803d', 14, 'shard');
          if (this.floodLevel > 0.15) {
            this.spawnBurst(midX, tree.y + tree.tiltY * tree.length * 0.6, '#c7bfb0', 14, 'splash');
            this.spawnBurst(crownX, crownY, '#c7bfb0', 12, 'splash');
          }
        }
      }

      // Compute active road collision span once the tree is almost down or fallen
      if (tree.fallProgress > 0.68) {
        const dir = tree.side === 'left' ? 1 : -1;
        const reach = tree.length * tree.fallProgress;
        const x1 = tree.baseX;
        const x2 = tree.baseX + dir * reach;
        const minTreeX = Math.min(x1, x2);
        const maxTreeX = Math.max(x1, x2);

        // Interpolate trunk center Y at the player's horizontal position
        const frac = clamp(Math.abs(p.x - tree.baseX) / Math.max(1, reach), 0, 1);
        const trunkYAtPlayer = tree.y + tree.tiltY * reach * frac;
        const trunkThickness = 22 + frac * 18; // Wider at leafy crown

        // Player collision & near-miss check
        if (!tree.hitPlayer) {
          const inXSpan = p.x + p.width * 0.38 > minTreeX && p.x - p.width * 0.38 < maxTreeX;
          const inYSpan = Math.abs(p.y - trunkYAtPlayer) < trunkThickness * 0.5 + p.height * 0.35;

          if (inXSpan && inYSpan) {
            tree.hitPlayer = true;
            this.obstaclesHit += 1;
            this.nearMissStreak = 0;
            this.damagePlayer(28, 'Crashed into a storm-fallen tree', 0.95);
            p.speedKmh = Math.max(MIN_SPEED_KMH, p.speedKmh * 0.48);
            p.vx += dir * 240; // Knocked toward open side of road
            p.wobbleTimer = 0.85;
            this.sound.playCrash();
            this.spawnBurst(p.x, p.y - 10, '#166534', 18, 'shard');
            this.addCallout(p.x, p.y - 52, 'FALLEN TREE! -28', '#ef4444', 1.18);
          } else if (
            !tree.nearMissed &&
            tree.y > p.y + 18 &&
            Math.abs(p.y - trunkYAtPlayer) < 75 &&
            (p.x > maxTreeX && p.x - maxTreeX < 56 || p.x < minTreeX && minTreeX - p.x < 56)
          ) {
            tree.nearMissed = true;
            this.awardNearMiss(p.x, p.y - 38, 190);
          }
        }

        // NPC vehicles brake or swerve away from the fallen tree blocking their lane!
        for (const v of this.vehicles) {
          const distAhead = v.y - trunkYAtPlayer;
          if (distAhead > 15 && distAhead < 230) {
            const vBlocked = v.x + v.width * 0.45 > minTreeX && v.x - v.width * 0.45 < maxTreeX;
            if (vBlocked) {
              v.brakingTimer = 0.45;
              v.speedKmh = Math.max(16, v.speedKmh - 55 * dt);
              // Try dodging toward the open side of the road
              const safeLane = tree.side === 'left' ? Math.min(LANE_COUNT - 1, v.lane + 1) : Math.max(0, v.lane - 1);
              if (safeLane !== v.lane) {
                v.lane = safeLane;
                v.targetLane = safeLane;
                v.targetX = getLaneCenterX(safeLane);
              }
            }
          }
        }
      }

      if (tree.y > CANVAS_HEIGHT + 180) {
        this.fallenTrees.splice(i, 1);
      }
    }
  }

  private updateGantries(dt: number, worldSpeedPx: number): void {
    for (let i = this.gantries.length - 1; i >= 0; i--) {
      this.gantries[i].y += worldSpeedPx * dt;
      if (this.gantries[i].y > CANVAS_HEIGHT + 120) {
        this.gantries.splice(i, 1);
      }
    }
  }

  private updateObstacles(dt: number, worldSpeedPx: number): void {
    const p = this.player;

    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const obs = this.obstacles[i];
      obs.y += worldSpeedPx * dt;

      if (!obs.hit) {
        const dx = Math.abs(obs.x - p.x);
        const dy = Math.abs(obs.y - p.y);
        const hitW = (obs.width + p.width) * 0.38;
        const hitH = (obs.height + p.height) * 0.36;

        if (dx < hitW && dy < hitH) {
          obs.hit = true;
          this.handleObstacleImpact(obs);
        } else if (!obs.nearMissed && obs.y > p.y + 18 && dx < hitW + 26 && dy < 72 && p.speedKmh > 68) {
          obs.nearMissed = true;
          this.awardNearMiss(obs.x, obs.y - 24, 60);
        }
      }

      if (obs.y > CANVAS_HEIGHT + 90) {
        this.obstacles.splice(i, 1);
      }
    }
  }

  private handleObstacleImpact(obs: RoadObstacle): void {
    const p = this.player;
    if (p.invulnTimer > 0 && obs.kind !== 'oil_slick') return;

    this.obstaclesHit += 1;
    this.nearMissStreak = 0;

    switch (obs.kind) {
      case 'pothole':
        this.damagePlayer(14, 'Hit a deep Klang pothole', 0.45);
        p.speedKmh = Math.max(MIN_SPEED_KMH, p.speedKmh * 0.72);
        p.wobbleTimer = 0.55;
        this.sound.playPotholeHit();
        this.spawnBurst(obs.x, obs.y, '#78716c', 12, 'circle');
        this.addCallout(p.x, p.y - 44, 'POTHOLE! -14', '#fbbf24', 1.05);
        break;

      case 'nails':
        this.damagePlayer(16, 'Punctured tyres on scattered nails', 0.55);
        p.speedKmh = Math.max(MIN_SPEED_KMH, p.speedKmh * 0.78);
        this.sound.playNailPuncture();
        this.spawnBurst(obs.x, obs.y, '#e4e4e7', 14, 'shard');
        this.addCallout(p.x, p.y - 44, 'NAILS! -16', '#f87171', 1.05);
        break;

      case 'broken_bottle':
        this.damagePlayer(15, 'Sliced tyres on broken liquor bottles', 0.55);
        p.speedKmh = Math.max(MIN_SPEED_KMH, p.speedKmh * 0.8);
        this.sound.playGlassShatter();
        this.spawnBurst(obs.x, obs.y, obs.seed % 2 === 0 ? '#4ade80' : '#fbbf24', 16, 'shard');
        this.addCallout(p.x, p.y - 44, 'BROKEN GLASS! -15', '#4ade80', 1.05);
        break;

      case 'punctured_tyre':
        this.damagePlayer(20, 'Slammed into a blown lorry tyre', 0.7);
        p.speedKmh = Math.max(MIN_SPEED_KMH, p.speedKmh * 0.62);
        p.vx += (p.x >= obs.x ? 1 : -1) * 210;
        p.wobbleTimer = 0.7;
        this.sound.playCrash();
        this.spawnBurst(obs.x, obs.y, '#27272a', 16, 'rect');
        this.addCallout(p.x, p.y - 44, 'BLOWN TYRE! -20', '#fb923c', 1.12);
        break;

      case 'oil_slick':
        p.wobbleTimer = 1.15;
        this.triggerShake(0.18, 4);
        this.sound.playPotholeHit();
        this.addCallout(p.x, p.y - 44, 'OIL SLICK!', '#38bdf8', 1.0);
        break;
    }
  }

  private updateVehicles(dt: number, worldSpeedPx: number, difficulty: number): void {
    const p = this.player;
    this.rearWarnings = [];

    for (let i = this.vehicles.length - 1; i >= 0; i--) {
      const v = this.vehicles[i];
      const isDelivery = v.kind === 'grab_bike' || v.kind === 'foodpanda_bike';

      // Flooded roads slow down all vehicles and make them struggle to accelerate!
      // Tall lorries plow through better than low cars & delivery motorcycles
      const floodSlowFactor =
        v.kind === 'lorry'
          ? 1 - this.floodLevel * 0.24
          : isDelivery
          ? 1 - this.floodLevel * 0.34
          : 1 - this.floodLevel * 0.42;
      const desiredVehicleSpeed = Math.max(18, v.baseSpeedKmh * floodSlowFactor);
      // Vehicles decelerate smoothly in rising floodwater and accelerate sluggishly back up
      const speedAdjustRate = v.speedKmh > desiredVehicleSpeed ? 26 : 12 * (1 - this.floodLevel * 0.6);
      if (Math.abs(v.speedKmh - desiredVehicleSpeed) > 0.5) {
        v.speedKmh +=
          Math.sign(desiredVehicleSpeed - v.speedKmh) *
          Math.min(Math.abs(desiredVehicleSpeed - v.speedKmh), speedAdjustRate * dt);
      }

      // Relative vertical speed on screen: positive moves down, negative moves up (overtaking player!)
      const relSpeedPx = (p.speedKmh - v.speedKmh) * KMH_TO_PX_PER_SEC;
      v.y += relSpeedPx * dt;

      // Water splash particles behind NPC vehicles wading through floodwater
      if (
        this.floodLevel > 0.22 &&
        v.y > -40 &&
        v.y < CANVAS_HEIGHT + 40 &&
        Math.random() < this.floodLevel * 0.45
      ) {
        const side = Math.random() < 0.5 ? -1 : 1;
        this.particles.push({
          x: v.x + side * (v.width * 0.48),
          y: v.y + randRange(-v.height * 0.15, v.height * 0.35),
          vx: side * randRange(24, 70),
          vy: worldSpeedPx * 0.25 + randRange(20, 60),
          size: randRange(2.5, 5.5),
          color: '#bfb5a4',
          alpha: 0.58,
          life: randRange(0.2, 0.38),
          maxLife: 0.38,
          shape: 'splash',
          rotation: 0,
          vRot: 0,
        });
      }

      if (v.alertTimer > 0) v.alertTimer = Math.max(0, v.alertTimer - dt);
      if (v.brakingTimer > 0) v.brakingTimer = Math.max(0, v.brakingTimer - dt);

      // Delivery riders aggressively cut from lane to lane at high frequency!
      if (isDelivery) {
        v.switchCooldown -= dt;
        if (v.switchCooldown <= 0 && v.y > -40 && v.y < CANVAS_HEIGHT + 60) {
          const possibleLanes = [v.lane - 1, v.lane + 1].filter((l) => l >= 0 && l < LANE_COUNT);
          const nextLane = pick(possibleLanes);
          const nextX = getLaneCenterX(nextLane);
          // Check they don't teleport straight inside a lorry
          const conflict = this.vehicles.some(
            (other) =>
              other.id !== v.id &&
              Math.abs(other.x - nextX) < (other.width + v.width) * 0.55 &&
              Math.abs(other.y - v.y) < (other.height + v.height) * 0.65
          );
          if (!conflict) {
            v.targetLane = nextLane;
            v.targetX = nextX;
            v.lane = nextLane;
            v.switchCooldown = randRange(0.45, 1.05 - difficulty * 0.35);
          } else {
            v.switchCooldown = 0.25;
          }
        }

        // Whoosh sound when a speeding delivery bike blasts past the player
        if (v.fromBehind && !v.honked && v.y < p.y + 45 && v.y > p.y - 45) {
          v.honked = true;
          this.sound.playDeliveryWhoosh();
        }

        // Show rear-approach lane warning while approaching from offscreen bottom
        if (v.fromBehind && v.y > CANVAS_HEIGHT - 10 && v.y < CANVAS_HEIGHT + 210) {
          this.rearWarnings.push({
            lane: v.lane,
            kind: v.kind as 'grab_bike' | 'foodpanda_bike',
            urgency: clamp(1 - (v.y - CANVAS_HEIGHT) / 210, 0.2, 1),
          });
        }
      } else if (v.reckless && !v.hasSwitched) {
        // Reckless car / van cuts sharply into player's lane with NO turn signal!
        const distAhead = p.y - v.y;
        const triggerDist = 230 + (p.speedKmh / MAX_SPEED_KMH) * 190;
        if (distAhead > 110 && distAhead < triggerDist && v.y > 40) {
          const playerLane = clamp(
            Math.floor((p.x - ROAD_LEFT) / ((ROAD_RIGHT - ROAD_LEFT) / LANE_COUNT)),
            0,
            LANE_COUNT - 1
          );
          const laneDiff = playerLane - v.lane;
          if (Math.abs(laneDiff) === 1) {
            const targetX = getLaneCenterX(playerLane);
            const laneBlocked = this.vehicles.some(
              (other) =>
                other.id !== v.id &&
                Math.abs(other.x - targetX) < (other.width + v.width) * 0.55 &&
                Math.abs(other.y - v.y) < (other.height + v.height) * 0.72
            );
            if (!laneBlocked) {
              v.hasSwitched = true;
              v.targetLane = playerLane;
              v.lane = playerLane;
              v.targetX = targetX;
              v.alertTimer = 0.75;
              this.sound.playHorn(randRange(0.92, 1.14));
              this.addCallout(v.x, v.y - v.height * 0.55, 'NO SIGNAL!', '#ef4444', 0.92);
            }
          }
        }
      }

      // Smooth lateral lane-change movement + tilt (slower lane changes when road is flooded)
      const dxTarget = v.targetX - v.x;
      if (Math.abs(dxTarget) > 1.5) {
        const floodTurnFactor = 1 - this.floodLevel * 0.28;
        const lateralSpeed =
          (isDelivery ? 360 + difficulty * 90 : v.kind === 'lorry' ? 140 : 250 + difficulty * 65) *
          floodTurnFactor;
        const step = Math.sign(dxTarget) * Math.min(Math.abs(dxTarget), lateralSpeed * dt);
        v.x += step;
        const desiredLean = Math.sign(dxTarget) * (isDelivery ? 0.34 : 0.14);
        v.leanAngle += (desiredLean - v.leanAngle) * Math.min(1, dt * 14);
      } else {
        v.leanAngle *= Math.max(0, 1 - dt * 12);
      }

      // Prevent rear-ending other NPC vehicles in same lane (gentle braking)
      for (const other of this.vehicles) {
        if (other.id === v.id) continue;
        if (
          Math.abs(other.x - v.x) < (other.width + v.width) * 0.45 &&
          other.y < v.y &&
          v.y - other.y < (other.height + v.height) * 0.65 + 24
        ) {
          if (v.speedKmh > other.speedKmh) {
            v.speedKmh = Math.max(other.speedKmh - 2, 24);
            v.brakingTimer = 0.35;
          }
        }
      }

      // Player vs Vehicle collision & Near Miss check
      if (!v.hitPlayer) {
        const dx = Math.abs(v.x - p.x);
        const dy = Math.abs(v.y - p.y);
        const hitW = (v.width + p.width) * 0.41;
        const hitH = (v.height + p.height) * 0.42;

        if (dx < hitW && dy < hitH) {
          v.hitPlayer = true;
          const dmg = v.kind === 'lorry' ? 32 : isDelivery ? 18 : 24;
          const label =
            v.kind === 'grab_bike'
              ? 'CLIPPED BY GRAB RIDER!'
              : v.kind === 'foodpanda_bike'
              ? 'CLIPPED BY FOODPANDA!'
              : v.kind === 'lorry'
              ? 'CONTAINER LORRY CRASH!'
              : 'SIDE-SWIPED!';
          const cause =
            v.kind === 'grab_bike'
              ? 'Collided with a speeding Grab rider'
              : v.kind === 'foodpanda_bike'
              ? 'Collided with a speeding Foodpanda rider'
              : v.kind === 'lorry'
              ? 'Crashed into a Port Klang container lorry'
              : 'Hit by a reckless Klang driver';

          this.damagePlayer(dmg, cause, 0.95);
          p.vx += (p.x >= v.x ? 1 : -1) * 320;
          p.speedKmh = Math.max(MIN_SPEED_KMH, p.speedKmh * 0.6);
          this.sound.playCrash();
          this.sound.playHorn(0.85);
          this.spawnBurst((p.x + v.x) / 2, (p.y + v.y) / 2, '#facc15', 18, 'shard');
          this.addCallout(p.x, p.y - 52, `${label} -${dmg}`, '#ef4444', 1.15);
        } else if (
          !v.nearMissed &&
          dx < hitW + 30 &&
          dy < hitH + 18 &&
          Math.abs(p.speedKmh - v.speedKmh) > 16
        ) {
          v.nearMissed = true;
          const bonus = isDelivery ? 180 : v.hasSwitched ? 160 : 110;
          this.awardNearMiss((p.x + v.x) / 2, p.y - 36, bonus);
        }
      }

      // Remove vehicles that are far offscreen
      if (v.y > CANVAS_HEIGHT + 260 || v.y < -360) {
        this.vehicles.splice(i, 1);
      }
    }
  }

  private updatePedestrians(dt: number, worldSpeedPx: number): void {
    const p = this.player;

    for (let i = this.pedestrians.length - 1; i >= 0; i--) {
      const ped = this.pedestrians[i];

      if (ped.state === 'walking') {
        ped.x += ped.vx * dt;
        ped.y += worldSpeedPx * dt;
        ped.walkPhase += dt * 11;

        // 1. Check if ANY NPC vehicle hits the crossing pedestrian -> SEND THEM FLYING!!
        let struckByNpc = false;
        for (const v of this.vehicles) {
          const dx = Math.abs(v.x - ped.x);
          const dy = Math.abs(v.y - ped.y);
          if (dx < (v.width + ped.width) * 0.48 && dy < (v.height + ped.height) * 0.45) {
            struckByNpc = true;
            this.launchPedestrianFlying(ped, v.x, v.y, 'npc', v.speedKmh);
            v.brakingTimer = 0.4;
            break;
          }
        }

        // 2. Check Player vs Pedestrian collision or Near Miss
        if (!struckByNpc) {
          const dx = Math.abs(p.x - ped.x);
          const dy = Math.abs(p.y - ped.y);
          const hitW = (p.width + ped.width) * 0.42;
          const hitH = (p.height + ped.height) * 0.42;

          if (dx < hitW && dy < hitH) {
            this.launchPedestrianFlying(ped, p.x, p.y, 'player', p.speedKmh);
            this.damagePlayer(22, 'Hit a jaywalker raising their hand', 0.85);
            p.speedKmh = Math.max(MIN_SPEED_KMH, p.speedKmh * 0.65);
            this.sound.playCrash();
            this.addCallout(p.x, p.y - 52, 'JAYWALKER HIT! -22', '#fb7185', 1.15);
          } else if (
            !ped.nearMissed &&
            ped.y > p.y + 12 &&
            dx < hitW + 34 &&
            dy < 56 &&
            ped.x > ROAD_LEFT &&
            ped.x < ROAD_RIGHT
          ) {
            ped.nearMissed = true;
            this.awardNearMiss(ped.x, ped.y - 24, 140);
          }
        }

        // Clean up walking pedestrians who crossed safely or scrolled past
        if (ped.y > CANVAS_HEIGHT + 90 || ped.x < ROAD_LEFT - 70 || ped.x > ROAD_RIGHT + 70) {
          this.pedestrians.splice(i, 1);
        }
      } else {
        // FLYING RAGDOLL PHYSICS!
        ped.x += ped.vx * dt;
        ped.y += (ped.vy + worldSpeedPx * 0.35) * dt;
        ped.z += ped.vz * dt;
        ped.vz -= 640 * dt; // Gravity pulling them down from the high arc
        ped.spinAngle += ped.spinSpeed * dt;

        // Bounce once if landing inside viewport before tumbling off
        if (ped.z < 0) {
          ped.z = 0;
          if (Math.abs(ped.vz) > 120) {
            ped.vz = -ped.vz * 0.42;
            ped.vx *= 0.72;
            this.spawnBurst(ped.x, ped.y, '#d6d3d1', 6, 'circle');
          } else {
            ped.vz = 0;
          }
        }

        if (
          ped.y > CANVAS_HEIGHT + 220 ||
          ped.y < -260 ||
          ped.x < -160 ||
          ped.x > CANVAS_WIDTH + 160
        ) {
          this.pedestrians.splice(i, 1);
        }
      }
    }
  }

  private launchPedestrianFlying(
    ped: Pedestrian,
    impactX: number,
    impactY: number,
    by: 'npc' | 'player',
    impactSpeedKmh: number
  ): void {
    ped.state = 'flying';
    ped.hitBy = by;

    const pushDirX = ped.x >= impactX ? 1 : -1;
    const speedFactor = clamp(impactSpeedKmh / 65, 0.85, 2.0);
    ped.vx = pushDirX * randRange(230, 390) * speedFactor;
    ped.vy = randRange(-420, -240) * speedFactor;
    ped.z = 8;
    ped.vz = randRange(310, 440);
    ped.spinSpeed = pushDirX * randRange(12, 20);

    if (by === 'npc') {
      this.pedestriansLaunchedByTraffic += 1;
      this.sound.playPedestrianFly();
      this.addCallout(ped.x, ped.y - 30, ped.shoutText, '#fde047', 1.2);
    } else {
      this.sound.playPedestrianFly();
    }

    // Flying slippers & shopping bag burst!
    this.spawnBurst(ped.x, ped.y, '#fef08a', 8, 'rect');
    if (ped.hasBag) {
      this.spawnBurst(ped.x, ped.y, ped.bagColor, 6, 'shard');
    }
    void impactY;
  }

  private damagePlayer(amount: number, cause: string, invulnSeconds: number): void {
    const p = this.player;
    if (p.invulnTimer > 0) return;

    p.hp = Math.max(0, p.hp - amount);
    p.invulnTimer = invulnSeconds;
    p.hitFlash = 1.0;
    this.triggerShake(0.28, Math.min(12, 4 + amount * 0.3));

    if (p.hp <= 0) {
      this.causeOfEnd = cause;
      this.triggerGameOver();
    }
  }

  private awardNearMiss(x: number, y: number, basePoints: number): void {
    this.nearMisses += 1;
    this.nearMissStreak += 1;
    const streakBonus = Math.min(3, 1 + (this.nearMissStreak - 1) * 0.25);
    const pts = Math.round(basePoints * streakBonus);
    this.score += pts;
    this.sound.playNearMiss();
    const label = this.nearMissStreak >= 3 ? `CLOSE CALL x${this.nearMissStreak} +${pts}` : `CLOSE CALL +${pts}`;
    this.addCallout(x, y, label, '#34d399', 1.0);
  }

  private triggerShake(duration: number, intensity: number): void {
    this.shakeTimer = Math.max(this.shakeTimer, duration);
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
  }

  private spawnBurst(
    x: number,
    y: number,
    color: string,
    count: number,
    shape: Particle['shape']
  ): void {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = randRange(60, 260);
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: randRange(3, 7),
        color,
        alpha: 0.95,
        life: randRange(0.28, 0.58),
        maxLife: 0.58,
        shape,
        rotation: Math.random() * Math.PI * 2,
        vRot: randRange(-10, 10),
      });
    }
  }

  private addCallout(x: number, y: number, text: string, color: string, scale = 1): void {
    this.callouts.push({
      id: this.nextId++,
      x: clamp(x, ROAD_LEFT + 70, ROAD_RIGHT - 70),
      y,
      text,
      color,
      life: 1.05,
      maxLife: 1.05,
      scale,
    });
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.rotation += pt.vRot * dt;
      pt.life -= dt;
      if (pt.life <= 0) {
        this.particles.splice(i, 1);
      }
    }
  }

  private updateCallouts(dt: number): void {
    for (let i = this.callouts.length - 1; i >= 0; i--) {
      const c = this.callouts[i];
      c.y -= 52 * dt;
      c.life -= dt;
      if (c.life <= 0) {
        this.callouts.splice(i, 1);
      }
    }
  }

  private triggerVictory(): void {
    this.distanceKm = TOTAL_ROUTE_KM;
    // Completion bonus + remaining bike integrity bonus
    this.score += 2500 + this.player.hp * 25;
    this.causeOfEnd = 'Arrived safely at Port Klang Terminal!';
    this.screen = 'VICTORY';
    this.clearInputs();
    this.sound.stopEngine();
    this.sound.playVictory();
    this.saveRecords(true);
    this.emitHud(true);
  }

  private triggerGameOver(): void {
    this.screen = 'GAME_OVER';
    this.clearInputs();
    this.sound.stopEngine();
    this.saveRecords(false);
    this.emitHud(true);
  }

  private updateWeather(dt: number, difficulty: number): void {
    this.weatherTimer -= dt;
    if (this.weatherTimer <= 0) {
      let nextWeather: WeatherKind = this.weather;
      const r = Math.random();

      if (this.weather === 'sunny') {
        nextWeather = r < 0.72 ? 'overcast' : 'rain';
        this.weatherTimer = nextWeather === 'overcast' ? randRange(8, 12) : randRange(16, 22);
      } else if (this.weather === 'overcast') {
        // Usually breaks into rain/monsoon, occasionally clears back to sun
        nextWeather = r < 0.72 ? 'rain' : r < 0.88 ? 'monsoon_flood' : 'sunny';
        this.weatherTimer = nextWeather === 'sunny' ? randRange(14, 20) : randRange(16, 24);
      } else if (this.weather === 'rain') {
        // Can intensify into a heavy Klang monsoon flash flood or begin clearing up
        const stormChance = 0.45 + difficulty * 0.22;
        nextWeather = r < stormChance ? 'monsoon_flood' : 'overcast';
        this.weatherTimer = nextWeather === 'monsoon_flood' ? randRange(16, 24) : randRange(9, 14);
      } else {
        // Monsoon flood eases back into rain or overcast
        nextWeather = r < 0.65 ? 'rain' : 'overcast';
        this.weatherTimer = randRange(11, 16);
      }

      if (nextWeather !== this.weather) {
        this.weather = nextWeather;
        const cfg = WEATHER_CONFIG[nextWeather];
        // Show weather banner if no higher-priority zone banner is currently up
        if (!this.zoneBannerText) {
          this.zoneBannerText = cfg.banner;
          this.zoneBannerTimer = 2.7;
        }
        if (nextWeather === 'monsoon_flood') {
          this.lightningFlash = 0.85;
          this.sound.playThunder();
        }
      }
    }

    const cfg = WEATHER_CONFIG[this.weather];

    // Smoothly interpolate rain & cloud cover
    const rainLerp = dt * 0.45;
    this.rainIntensity += (cfg.targetRain - this.rainIntensity) * Math.min(1, rainLerp);
    this.cloudCover += (cfg.targetCloud - this.cloudCover) * Math.min(1, dt * 0.35);

    // Floodwater rises quickly while raining and drains steadily once rain stops
    if (cfg.targetFlood > this.floodLevel) {
      const fillRate = this.weather === 'monsoon_flood' ? 0.11 : 0.068;
      this.floodLevel = Math.min(cfg.targetFlood, this.floodLevel + fillRate * dt);
    } else if (cfg.targetFlood < this.floodLevel) {
      const drainRate = this.weather === 'sunny' ? 0.085 : 0.048;
      this.floodLevel = Math.max(cfg.targetFlood, this.floodLevel - drainRate * dt);
    }

    // Occasional lightning + thunder during heavy monsoon storms
    if (this.lightningFlash > 0) {
      this.lightningFlash = Math.max(0, this.lightningFlash - dt * 2.6);
    }
    if (this.weather === 'monsoon_flood') {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningTimer = randRange(5.5, 11.5);
        this.lightningFlash = 0.9;
        this.sound.playThunder();
      }
    }
  }

  private render(): void {
    const { zone } = getZoneForDistance(this.distanceKm);
    const shakeFactor = this.shakeTimer > 0 ? this.shakeTimer / 0.28 : 0;
    const shakeX = shakeFactor > 0 ? (Math.random() * 2 - 1) * this.shakeIntensity * shakeFactor : 0;
    const shakeY = shakeFactor > 0 ? (Math.random() * 2 - 1) * this.shakeIntensity * shakeFactor : 0;

    renderGameCanvas(this.ctx, {
      roadOffset: this.roadOffset,
      distanceKm: this.distanceKm,
      zone,
      player: this.player,
      obstacles: this.obstacles,
      fallenTrees: this.fallenTrees,
      vehicles: this.vehicles,
      pedestrians: this.pedestrians,
      gantries: this.gantries,
      props: this.props,
      particles: this.particles,
      callouts: this.callouts,
      rearWarnings: this.rearWarnings,
      shakeX,
      shakeY,
      timeSec: this.timeSec,
      finishLineY: this.finishLineY,
      weather: this.weather,
      rainIntensity: this.rainIntensity,
      cloudCover: this.cloudCover,
      floodLevel: this.floodLevel,
      lightningFlash: this.lightningFlash,
    });
  }

  private emitHud(force: boolean): void {
    void force;
    const { zone, index } = getZoneForDistance(this.distanceKm);
    const effectiveMaxSpeedKmh = Math.round(MAX_SPEED_KMH - this.floodLevel * 48);
    const snapshot: HudSnapshot = {
      screen: this.screen,
      speedKmh: Math.round(this.player.speedKmh),
      maxSpeedKmh: MAX_SPEED_KMH,
      effectiveMaxSpeedKmh,
      hp: Math.round(this.player.hp),
      maxHp: this.player.maxHp,
      distanceKm: this.distanceKm,
      totalKm: TOTAL_ROUTE_KM,
      score: Math.floor(this.score),
      bestScore: Math.max(this.bestScore, Math.floor(this.score)),
      nearMissStreak: this.nearMissStreak,
      zoneIndex: index,
      zoneName: zone.name,
      zoneSubtitle: zone.subtitle,
      weather: this.weather,
      weatherLabel: WEATHER_CONFIG[this.weather].label,
      roadConditionLabel: getRoadConditionLabel(this.floodLevel, this.rainIntensity),
      rainIntensity: this.rainIntensity,
      floodLevel: this.floodLevel,
      difficultyPercent: Math.round(this.getDifficulty() * 100),
      elapsedSeconds: this.elapsedSeconds,
      zoneBannerText: this.zoneBannerText,
      rearWarnings: [...this.rearWarnings],
      stats: {
        score: Math.floor(this.score),
        distanceKm: this.distanceKm,
        elapsedSeconds: this.elapsedSeconds,
        topSpeedKmh: Math.round(this.topSpeedKmh),
        nearMisses: this.nearMisses,
        obstaclesHit: this.obstaclesHit,
        pedestriansLaunchedByTraffic: this.pedestriansLaunchedByTraffic,
        zoneReached: ROUTE_ZONES[index].name,
        causeOfEnd: this.causeOfEnd,
      },
    };
    this.onHudUpdate(snapshot);
  }
}
