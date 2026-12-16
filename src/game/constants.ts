import { RouteZone } from './types';

// Logical canvas coordinate space (scaled crisply to devicePixelRatio & viewport)
export const CANVAS_WIDTH = 760;
export const CANVAS_HEIGHT = 900;

// 4-lane Klang arterial road layout
export const LANE_COUNT = 4;
export const ROAD_LEFT = 140;
export const ROAD_RIGHT = 620;
export const ROAD_WIDTH = ROAD_RIGHT - ROAD_LEFT; // 480px
export const LANE_WIDTH = ROAD_WIDTH / LANE_COUNT; // 120px per lane

export function getLaneCenterX(laneIndex: number): number {
  return ROAD_LEFT + LANE_WIDTH * (laneIndex + 0.5);
}

// Total virtual journey from Bukit Raja, Klang to Port Klang
export const TOTAL_ROUTE_KM = 12.0;

// Player bike physics
export const PLAYER_Y = 700;
export const MIN_SPEED_KMH = 22;
export const CRUISE_SPEED_KMH = 56;
export const MAX_SPEED_KMH = 132;
export const ACCEL_RATE = 58; // km/h per second when holding Up
export const BRAKE_RATE = 92; // km/h per second when holding Down
export const COAST_DECEL_RATE = 14; // gentle drag back toward cruise
export const STEER_ACCEL = 2300; // px/s^2 horizontal responsiveness
export const STEER_MAX_VX = 390; // px/s max lateral velocity
export const STEER_DRAG = 11.5;

// Convert km/h to pixels/sec on the canvas so 60 km/h feels crisp and 125 km/h feels blistering
export const KMH_TO_PX_PER_SEC = 7.4;

// Distance scaling: at average ~78 km/h, 12.0 km takes ~140 seconds (~2.3 minutes of escalating action)
export const KMH_TO_KM_PER_SEC = 1 / 920;

export const ROUTE_ZONES: RouteZone[] = [
  {
    id: 'bukit-raja',
    name: 'Bandar Bukit Raja',
    shortName: 'Bukit Raja',
    subtitle: 'Suburban start · Morning traffic',
    startKm: 0.0,
    endKm: 2.4,
    gantryText: 'BANDAR BUKIT RAJA',
    roadTint: '#2b2d31',
    shoulderTint: '#3f3f46',
    groundTint: '#364a32',
    ambientOverlay: 'rgba(255, 224, 150, 0.05)',
    sceneryStyle: 'suburb',
  },
  {
    id: 'jalan-meru',
    name: 'Jalan Meru & Klang Sentral',
    shortName: 'Jalan Meru',
    subtitle: 'Kopitiam stretch · Lane-cutters ahead',
    startKm: 2.4,
    endKm: 5.0,
    gantryText: 'JALAN MERU · KLANG SENTRAL',
    roadTint: '#292a2e',
    shoulderTint: '#44403c',
    groundTint: '#3d3a33',
    ambientOverlay: 'rgba(255, 210, 140, 0.04)',
    sceneryStyle: 'commercial',
  },
  {
    id: 'klang-town',
    name: 'Klang Town & Jambatan Kota',
    shortName: 'Klang Town',
    subtitle: 'Peak chaos · Jaywalkers & delivery speedsters',
    startKm: 5.0,
    endKm: 8.0,
    gantryText: 'PUSAT BANDAR KLANG · JAMBATAN KOTA',
    roadTint: '#26282c',
    shoulderTint: '#52525b',
    groundTint: '#244559',
    ambientOverlay: 'rgba(250, 180, 100, 0.06)',
    sceneryStyle: 'bridge',
  },
  {
    id: 'jalan-pelabuhan',
    name: 'Jalan Pelabuhan Industrial',
    shortName: 'Jln Pelabuhan',
    subtitle: 'Container lorries · Blown tyres & glass',
    startKm: 8.0,
    endKm: 10.5,
    gantryText: 'JALAN PELABUHAN · KAWASAN INDUSTRI',
    roadTint: '#232428',
    shoulderTint: '#3f3b37',
    groundTint: '#363330',
    ambientOverlay: 'rgba(245, 140, 66, 0.09)',
    sceneryStyle: 'industrial',
  },
  {
    id: 'port-klang',
    name: 'Port Klang Terminal',
    shortName: 'Port Klang',
    subtitle: 'Final dash to the shipping cranes!',
    startKm: 10.5,
    endKm: TOTAL_ROUTE_KM,
    gantryText: 'PELABUHAN KLANG · PORT KLANG',
    roadTint: '#202227',
    shoulderTint: '#475569',
    groundTint: '#273545',
    ambientOverlay: 'rgba(234, 88, 12, 0.11)',
    sceneryStyle: 'port',
  },
];

export function getZoneForDistance(distanceKm: number): { zone: RouteZone; index: number } {
  for (let i = ROUTE_ZONES.length - 1; i >= 0; i--) {
    if (distanceKm >= ROUTE_ZONES[i].startKm) {
      return { zone: ROUTE_ZONES[i], index: i };
    }
  }
  return { zone: ROUTE_ZONES[0], index: 0 };
}

export const BEST_SCORE_STORAGE_KEY = 'klang_run_best_score_v1';
export const BEST_TIME_STORAGE_KEY = 'klang_run_best_time_v1';

export const CAR_COLORS = [
  '#d4d4d8', // Silver Myvi
  '#facc15', // King yellow Myvi
  '#dc2626', // Chili red
  '#2563eb', // Cobalt blue
  '#f8fafc', // Pearl white
  '#475569', // Gunmetal grey
  '#0d9488', // Teal
  '#ea580c', // Burnt orange
];

export const CONTAINER_COLORS = [
  { body: '#1d4ed8', stripe: '#93c5fd' }, // Shipping blue
  { body: '#15803d', stripe: '#86efac' }, // Evergreen
  { body: '#b91c1c', stripe: '#fca5a5' }, // Crimson cargo
  { body: '#c2410c', stripe: '#fdba74' }, // Rust orange
  { body: '#4338ca', stripe: '#c7d2fe' }, // Indigo freight
];

export const PEDESTRIAN_SHOUTS = [
  'ALAMAK!',
  'ADUH!',
  'WOI!!',
  'MAMA!!',
  'AYOYO!',
  'TOLONG!',
];
