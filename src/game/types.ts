export type GameScreen = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'VICTORY' | 'GAME_OVER';

export type WeatherKind = 'sunny' | 'overcast' | 'rain' | 'monsoon_flood';

export type ObstacleKind =
  | 'pothole'
  | 'nails'
  | 'broken_bottle'
  | 'punctured_tyre'
  | 'oil_slick';

export type VehicleKind =
  | 'myvi'
  | 'sedan'
  | 'van'
  | 'lorry'
  | 'grab_bike'
  | 'foodpanda_bike';

export interface RouteZone {
  id: string;
  name: string;
  shortName: string;
  subtitle: string;
  startKm: number;
  endKm: number;
  gantryText: string;
  roadTint: string;
  shoulderTint: string;
  groundTint: string;
  ambientOverlay: string;
  sceneryStyle: 'suburb' | 'commercial' | 'bridge' | 'industrial' | 'port';
}

export interface PlayerState {
  x: number;
  y: number;
  vx: number;
  speedKmh: number;
  width: number;
  height: number;
  leanAngle: number;
  hp: number;
  maxHp: number;
  invulnTimer: number;
  wobbleTimer: number;
  wobblePhase: number;
  braking: boolean;
  accelerating: boolean;
  hitFlash: number;
}

export interface RoadObstacle {
  id: number;
  kind: ObstacleKind;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  hit: boolean;
  nearMissed: boolean;
  seed: number;
}

export interface TrafficVehicle {
  id: number;
  kind: VehicleKind;
  x: number;
  y: number;
  width: number;
  height: number;
  lane: number;
  targetLane: number;
  targetX: number;
  speedKmh: number;
  baseSpeedKmh: number;
  color: string;
  secondaryColor: string;
  reckless: boolean;
  hasSwitched: boolean;
  switchCooldown: number;
  laneSwitchDir: number;
  alertTimer: number;
  leanAngle: number;
  fromBehind: boolean;
  honked: boolean;
  nearMissed: boolean;
  hitPlayer: boolean;
  brakingTimer: number;
}

export interface Pedestrian {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  width: number;
  height: number;
  facingDir: 1 | -1; // 1 = walking left->right, -1 = walking right->left
  raisedHand: 'left' | 'right';
  shirtColor: string;
  pantsColor: string;
  skinTone: string;
  walkPhase: number;
  state: 'walking' | 'flying';
  // Flying ragdoll physics when hit by a vehicle
  z: number;
  vz: number;
  spinAngle: number;
  spinSpeed: number;
  hitBy: 'npc' | 'player' | null;
  nearMissed: boolean;
  shoutText: string;
  hasBag: boolean;
  bagColor: string;
  hasUmbrella: boolean;
  umbrellaColor: string;
}

export interface OverheadGantry {
  id: number;
  y: number;
  title: string;
  subtitle: string;
  kmMark: string;
  isFinish?: boolean;
}

export interface RoadsideProp {
  id: number;
  side: 'left' | 'right';
  x: number;
  y: number;
  kind:
    | 'palm'
    | 'shophouse'
    | 'stall'
    | 'lamp'
    | 'warehouse'
    | 'container_stack'
    | 'port_crane'
    | 'river_pillar';
  color: string;
  accentColor: string;
  scale: number;
}

export interface FallenTree {
  id: number;
  side: 'left' | 'right';
  baseX: number;
  y: number;
  length: number;
  state: 'cracking' | 'falling' | 'fallen';
  timer: number;
  fallProgress: number; // 0 = upright at roadside, 1 = crashed flat across road
  tiltY: number;
  scale: number;
  hitPlayer: boolean;
  nearMissed: boolean;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  shape: 'circle' | 'shard' | 'rect' | 'smoke' | 'skid' | 'splash';
  rotation: number;
  vRot: number;
}

export interface FloatingCallout {
  id: number;
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

export interface InputState {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
}

export interface RunStats {
  score: number;
  distanceKm: number;
  elapsedSeconds: number;
  topSpeedKmh: number;
  nearMisses: number;
  obstaclesHit: number;
  pedestriansLaunchedByTraffic: number;
  zoneReached: string;
  causeOfEnd: string;
}

export interface HudSnapshot {
  screen: GameScreen;
  speedKmh: number;
  maxSpeedKmh: number;
  effectiveMaxSpeedKmh: number;
  hp: number;
  maxHp: number;
  distanceKm: number;
  totalKm: number;
  score: number;
  bestScore: number;
  nearMissStreak: number;
  zoneIndex: number;
  zoneName: string;
  zoneSubtitle: string;
  weather: WeatherKind;
  weatherLabel: string;
  roadConditionLabel: string;
  rainIntensity: number;
  floodLevel: number;
  difficultyPercent: number;
  elapsedSeconds: number;
  zoneBannerText: string | null;
  rearWarnings: { lane: number; kind: 'grab_bike' | 'foodpanda_bike'; urgency: number }[];
  stats: RunStats;
}
