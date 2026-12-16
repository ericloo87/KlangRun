import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  LANE_COUNT,
  LANE_WIDTH,
  ROAD_LEFT,
  ROAD_RIGHT,
  ROAD_WIDTH,
  TOTAL_ROUTE_KM,
  getLaneCenterX,
} from './constants';
import {
  FallenTree,
  FloatingCallout,
  OverheadGantry,
  Particle,
  Pedestrian,
  PlayerState,
  RoadObstacle,
  RoadsideProp,
  RouteZone,
  TrafficVehicle,
  WeatherKind,
} from './types';

export interface RenderSceneState {
  roadOffset: number;
  distanceKm: number;
  zone: RouteZone;
  player: PlayerState;
  obstacles: RoadObstacle[];
  fallenTrees: FallenTree[];
  vehicles: TrafficVehicle[];
  pedestrians: Pedestrian[];
  gantries: OverheadGantry[];
  props: RoadsideProp[];
  particles: Particle[];
  callouts: FloatingCallout[];
  rearWarnings: { lane: number; kind: 'grab_bike' | 'foodpanda_bike'; urgency: number }[];
  shakeX: number;
  shakeY: number;
  timeSec: number;
  finishLineY: number | null;
  weather: WeatherKind;
  rainIntensity: number;
  cloudCover: number;
  floodLevel: number;
  lightningFlash: number;
}

export function renderGameCanvas(ctx: CanvasRenderingContext2D, state: RenderSceneState): void {
  ctx.save();
  ctx.translate(state.shakeX, state.shakeY);

  // 1. Ground & side environment
  drawEnvironment(ctx, state);

  // 2. Asphalt road, shoulders, lane lines & finish line
  drawRoadSurface(ctx, state);

  // 2b. Wet asphalt sheen & deep curb mud pooling beneath debris
  if (state.floodLevel > 0.02 || state.rainIntensity > 0.05) {
    drawFloodUnderlay(ctx, state);
  }

  // 3. Skid / ground particles beneath entities
  drawParticles(ctx, state.particles, true);

  // 4. Road obstacles (potholes, nails, broken bottles, punctured tyres, oil slicks)
  for (const obs of state.obstacles) {
    drawObstacle(ctx, obs, state.timeSec, state.floodLevel);
  }

  // 4b. Realistic murky floodwater veil OVER obstacles (making them genuinely murky & harder to spot!)
  if (state.floodLevel > 0.04) {
    drawMurkyFloodSurface(ctx, state);
  }

  // 5. Walking pedestrians (with wading ankle ripples in floodwater)
  for (const ped of state.pedestrians) {
    if (ped.state === 'walking') {
      if (state.floodLevel > 0.14) {
        drawPedestrianWaterRipple(ctx, ped.x, ped.y, state.floodLevel, state.timeSec + ped.id);
      }
      drawWalkingPedestrian(ctx, ped, state.timeSec);
    }
  }

  // 6. Traffic vehicles (sorted by Y for clean overlap) + realistic foamy flood wakes & reflections
  const sortedVehicles = [...state.vehicles].sort((a, b) => a.y - b.y);
  for (const v of sortedVehicles) {
    if (state.floodLevel > 0.12) {
      drawWaterWake(ctx, v.x, v.y + v.height * 0.22, v.width * 0.88, state.floodLevel, state.timeSec, v.speedKmh);
      drawWetLightReflection(ctx, v.x, v.y - v.height * 0.52, v.width * 0.62, '#fef08a', state.floodLevel * 0.32, true);
      drawWetLightReflection(ctx, v.x, v.y + v.height * 0.52, v.width * 0.58, '#ef4444', state.floodLevel * 0.3, false);
    }
    drawVehicle(ctx, v, state.timeSec);
  }

  // 7. Player motorbike & rider (+ foamy flood wake & headlight reflection on murky water)
  if (state.floodLevel > 0.1) {
    drawWaterWake(ctx, state.player.x, state.player.y + 16, 30, state.floodLevel, state.timeSec, state.player.speedKmh);
    drawWetLightReflection(ctx, state.player.x, state.player.y - 34, 26, '#fef08a', state.floodLevel * 0.36, true);
  }
  drawPlayerBike(ctx, state.player, state.timeSec);

  // 7b. Storm-falling & fallen roadside palm trees across lanes
  for (const tree of state.fallenTrees) {
    drawFallenTree(ctx, tree, state.floodLevel, state.timeSec);
  }

  // 8. Airborne / flying pedestrians (above vehicles!)
  for (const ped of state.pedestrians) {
    if (ped.state === 'flying') {
      drawFlyingPedestrian(ctx, ped);
    }
  }

  // 9. Foreground particles (sparks, glass shards, smoke, water splashes)
  drawParticles(ctx, state.particles, false);

  // 10. Roadside props (trees, shophouses, cranes)
  for (const prop of state.props) {
    drawRoadsideProp(ctx, prop);
  }

  // 11. Overhead Malaysian highway gantries
  for (const gantry of state.gantries) {
    drawOverheadGantry(ctx, gantry);
  }

  // 12. High-speed wind lines
  if (state.player.speedKmh > 96) {
    drawSpeedLines(ctx, state.player.speedKmh, state.timeSec);
  }

  // 13. Ambient zone sunlight / storm cloud cover tint
  ctx.fillStyle = state.zone.ambientOverlay;
  ctx.fillRect(-20, -20, CANVAS_WIDTH + 40, CANVAS_HEIGHT + 40);

  if (state.cloudCover > 0.02) {
    ctx.fillStyle = `rgba(15, 23, 42, ${state.cloudCover * 0.34})`;
    ctx.fillRect(-20, -20, CANVAS_WIDTH + 40, CANVAS_HEIGHT + 40);
  }

  // 13b. Falling tropical rain sheets & lightning flash
  if (state.rainIntensity > 0.02) {
    drawRainOverlay(ctx, state.rainIntensity, state.timeSec);
  }
  if (state.lightningFlash > 0.01) {
    ctx.fillStyle = `rgba(224, 242, 254, ${state.lightningFlash * 0.55})`;
    ctx.fillRect(-20, -20, CANVAS_WIDTH + 40, CANVAS_HEIGHT + 40);
  }

  // 14. Rear-mirror fast delivery bike warnings at bottom edge
  drawRearWarnings(ctx, state.rearWarnings, state.timeSec);

  // 15. Floating callouts ("ALAMAK!", "CLOSE CALL +150", "POTHOLE!")
  drawCallouts(ctx, state.callouts);

  // 16. Damage red edge vignette
  if (state.player.hitFlash > 0) {
    const alpha = Math.min(0.45, state.player.hitFlash * 0.55);
    const grad = ctx.createRadialGradient(
      CANVAS_WIDTH / 2,
      CANVAS_HEIGHT / 2,
      CANVAS_WIDTH * 0.25,
      CANVAS_WIDTH / 2,
      CANVAS_HEIGHT / 2,
      CANVAS_WIDTH * 0.72
    );
    grad.addColorStop(0, 'rgba(220, 38, 38, 0)');
    grad.addColorStop(1, `rgba(220, 38, 38, ${alpha})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  }

  ctx.restore();
}

function drawEnvironment(ctx: CanvasRenderingContext2D, state: RenderSceneState): void {
  const { zone, roadOffset, timeSec } = state;

  // Base side terrain
  ctx.fillStyle = zone.groundTint;
  ctx.fillRect(-20, -20, CANVAS_WIDTH + 40, CANVAS_HEIGHT + 40);

  // Klang River water shimmer during Jambatan Kota bridge zone
  if (zone.sceneryStyle === 'bridge') {
    ctx.fillStyle = '#1e3a4c';
    ctx.fillRect(0, 0, ROAD_LEFT - 18, CANVAS_HEIGHT);
    ctx.fillRect(ROAD_RIGHT + 18, 0, CANVAS_WIDTH - (ROAD_RIGHT + 18), CANVAS_HEIGHT);

    ctx.strokeStyle = 'rgba(147, 197, 253, 0.22)';
    ctx.lineWidth = 2;
    const waveStep = 48;
    const offset = roadOffset % waveStep;
    for (let y = -waveStep; y < CANVAS_HEIGHT + waveStep; y += waveStep) {
      const wy = y + offset;
      const sway = Math.sin(timeSec * 2.5 + y * 0.04) * 6;
      ctx.beginPath();
      ctx.moveTo(16 + sway, wy);
      ctx.lineTo(86 + sway, wy);
      ctx.moveTo(ROAD_RIGHT + 34 - sway, wy + 18);
      ctx.lineTo(CANVAS_WIDTH - 16 - sway, wy + 18);
      ctx.stroke();
    }
  } else {
    // Subtle sidewalk / verge concrete strips beside the road
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.fillRect(ROAD_LEFT - 26, 0, 26, CANVAS_HEIGHT);
    ctx.fillRect(ROAD_RIGHT, 0, 26, CANVAS_HEIGHT);
  }

  // Painted black-and-white Malaysian roadside curbs
  const curbBlock = 36;
  const curbOffset = roadOffset % (curbBlock * 2);
  for (let y = -curbBlock * 2; y < CANVAS_HEIGHT + curbBlock * 2; y += curbBlock) {
    const cy = y + curbOffset;
    const isWhite = Math.floor((y + curbBlock * 100) / curbBlock) % 2 === 0;
    ctx.fillStyle = isWhite ? '#e7e5e4' : '#292524';
    ctx.fillRect(ROAD_LEFT - 10, cy, 10, curbBlock);
    ctx.fillRect(ROAD_RIGHT, cy, 10, curbBlock);
  }
}

function drawRoadSurface(ctx: CanvasRenderingContext2D, state: RenderSceneState): void {
  const { roadOffset, zone, finishLineY } = state;

  // Main asphalt slab
  ctx.fillStyle = zone.roadTint;
  ctx.fillRect(ROAD_LEFT, 0, ROAD_WIDTH, CANVAS_HEIGHT);

  // Subtle lane wear tracks (darker tire polish down each lane center)
  ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
  for (let lane = 0; lane < LANE_COUNT; lane++) {
    const cx = getLaneCenterX(lane);
    ctx.fillRect(cx - 28, 0, 14, CANVAS_HEIGHT);
    ctx.fillRect(cx + 14, 0, 14, CANVAS_HEIGHT);
  }

  // Subtle scrolling asphalt texture flecks
  ctx.fillStyle = 'rgba(255, 255, 255, 0.035)';
  const grainPeriod = 120;
  const grainOffset = roadOffset % grainPeriod;
  for (let y = -grainPeriod; y < CANVAS_HEIGHT + grainPeriod; y += grainPeriod) {
    const gy = y + grainOffset;
    ctx.fillRect(ROAD_LEFT + 34, gy + 12, 3, 8);
    ctx.fillRect(ROAD_LEFT + 172, gy + 64, 2, 10);
    ctx.fillRect(ROAD_LEFT + 318, gy + 30, 3, 7);
    ctx.fillRect(ROAD_LEFT + 422, gy + 88, 2, 9);
  }

  // Solid Malaysian yellow shoulder lines
  ctx.fillStyle = '#eab308';
  ctx.fillRect(ROAD_LEFT + 6, 0, 4, CANVAS_HEIGHT);
  ctx.fillRect(ROAD_RIGHT - 10, 0, 4, CANVAS_HEIGHT);

  // Dashed white lane dividers
  ctx.fillStyle = 'rgba(245, 245, 244, 0.72)';
  const dashLength = 42;
  const dashGap = 44;
  const cycle = dashLength + dashGap;
  const offset = roadOffset % cycle;

  for (let lane = 1; lane < LANE_COUNT; lane++) {
    const lx = ROAD_LEFT + lane * LANE_WIDTH - 2;
    for (let y = -cycle; y < CANVAS_HEIGHT + cycle; y += cycle) {
      ctx.fillRect(lx, y + offset, 4, dashLength);
    }
  }

  // Port Klang checkered finish line when approaching 12.0 km
  if (finishLineY !== null && finishLineY > -80 && finishLineY < CANVAS_HEIGHT + 80) {
    const squareSize = 20;
    const cols = Math.ceil(ROAD_WIDTH / squareSize);
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < cols; col++) {
        ctx.fillStyle = (row + col) % 2 === 0 ? '#fafaf9' : '#18181b';
        ctx.fillRect(
          ROAD_LEFT + col * squareSize,
          finishLineY + row * squareSize,
          Math.min(squareSize, ROAD_RIGHT - (ROAD_LEFT + col * squareSize)),
          squareSize
        );
      }
    }
    // Painted "PORT KLANG" asphalt lettering ahead of the finish strip
    ctx.save();
    ctx.fillStyle = 'rgba(250, 204, 21, 0.85)';
    ctx.font = '800 34px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PORT KLANG ARRIVAL', CANVAS_WIDTH / 2, finishLineY + 96);
    ctx.restore();
  }

  // Subtle distance markers on the left road shoulder every 0.5 km
  const kmProgress = state.distanceKm / TOTAL_ROUTE_KM;
  if (kmProgress > 0.92 && finishLineY === null) {
    ctx.fillStyle = 'rgba(250, 204, 21, 0.25)';
    ctx.fillRect(ROAD_LEFT + 12, 0, 2, CANVAS_HEIGHT);
  }
}

function drawObstacle(
  ctx: CanvasRenderingContext2D,
  obs: RoadObstacle,
  timeSec: number,
  floodLevel: number
): void {
  ctx.save();
  ctx.translate(obs.x, obs.y);
  ctx.rotate(obs.rotation);
  // Subtle contrast dampening as road debris sinks beneath muddy floodwater
  if (floodLevel > 0.15) {
    const submergeFade =
      obs.kind === 'punctured_tyre'
        ? 1 - floodLevel * 0.22 // Heavy tall tyres still partly poke above water
        : obs.kind === 'pothole'
        ? 1 - floodLevel * 0.55 // Potholes fill up with muddy water and blend in!
        : 1 - floodLevel * 0.48; // Nails, broken glass & oil sink into murk
    ctx.globalAlpha = Math.max(0.28, submergeFade);
  }

  switch (obs.kind) {
    case 'pothole': {
      // Cracked dark asphalt depression with puddle reflection
      ctx.fillStyle = '#18181b';
      ctx.beginPath();
      ctx.ellipse(0, 0, obs.width * 0.52, obs.height * 0.48, 0.12, 0, Math.PI * 2);
      ctx.fill();

      // Gravel chipped outer rim
      ctx.strokeStyle = '#78716c';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(0, 0, obs.width * 0.52, obs.height * 0.48, 0.12, 0, Math.PI * 2);
      ctx.stroke();

      // Deep inner cavity
      ctx.fillStyle = '#09090b';
      ctx.beginPath();
      ctx.ellipse(2, 2, obs.width * 0.34, obs.height * 0.3, -0.1, 0, Math.PI * 2);
      ctx.fill();

      // Rainwater glint inside hole
      ctx.fillStyle = 'rgba(148, 163, 184, 0.32)';
      ctx.beginPath();
      ctx.ellipse(-5, -3, obs.width * 0.18, obs.height * 0.11, 0.2, 0, Math.PI * 2);
      ctx.fill();

      // Radiating asphalt cracks
      ctx.strokeStyle = '#09090b';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-obs.width * 0.5, 2);
      ctx.lineTo(-obs.width * 0.68, 9);
      ctx.moveTo(obs.width * 0.48, -6);
      ctx.lineTo(obs.width * 0.66, -13);
      ctx.moveTo(4, obs.height * 0.46);
      ctx.lineTo(12, obs.height * 0.65);
      ctx.stroke();
      break;
    }

    case 'nails': {
      // Subtle warning patch under nails so players can read them clearly at 100+ km/h
      ctx.fillStyle = 'rgba(245, 158, 11, 0.12)';
      ctx.beginPath();
      ctx.ellipse(0, 0, obs.width * 0.56, obs.height * 0.52, 0, 0, Math.PI * 2);
      ctx.fill();

      // Scattered sharp steel nails
      const nailOffsets = [
        [-14, -10, 0.4],
        [-4, -14, 1.9],
        [10, -8, -0.7],
        [-16, 4, 2.4],
        [0, 0, 0.9],
        [14, 6, -1.2],
        [-6, 13, 0.2],
        [8, 14, 2.1],
      ];
      for (const [nx, ny, ang] of nailOffsets) {
        ctx.save();
        ctx.translate(nx, ny);
        ctx.rotate(ang + obs.seed);
        // Nail shadow
        ctx.strokeStyle = 'rgba(0,0,0,0.65)';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(-6, 1.5);
        ctx.lineTo(7, 1.5);
        ctx.stroke();

        // Steel shaft
        ctx.strokeStyle = '#e4e4e7';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-6, 0);
        ctx.lineTo(7, 0);
        ctx.stroke();

        // Nail head
        ctx.fillStyle = '#a1a1aa';
        ctx.fillRect(-7, -2.5, 2.5, 5);
        ctx.restore();
      }

      // Metallic sparkle glint
      const sparkle = (Math.sin(timeSec * 8 + obs.id) + 1) * 0.5;
      ctx.fillStyle = `rgba(255, 255, 255, ${0.45 + sparkle * 0.55})`;
      ctx.beginPath();
      ctx.arc(4, -5, 2.8, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'broken_bottle': {
      // Spilled dark liquor stain
      ctx.fillStyle = 'rgba(120, 53, 15, 0.42)';
      ctx.beginPath();
      ctx.ellipse(3, 2, obs.width * 0.55, obs.height * 0.45, 0.3, 0, Math.PI * 2);
      ctx.fill();

      const isGreen = obs.seed % 2 === 0;
      const bottleColor = isGreen ? '#22c55e' : '#d97706';
      const shardHighlight = isGreen ? '#bbf7d0' : '#fde68a';

      // Shattered bottle neck & partial body
      ctx.fillStyle = bottleColor;
      ctx.beginPath();
      ctx.moveTo(-14, -5);
      ctx.lineTo(-4, -9);
      ctx.lineTo(3, -3);
      ctx.lineTo(-1, 6);
      ctx.lineTo(-14, 4);
      ctx.closePath();
      ctx.fill();

      // Bottle neck rim
      ctx.fillStyle = '#f5f5f4';
      ctx.fillRect(-19, -3.5, 6, 7);

      // Jagged glass shards around it
      const shards = [
        [7, -10, 8, 5, 0.5],
        [13, 2, 9, 4, -0.4],
        [3, 11, 7, 5, 1.1],
        [-7, 12, 6, 4, -0.8],
        [16, -6, 5, 4, 0.2],
      ];
      for (const [sx, sy, sw, sh, sang] of shards) {
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(sang);
        ctx.fillStyle = bottleColor;
        ctx.beginPath();
        ctx.moveTo(-sw / 2, sh / 2);
        ctx.lineTo(0, -sh / 2);
        ctx.lineTo(sw / 2, sh / 3);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = shardHighlight;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
      }
      break;
    }

    case 'punctured_tyre': {
      // Rubber skid streak beneath
      ctx.fillStyle = 'rgba(10, 10, 10, 0.45)';
      ctx.fillRect(-obs.width * 0.35, -obs.height * 0.7, obs.width * 0.7, obs.height * 1.4);

      // Heavy blown truck/car tyre carcass
      ctx.strokeStyle = '#18181b';
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.arc(0, 0, obs.width * 0.36, 0.3, Math.PI * 1.85);
      ctx.stroke();

      // Tread ridges on the rubber
      ctx.strokeStyle = '#3f3f46';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, obs.width * 0.38, 0.3, Math.PI * 1.85);
      ctx.stroke();
      ctx.setLineDash([]);

      // Torn steel belt wires poking out of the puncture tear
      ctx.strokeStyle = '#d4d4d8';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(obs.width * 0.24, -10);
      ctx.lineTo(obs.width * 0.48, -16);
      ctx.moveTo(obs.width * 0.28, -4);
      ctx.lineTo(obs.width * 0.5, -2);
      ctx.moveTo(obs.width * 0.26, 6);
      ctx.lineTo(obs.width * 0.45, 13);
      ctx.stroke();
      break;
    }

    case 'oil_slick': {
      // Glossy dark oil spill with subtle iridescent shimmer
      ctx.fillStyle = 'rgba(12, 10, 15, 0.78)';
      ctx.beginPath();
      ctx.ellipse(0, 0, obs.width * 0.54, obs.height * 0.46, 0.2, 0, Math.PI * 2);
      ctx.fill();

      const grad = ctx.createLinearGradient(-obs.width * 0.4, -10, obs.width * 0.4, 14);
      grad.addColorStop(0, 'rgba(56, 189, 248, 0.22)');
      grad.addColorStop(0.5, 'rgba(192, 132, 252, 0.24)');
      grad.addColorStop(1, 'rgba(52, 211, 153, 0.2)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(-4, -2, obs.width * 0.36, obs.height * 0.26, -0.15, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
  }

  ctx.restore();
}

function drawVehicle(ctx: CanvasRenderingContext2D, v: TrafficVehicle, timeSec: number): void {
  ctx.save();
  ctx.translate(v.x, v.y);
  ctx.rotate(v.leanAngle);

  const hw = v.width / 2;
  const hh = v.height / 2;

  if (v.kind === 'grab_bike' || v.kind === 'foodpanda_bike') {
    drawDeliveryBike(ctx, v, timeSec);
    ctx.restore();
    return;
  }

  // Drop shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
  drawRoundedRect(ctx, -hw + 5, -hh + 6, v.width, v.height, v.kind === 'lorry' ? 6 : 12);
  ctx.fill();

  if (v.kind === 'lorry') {
    // Long Port Klang Container Lorry
    // Trailer container (rear 72%)
    const cabH = 44;
    const containerH = v.height - cabH - 6;
    const containerY = -hh + cabH + 6;

    // Hitch bar
    ctx.fillStyle = '#27272a';
    ctx.fillRect(-10, -hh + cabH - 2, 20, 12);

    // Tractor cab (front)
    ctx.fillStyle = '#f4f4f5';
    drawRoundedRect(ctx, -hw + 3, -hh, v.width - 6, cabH, 8);
    ctx.fill();
    ctx.strokeStyle = '#18181b';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Cab windshield
    ctx.fillStyle = '#1e293b';
    drawRoundedRect(ctx, -hw + 8, -hh + 6, v.width - 16, 14, 4);
    ctx.fill();

    // Container box
    ctx.fillStyle = v.color;
    drawRoundedRect(ctx, -hw, containerY, v.width, containerH, 4);
    ctx.fill();
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Container corrugation ribs
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.22)';
    ctx.lineWidth = 2;
    for (let ry = containerY + 12; ry < containerY + containerH - 8; ry += 12) {
      ctx.beginPath();
      ctx.moveTo(-hw + 3, ry);
      ctx.lineTo(hw - 3, ry);
      ctx.stroke();
    }

    // Center stripe on container roof
    ctx.fillStyle = v.secondaryColor;
    ctx.fillRect(-6, containerY + 8, 12, containerH - 16);

    // Rear tail lights
    ctx.fillStyle = v.brakingTimer > 0 ? '#ff2a2a' : '#991b1b';
    ctx.fillRect(-hw + 4, hh - 4, 12, 4);
    ctx.fillRect(hw - 16, hh - 4, 12, 4);

    // Headlights
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(-hw + 7, -hh, 9, 4);
    ctx.fillRect(hw - 16, -hh, 9, 4);
  } else {
    // Car / Myvi / Van body
    const radius = v.kind === 'van' ? 8 : 13;
    ctx.fillStyle = v.color;
    drawRoundedRect(ctx, -hw, -hh, v.width, v.height, radius);
    ctx.fill();
    ctx.strokeStyle = 'rgba(9, 9, 11, 0.72)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Side mirrors
    ctx.fillStyle = v.color;
    ctx.fillRect(-hw - 4, -hh + 24, 5, 8);
    ctx.fillRect(hw - 1, -hh + 24, 5, 8);

    // Front windshield
    ctx.fillStyle = '#0f172a';
    const wsY = -hh + (v.kind === 'van' ? 12 : 18);
    const wsH = v.kind === 'van' ? 16 : 20;
    drawRoundedRect(ctx, -hw + 6, wsY, v.width - 12, wsH, 5);
    ctx.fill();

    // Windshield reflection highlight
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-hw + 11, wsY + 4);
    ctx.lineTo(hw - 16, wsY + 4);
    ctx.stroke();

    // Roof panel
    ctx.fillStyle = v.secondaryColor;
    const roofY = wsY + wsH + 4;
    const roofH = v.kind === 'van' ? v.height - 52 : v.height - 62;
    drawRoundedRect(ctx, -hw + 7, roofY, v.width - 14, Math.max(18, roofH), 5);
    ctx.fill();

    // Rear window
    ctx.fillStyle = '#1e293b';
    drawRoundedRect(ctx, -hw + 8, hh - 18, v.width - 16, 11, 3);
    ctx.fill();

    // Headlights
    ctx.fillStyle = '#fef9c3';
    ctx.fillRect(-hw + 5, -hh + 1, 10, 4);
    ctx.fillRect(hw - 15, -hh + 1, 10, 4);

    // Tail lights (brighter when braking — deliberately NO turn signal blink for reckless lane-cutters!)
    ctx.fillStyle = v.brakingTimer > 0 ? '#ff2a2a' : '#b91c1c';
    ctx.fillRect(-hw + 5, hh - 4, 11, 4);
    ctx.fillRect(hw - 16, hh - 4, 11, 4);
  }

  // Reckless driver alert indicator when swerving without signal!
  if (v.alertTimer > 0) {
    const pulse = 0.85 + Math.sin(timeSec * 36) * 0.15;
    ctx.save();
    ctx.rotate(-v.leanAngle);
    ctx.translate(0, -hh - 16);
    ctx.scale(pulse, pulse);

    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.moveTo(0, -13);
    ctx.lineTo(13, 0);
    ctx.lineTo(0, 13);
    ctx.lineTo(-13, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 14px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('!', 0, 1);
    ctx.restore();
  }

  ctx.restore();
}

function drawDeliveryBike(ctx: CanvasRenderingContext2D, v: TrafficVehicle, timeSec: number): void {
  const isGrab = v.kind === 'grab_bike';
  const brandColor = isGrab ? '#00b14f' : '#e11d74';
  const brandAccent = isGrab ? '#dcfce7' : '#fce7f3';
  const brandLetter = isGrab ? 'G' : 'P';

  // Speed streaks behind fast weaving delivery rider
  ctx.strokeStyle = isGrab ? 'rgba(0, 177, 79, 0.35)' : 'rgba(225, 29, 116, 0.35)';
  ctx.lineWidth = 2;
  const streakOffset = (timeSec * 140) % 18;
  ctx.beginPath();
  ctx.moveTo(-10, 26 + streakOffset * 0.4);
  ctx.lineTo(-10, 56 + streakOffset * 0.4);
  ctx.moveTo(10, 22 + streakOffset * 0.5);
  ctx.lineTo(10, 50 + streakOffset * 0.5);
  ctx.stroke();

  // Drop shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.beginPath();
  ctx.ellipse(4, 5, 14, 28, 0, 0, Math.PI * 2);
  ctx.fill();

  // Front & rear tyres
  ctx.fillStyle = '#09090b';
  drawRoundedRect(ctx, -4, -30, 8, 16, 3);
  ctx.fill();
  drawRoundedRect(ctx, -4.5, 14, 9, 16, 3);
  ctx.fill();

  // Headlight beam
  ctx.fillStyle = 'rgba(254, 249, 195, 0.22)';
  ctx.beginPath();
  ctx.moveTo(-5, -28);
  ctx.lineTo(-16, -72);
  ctx.lineTo(16, -72);
  ctx.lineTo(5, -28);
  ctx.closePath();
  ctx.fill();

  // Bike chassis
  ctx.fillStyle = '#18181b';
  drawRoundedRect(ctx, -7, -20, 14, 38, 6);
  ctx.fill();

  // Handlebars
  ctx.strokeStyle = '#d4d4d8';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-15, -14);
  ctx.lineTo(15, -14);
  ctx.stroke();

  // Rider jacket shoulders (branded Grab green or Foodpanda pink)
  ctx.fillStyle = brandColor;
  drawRoundedRect(ctx, -12, -10, 24, 18, 7);
  ctx.fill();
  ctx.strokeStyle = '#09090b';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Rider helmet
  ctx.fillStyle = brandColor;
  ctx.beginPath();
  ctx.arc(0, -6, 8.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#18181b';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  // Visor
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(0, -9, 6, Math.PI * 1.15, Math.PI * 1.85);
  ctx.fill();

  // Signature square insulated thermal delivery cube on the back!
  ctx.fillStyle = brandColor;
  drawRoundedRect(ctx, -14, 6, 28, 22, 4);
  ctx.fill();
  ctx.strokeStyle = '#09090b';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Reflective stripe & brand monogram on top of delivery box
  ctx.fillStyle = brandAccent;
  ctx.fillRect(-13, 10, 26, 3);
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 11px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(brandLetter, 0, 20);
}

function drawPlayerBike(ctx: CanvasRenderingContext2D, p: PlayerState, timeSec: number): void {
  // Blink gently during invulnerability frames
  if (p.invulnTimer > 0 && Math.floor(timeSec * 18) % 2 === 0) {
    ctx.save();
    ctx.globalAlpha = 0.55;
  } else {
    ctx.save();
  }

  ctx.translate(p.x, p.y);
  const wobbleAngle = p.wobbleTimer > 0 ? Math.sin(p.wobblePhase * 22) * 0.24 : 0;
  ctx.rotate(p.leanAngle + wobbleAngle);

  // Headlight illumination cone
  const coneGrad = ctx.createLinearGradient(0, -32, 0, -145);
  coneGrad.addColorStop(0, 'rgba(254, 240, 138, 0.34)');
  coneGrad.addColorStop(1, 'rgba(254, 240, 138, 0)');
  ctx.fillStyle = coneGrad;
  ctx.beginPath();
  ctx.moveTo(-7, -30);
  ctx.lineTo(-38, -145);
  ctx.lineTo(38, -145);
  ctx.lineTo(7, -30);
  ctx.closePath();
  ctx.fill();

  // Ground shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
  ctx.beginPath();
  ctx.ellipse(5, 6, 15, 32, 0, 0, Math.PI * 2);
  ctx.fill();

  // Front & rear rubber tyres
  ctx.fillStyle = '#09090b';
  drawRoundedRect(ctx, -4.5, -34, 9, 17, 3);
  ctx.fill();
  drawRoundedRect(ctx, -5, 16, 10, 18, 3);
  ctx.fill();

  // Kapcai front fender & fairing (iconic turquoise + amber matching cover artwork)
  ctx.fillStyle = '#0284c7';
  drawRoundedRect(ctx, -8, -28, 16, 20, 6);
  ctx.fill();
  ctx.fillStyle = '#f59e0b';
  drawRoundedRect(ctx, -10, -18, 20, 34, 7);
  ctx.fill();
  ctx.strokeStyle = '#0c0a09';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Seat
  ctx.fillStyle = '#27272a';
  drawRoundedRect(ctx, -7, 4, 14, 20, 5);
  ctx.fill();

  // Chrome handlebars + grips
  ctx.strokeStyle = '#e4e4e7';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(-17, -15);
  ctx.lineTo(17, -15);
  ctx.stroke();
  ctx.strokeStyle = '#18181b';
  ctx.lineWidth = 4.2;
  ctx.beginPath();
  ctx.moveTo(-18, -15);
  ctx.lineTo(-12, -15);
  ctx.moveTo(12, -15);
  ctx.lineTo(18, -15);
  ctx.stroke();

  // Rider legs/jeans gripping bike
  ctx.fillStyle = '#1d4ed8';
  ctx.beginPath();
  ctx.ellipse(-9, 3, 4.5, 10, 0.15, 0, Math.PI * 2);
  ctx.ellipse(9, 3, 4.5, 10, -0.15, 0, Math.PI * 2);
  ctx.fill();

  // Rider arms reaching for handlebars
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-10, -2);
  ctx.lineTo(-14, -14);
  ctx.moveTo(10, -2);
  ctx.lineTo(14, -14);
  ctx.stroke();

  // Rider jacket torso
  ctx.fillStyle = '#334155';
  drawRoundedRect(ctx, -12, -9, 24, 19, 8);
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Subtle amber racing stripe on jacket back
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(-3, -6, 6, 13);

  // Rider helmet (cobalt blue matching cover art)
  ctx.fillStyle = '#2563eb';
  ctx.beginPath();
  ctx.arc(0, -5, 9.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Helmet visor & specular glint
  ctx.fillStyle = '#09090b';
  ctx.beginPath();
  ctx.arc(0, -8.5, 6.8, Math.PI * 1.15, Math.PI * 1.85);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.beginPath();
  ctx.ellipse(-3, -3, 2.2, 4, -0.4, 0, Math.PI * 2);
  ctx.fill();

  // Tail / brake light
  if (p.braking) {
    ctx.fillStyle = '#ff2e2e';
    ctx.shadowColor = '#ef4444';
    ctx.shadowBlur = 14;
    ctx.fillRect(-6, 26, 12, 5);
    ctx.shadowBlur = 0;
  } else {
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(-4, 26, 8, 4);
  }

  // Headlight lens
  ctx.fillStyle = '#fef08a';
  ctx.fillRect(-4.5, -31, 9, 4);

  ctx.restore();
}

function drawWalkingPedestrian(ctx: CanvasRenderingContext2D, ped: Pedestrian, timeSec: number): void {
  ctx.save();
  ctx.translate(ped.x, ped.y);

  const dir = ped.facingDir; // 1 = walking right, -1 = walking left
  const stride = Math.sin(ped.walkPhase) * 5.5;
  const bodyBob = Math.abs(Math.cos(ped.walkPhase)) * 1.1;

  // Determine which vertical shoulder side (-1 = north/upper, +1 = south/lower facing oncoming traffic)
  // For a person walking right (dir=1): their RIGHT shoulder is at +y (south), LEFT shoulder is at -y (north).
  // For a person walking left (dir=-1): their LEFT shoulder is at +y (south), RIGHT shoulder is at -y (north).
  const raisedShoulderY =
    dir === 1
      ? ped.raisedHand === 'right'
        ? 7.5
        : -7.5
      : ped.raisedHand === 'left'
      ? 7.5
      : -7.5;
  const freeShoulderY = -raisedShoulderY;

  // Soft ground shadow (slightly elongated under body)
  ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
  ctx.beginPath();
  ctx.ellipse(2, 4, 11, 13, 0, 0, Math.PI * 2);
  ctx.fill();

  // Striding legs & shoes aligned with horizontal walking direction
  ctx.fillStyle = '#1c1917'; // Shoes peeking beneath stride
  ctx.beginPath();
  ctx.ellipse(stride * 1.15, -3.5, 4.2, 2.4, 0, 0, Math.PI * 2);
  ctx.ellipse(-stride * 1.15, 3.5, 4.2, 2.4, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = ped.pantsColor;
  ctx.beginPath();
  ctx.ellipse(stride * 0.65, -3.5, 4.6, 3.1, 0, 0, Math.PI * 2);
  ctx.ellipse(-stride * 0.65, 3.5, 4.6, 3.1, 0, 0, Math.PI * 2);
  ctx.fill();

  // Free (non-raised) arm swinging naturally along walking direction
  const freeSwing = -stride * 0.65;
  ctx.strokeStyle = ped.shirtColor;
  ctx.lineWidth = 4.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, freeShoulderY * 0.85);
  ctx.lineTo(freeSwing * 0.55, freeShoulderY * 1.18);
  ctx.stroke();

  ctx.strokeStyle = ped.skinTone;
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(freeSwing * 0.5, freeShoulderY * 1.15);
  ctx.lineTo(freeSwing, freeShoulderY * 1.32);
  ctx.stroke();

  // Plastic shopping bag hanging naturally from the free hand
  if (ped.hasBag) {
    ctx.fillStyle = ped.bagColor;
    ctx.beginPath();
    ctx.ellipse(freeSwing + dir * 2, freeShoulderY * 1.55, 4.6, 5.4, dir * 0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // Torso / shoulders oriented naturally perpendicular to walking direction (vertical ellipse)
  ctx.fillStyle = ped.shirtColor;
  ctx.beginPath();
  ctx.ellipse(0, -bodyBob * 0.5, 7.5, 11.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(12, 10, 9, 0.52)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // NATURAL RAISED HAND GESTURE ("Stop / Give Way" palm toward oncoming traffic!)
  // Gentle, natural sway as they walk while holding up their left or right hand
  const gentleSway = Math.sin(timeSec * 4.2 + ped.id) * 1.15;
  // Arm reaches outward toward oncoming traffic (+y) with a natural bent elbow & raised open hand
  const shoulderX = dir * 1.2;
  const shoulderY = raisedShoulderY * 0.88;
  const elbowX = dir * 5.2 + gentleSway * 0.35;
  const elbowY = raisedShoulderY > 0 ? raisedShoulderY + 4.8 : raisedShoulderY + 2.5;
  const wristX = dir * 7.8 + gentleSway * 0.6;
  const wristY = raisedShoulderY > 0 ? raisedShoulderY + 10.5 : raisedShoulderY + 9.2;

  // Subtle shadow on ground beneath the elevated arm/hand
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.2)';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(shoulderX + 2, shoulderY + 3);
  ctx.quadraticCurveTo(elbowX + 2, elbowY + 3, wristX + 2, wristY + 4);
  ctx.stroke();

  // Shirt sleeve on upper arm (shoulder -> mid-upper-arm)
  ctx.strokeStyle = ped.shirtColor;
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(shoulderX, shoulderY);
  ctx.lineTo((shoulderX + elbowX) * 0.55, (shoulderY + elbowY) * 0.55);
  ctx.stroke();

  // Natural skin-toned arm curving smoothly through elbow to raised wrist
  ctx.strokeStyle = ped.skinTone;
  ctx.lineWidth = 3.6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo((shoulderX + elbowX) * 0.5, (shoulderY + elbowY) * 0.5);
  ctx.quadraticCurveTo(elbowX, elbowY, wristX, wristY);
  ctx.stroke();

  // Anatomical open hand / palm raised facing oncoming traffic (subtle fingers + thumb, no cartoon ring!)
  ctx.save();
  ctx.translate(wristX, wristY);
  // Hand angled slightly outward facing approaching traffic
  ctx.rotate(dir * -0.22 + gentleSway * 0.04);

  // Palm base
  ctx.fillStyle = ped.skinTone;
  ctx.strokeStyle = 'rgba(28, 25, 23, 0.45)';
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.ellipse(0, 1.8, 3.1, 2.7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // 4 subtle fingers held upright together in the classic Malaysian "tahan" stop-hand pose
  ctx.strokeStyle = ped.skinTone;
  ctx.lineWidth = 1.45;
  ctx.lineCap = 'round';
  const fingerXs = [-2.0, -0.7, 0.7, 2.0];
  const fingerLens = [4.0, 4.9, 4.8, 3.8];
  for (let f = 0; f < 4; f++) {
    ctx.beginPath();
    ctx.moveTo(fingerXs[f], 2.2);
    ctx.lineTo(fingerXs[f] * 1.06, 2.2 + fingerLens[f]);
    ctx.stroke();
  }
  // Natural thumb tucked slightly out on the inner side
  const thumbSide = -dir;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(thumbSide * 2.2, 1.4);
  ctx.lineTo(thumbSide * 4.4, 3.0);
  ctx.stroke();
  ctx.restore();

  // Head turned slightly toward oncoming traffic (+y) so they glance at the bike as they cross
  ctx.fillStyle = ped.skinTone;
  ctx.beginPath();
  ctx.arc(dir * 1.0, -bodyBob * 0.5, 6.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(12, 10, 9, 0.45)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Hair cap on top/back of head (leaves face slightly visible looking toward oncoming vehicles)
  ctx.fillStyle = '#1c1917';
  ctx.beginPath();
  ctx.arc(dir * 0.4, -1.3 - bodyBob * 0.5, 5.7, Math.PI * 0.92, Math.PI * 2.08);
  ctx.fill();

  // Umbrella held over head during rain (positioned over the free shoulder so raised hand stays visible!)
  if (ped.hasUmbrella) {
    ctx.save();
    ctx.translate(-dir * 1.5, freeShoulderY * 0.35 - 2);
    ctx.fillStyle = ped.umbrellaColor;
    ctx.beginPath();
    ctx.arc(0, 0, 13.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.65)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Umbrella ribs
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
    ctx.lineWidth = 1;
    for (let r = 0; r < 6; r++) {
      const ang = (r / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(ang) * 13.5, Math.sin(ang) * 13.5);
      ctx.stroke();
    }
    ctx.fillStyle = '#e4e4e7';
    ctx.beginPath();
    ctx.arc(0, 0, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

function drawFlyingPedestrian(ctx: CanvasRenderingContext2D, ped: Pedestrian): void {
  // Ground shadow stays on asphalt while pedestrian arcs high into the air!
  ctx.save();
  ctx.translate(ped.x, ped.y);
  const shadowScale = Math.max(0.35, 1 - ped.z * 0.004);
  ctx.fillStyle = `rgba(0, 0, 0, ${0.32 * shadowScale})`;
  ctx.beginPath();
  ctx.ellipse(0, 14, 15 * shadowScale, 9 * shadowScale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Airborne ragdoll body elevated by z and scaled toward camera!
  ctx.save();
  const airScale = 1 + ped.z * 0.011;
  ctx.translate(ped.x, ped.y - ped.z * 0.65);
  ctx.scale(airScale, airScale);
  ctx.rotate(ped.spinAngle);

  // Flailing arms & legs splayed wide
  ctx.strokeStyle = ped.pantsColor;
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-4, 6);
  ctx.lineTo(-13, 18);
  ctx.moveTo(4, 6);
  ctx.lineTo(14, 16);
  ctx.stroke();

  ctx.strokeStyle = ped.skinTone;
  ctx.lineWidth = 4.2;
  ctx.beginPath();
  ctx.moveTo(-8, -2);
  ctx.lineTo(-19, -13);
  ctx.moveTo(8, -2);
  ctx.lineTo(19, -11);
  ctx.stroke();

  // Torso
  ctx.fillStyle = ped.shirtColor;
  drawRoundedRect(ctx, -10, -8, 20, 16, 6);
  ctx.fill();
  ctx.strokeStyle = '#09090b';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Head
  ctx.fillStyle = ped.skinTone;
  ctx.beginPath();
  ctx.arc(0, -12, 6.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1c1917';
  ctx.beginPath();
  ctx.arc(0, -14, 5.5, Math.PI, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawRoadsideProp(ctx: CanvasRenderingContext2D, prop: RoadsideProp): void {
  ctx.save();
  ctx.translate(prop.x, prop.y);
  ctx.scale(prop.scale, prop.scale);

  switch (prop.kind) {
    case 'palm': {
      // Shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
      ctx.beginPath();
      ctx.arc(8, 10, 26, 0, Math.PI * 2);
      ctx.fill();
      // Tropical palm fronds
      const fronds = 7;
      for (let i = 0; i < fronds; i++) {
        const ang = (i / fronds) * Math.PI * 2 + 0.3;
        ctx.save();
        ctx.rotate(ang);
        ctx.fillStyle = i % 2 === 0 ? '#15803d' : '#166534';
        ctx.beginPath();
        ctx.ellipse(16, 0, 18, 6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = '#713f12';
      ctx.beginPath();
      ctx.arc(0, 0, 5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'shophouse': {
      // Malaysian colonial shophouse terracotta roof & kopitiam awning
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(-38, -46, 84, 102);

      ctx.fillStyle = prop.color;
      ctx.fillRect(-42, -50, 84, 100);
      ctx.strokeStyle = '#1c1917';
      ctx.lineWidth = 2;
      ctx.strokeRect(-42, -50, 84, 100);

      // Roof ridge
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, -48);
      ctx.lineTo(0, 48);
      ctx.stroke();

      // Awning toward road
      const awningX = prop.side === 'left' ? 32 : -48;
      ctx.fillStyle = prop.accentColor;
      ctx.fillRect(awningX, -42, 16, 84);
      break;
    }

    case 'stall': {
      // Roadside canopy stall (nasi lemak / burger Ramly)
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fillRect(-20, -22, 46, 50);
      ctx.fillStyle = prop.color;
      ctx.fillRect(-22, -24, 44, 48);
      ctx.fillStyle = prop.accentColor;
      ctx.fillRect(-22, -24, 44, 12);
      ctx.fillRect(-22, 0, 44, 12);
      ctx.strokeStyle = '#18181b';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-22, -24, 44, 48);
      break;
    }

    case 'lamp': {
      const armDir = prop.side === 'left' ? 1 : -1;
      ctx.strokeStyle = '#71717a';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(armDir * 24, 0);
      ctx.stroke();

      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(armDir * 24, 0, 4, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'warehouse': {
      ctx.fillStyle = 'rgba(0,0,0,0.38)';
      ctx.fillRect(-44, -64, 96, 136);
      ctx.fillStyle = '#3f3f46';
      ctx.fillRect(-48, -68, 96, 136);
      ctx.strokeStyle = '#27272a';
      ctx.lineWidth = 2;
      for (let ry = -56; ry <= 56; ry += 16) {
        ctx.beginPath();
        ctx.moveTo(-46, ry);
        ctx.lineTo(46, ry);
        ctx.stroke();
      }
      ctx.fillStyle = prop.accentColor;
      ctx.fillRect(-48, -68, 12, 136);
      break;
    }

    case 'container_stack': {
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.fillRect(-22, -44, 50, 96);
      ctx.fillStyle = prop.color;
      ctx.fillRect(-26, -48, 52, 96);
      ctx.strokeStyle = '#09090b';
      ctx.lineWidth = 1.8;
      ctx.strokeRect(-26, -48, 52, 96);
      ctx.fillStyle = prop.accentColor;
      ctx.fillRect(-6, -40, 12, 80);
      break;
    }

    case 'port_crane': {
      // Iconic Port Klang giant orange-red gantry crane boom extending over the roadside
      const boomDir = prop.side === 'left' ? 1 : -1;
      ctx.fillStyle = '#ea580c';
      ctx.fillRect(-16, -24, 32, 48);
      ctx.strokeStyle = '#7c2d12';
      ctx.lineWidth = 2;
      ctx.strokeRect(-16, -24, 32, 48);

      // Crane truss boom reaching inward
      ctx.strokeStyle = '#fb923c';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(boomDir * 82, -10);
      ctx.moveTo(0, 10);
      ctx.lineTo(boomDir * 82, 10);
      ctx.stroke();

      ctx.lineWidth = 2;
      for (let x = 0; x < 76; x += 16) {
        ctx.beginPath();
        ctx.moveTo(boomDir * x, -10);
        ctx.lineTo(boomDir * (x + 16), 10);
        ctx.stroke();
      }
      break;
    }

    case 'river_pillar': {
      ctx.fillStyle = '#71717a';
      ctx.fillRect(-10, -10, 20, 20);
      ctx.fillStyle = '#e4e4e7';
      ctx.fillRect(-6, -6, 12, 12);
      break;
    }
  }

  ctx.restore();
}

function drawFallenTree(
  ctx: CanvasRenderingContext2D,
  tree: FallenTree,
  floodLevel: number,
  timeSec: number
): void {
  const dir = tree.side === 'left' ? 1 : -1;
  const shake = tree.state === 'cracking' ? Math.sin(timeSec * 52) * 3.5 : 0;

  ctx.save();
  ctx.translate(tree.baseX, tree.y);

  // Telegraph subtle danger zone across the lanes while cracking or mid-fall
  if (tree.state !== 'fallen') {
    const pulse = 0.55 + Math.sin(timeSec * 24) * 0.35;
    const endX = dir * tree.length;
    const endY = tree.tiltY * tree.length;

    ctx.save();
    ctx.strokeStyle = `rgba(251, 191, 36, ${0.42 * pulse})`;
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.moveTo(dir * 16, 0);
    ctx.lineTo(endX, endY);
    ctx.stroke();
    ctx.setLineDash([]);

    // Warning ring where crown will slam down
    ctx.fillStyle = `rgba(239, 68, 68, ${0.18 * pulse})`;
    ctx.beginPath();
    ctx.ellipse(endX, endY, 34, 26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Torn earthy root mound & splintered stump at the roadside verge
  ctx.fillStyle = '#451a03';
  ctx.beginPath();
  ctx.ellipse(-dir * 4, 2, 16, 14, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#78350f';
  ctx.beginPath();
  ctx.arc(0, 0, 9.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#d97706';
  ctx.beginPath();
  ctx.arc(dir * 2, 0, 6, 0, Math.PI * 2);
  ctx.fill();

  // Current projected horizontal trunk length as tree swings down from upright (0) to flat (1)
  const reach = Math.max(8, tree.length * tree.fallProgress);
  const tipX = dir * reach + shake;
  const tipY = tree.tiltY * reach + shake * 0.4;
  const elevation = (1 - tree.fallProgress) * 28; // Higher off ground while falling -> separated shadow

  // Water ripples lapping around the submerged fallen trunk when the road is flooded
  if (tree.state === 'fallen' && floodLevel > 0.16) {
    const ripplePulse = (Math.sin(timeSec * 4.5 + tree.id) + 1) * 0.5;
    ctx.strokeStyle = `rgba(226, 222, 212, ${(0.22 + ripplePulse * 0.14) * floodLevel})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(dir * 26, -12 - ripplePulse * 2);
    ctx.lineTo(tipX - dir * 16, tipY - 12 - ripplePulse * 2);
    ctx.moveTo(dir * 26, 13 + ripplePulse * 2);
    ctx.lineTo(tipX - dir * 16, tipY + 13 + ripplePulse * 2);
    ctx.stroke();
  }

  // Ground shadow beneath the falling/fallen trunk & canopy
  ctx.save();
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.38)';
  ctx.lineWidth = 15;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 5);
  ctx.lineTo(tipX + 6, tipY + 10 + elevation * 0.55);
  ctx.stroke();

  ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
  ctx.beginPath();
  ctx.arc(tipX + 8, tipY + 12 + elevation * 0.65, 28 * tree.scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Curved tropical palm trunk (tapered segments with bark rings)
  const segCount = 10;
  for (let s = 0; s < segCount; s++) {
    const t0 = s / segCount;
    const t1 = (s + 1) / segCount;
    const x0 = tipX * t0;
    const y0 = tipY * t0 - Math.sin(t0 * Math.PI) * 5;
    const x1 = tipX * t1;
    const y1 = tipY * t1 - Math.sin(t1 * Math.PI) * 5;
    const segWidth = (15 - t0 * 5.5) * tree.scale;

    ctx.strokeStyle = s % 2 === 0 ? '#78350f' : '#65320e';
    ctx.lineWidth = segWidth;
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();

    // Subtle dark ring ridge between palm segments
    ctx.strokeStyle = 'rgba(28, 25, 23, 0.45)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x1, y1 - segWidth * 0.48);
    ctx.lineTo(x1, y1 + segWidth * 0.48);
    ctx.stroke();
  }

  // Lush radiating palm crown at the tip (scales up slightly while airborne for 3D topple depth!)
  const crownScale = tree.scale * (1 + (1 - tree.fallProgress) * 0.25);
  ctx.save();
  ctx.translate(tipX, tipY);
  ctx.scale(crownScale, crownScale);
  const windFlutter = Math.sin(timeSec * 8 + tree.id) * 0.08;

  const frondCount = 9;
  for (let f = 0; f < frondCount; f++) {
    const ang = (f / frondCount) * Math.PI * 2 + 0.25 + windFlutter;
    ctx.save();
    ctx.rotate(ang);
    ctx.fillStyle = f % 2 === 0 ? '#15803d' : '#166534';
    ctx.beginPath();
    ctx.ellipse(20, 0, 23, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#14532d';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(38, 0);
    ctx.stroke();
    ctx.restore();
  }

  // Coconuts nestled in the crown center
  ctx.fillStyle = '#713f12';
  ctx.beginPath();
  ctx.arc(-3, -2, 4.5, 0, Math.PI * 2);
  ctx.arc(4, 2, 4.2, 0, Math.PI * 2);
  ctx.arc(-1, 4, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.restore();
}

function drawOverheadGantry(ctx: CanvasRenderingContext2D, g: OverheadGantry): void {
  ctx.save();

  // Shadow cast onto the road slightly lower than the gantry sign
  ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
  ctx.fillRect(ROAD_LEFT - 12, g.y + 34, ROAD_WIDTH + 24, 18);

  // Steel gantry support truss spanning across the entire highway
  ctx.fillStyle = '#52525b';
  ctx.fillRect(ROAD_LEFT - 26, g.y - 6, ROAD_WIDTH + 52, 12);
  ctx.fillStyle = '#27272a';
  ctx.fillRect(ROAD_LEFT - 32, g.y - 16, 14, 32);
  ctx.fillRect(ROAD_RIGHT + 18, g.y - 16, 14, 32);

  // Malaysian highway green directional sign (or festive gold-and-navy Port Klang finish arch!)
  const signW = 340;
  const signH = 54;
  const signX = CANVAS_WIDTH / 2 - signW / 2;
  const signY = g.y - signH / 2;

  ctx.fillStyle = g.isFinish ? '#1e3a8a' : '#047857';
  drawRoundedRect(ctx, signX, signY, signW, signH, 6);
  ctx.fill();

  ctx.strokeStyle = g.isFinish ? '#facc15' : '#f5f5f4';
  ctx.lineWidth = 3;
  drawRoundedRect(ctx, signX + 4, signY + 4, signW - 8, signH - 8, 4);
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 22px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(g.title, CANVAS_WIDTH / 2, signY + 21);

  ctx.fillStyle = g.isFinish ? '#fde047' : '#d1fae5';
  ctx.font = '600 12px "JetBrains Mono", monospace';
  ctx.fillText(`${g.subtitle}  ·  ${g.kmMark}`, CANVAS_WIDTH / 2, signY + 39);

  ctx.restore();
}

function drawParticles(ctx: CanvasRenderingContext2D, particles: Particle[], groundOnly: boolean): void {
  for (const pt of particles) {
    const isGround = pt.shape === 'skid';
    if (groundOnly !== isGround) continue;

    ctx.save();
    ctx.globalAlpha = Math.max(0, pt.alpha * (pt.life / pt.maxLife));
    ctx.translate(pt.x, pt.y);
    ctx.rotate(pt.rotation);
    ctx.fillStyle = pt.color;

    if (pt.shape === 'circle' || pt.shape === 'smoke' || pt.shape === 'splash') {
      ctx.beginPath();
      ctx.arc(0, 0, pt.size, 0, Math.PI * 2);
      ctx.fill();
    } else if (pt.shape === 'shard') {
      ctx.beginPath();
      ctx.moveTo(-pt.size, pt.size * 0.6);
      ctx.lineTo(0, -pt.size);
      ctx.lineTo(pt.size, pt.size * 0.4);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillRect(-pt.size / 2, -pt.size / 2, pt.size, pt.shape === 'skid' ? pt.size * 2.6 : pt.size);
    }

    ctx.restore();
  }
}

function drawFloodUnderlay(ctx: CanvasRenderingContext2D, state: RenderSceneState): void {
  const { floodLevel, rainIntensity } = state;

  ctx.save();
  // Dark wet asphalt absorption when rain starts (wet pavement looks darker & glossier)
  const wetness = Math.min(1, Math.max(floodLevel * 1.4, rainIntensity * 0.8));
  ctx.fillStyle = `rgba(12, 16, 20, ${wetness * 0.28})`;
  ctx.fillRect(ROAD_LEFT, 0, ROAD_WIDTH, CANVAS_HEIGHT);

  // Subtle curb-side muddy runoff channels accumulating along drains first
  if (floodLevel > 0.02) {
    const drainWidth = ROAD_WIDTH * Math.min(0.45, 0.14 + floodLevel * 0.36);
    const drainAlpha = Math.min(0.58, floodLevel * 0.65);

    const leftDrain = ctx.createLinearGradient(ROAD_LEFT, 0, ROAD_LEFT + drainWidth, 0);
    leftDrain.addColorStop(0, `rgba(74, 58, 41, ${drainAlpha})`);
    leftDrain.addColorStop(0.55, `rgba(62, 56, 46, ${drainAlpha * 0.6})`);
    leftDrain.addColorStop(1, 'rgba(62, 56, 46, 0)');
    ctx.fillStyle = leftDrain;
    ctx.fillRect(ROAD_LEFT, 0, drainWidth, CANVAS_HEIGHT);

    const rightDrain = ctx.createLinearGradient(ROAD_RIGHT, 0, ROAD_RIGHT - drainWidth, 0);
    rightDrain.addColorStop(0, `rgba(74, 58, 41, ${drainAlpha})`);
    rightDrain.addColorStop(0.55, `rgba(62, 56, 46, ${drainAlpha * 0.6})`);
    rightDrain.addColorStop(1, 'rgba(62, 56, 46, 0)');
    ctx.fillStyle = rightDrain;
    ctx.fillRect(ROAD_RIGHT - drainWidth, 0, drainWidth, CANVAS_HEIGHT);
  }
  ctx.restore();
}

function drawMurkyFloodSurface(ctx: CanvasRenderingContext2D, state: RenderSceneState): void {
  const { floodLevel, roadOffset, timeSec, rainIntensity, obstacles } = state;

  ctx.save();
  // Clip strictly to the road bed + inner curb lip
  ctx.beginPath();
  ctx.rect(ROAD_LEFT - 4, 0, ROAD_WIDTH + 8, CANVAS_HEIGHT);
  ctx.clip();

  // 1. Murky turbid floodwater veil OVER the road & obstacles (muddy brown-olive Klang flash-flood tint)
  // Deeper & murkier near curbs, turbid silty brown-slate across the middle lanes so submerged obstacles become hard to see!
  const edgeAlpha = Math.min(0.76, 0.14 + floodLevel * 0.64);
  const centerAlpha = Math.min(0.62, Math.max(0, floodLevel - 0.08) * 0.68);

  const crossGrad = ctx.createLinearGradient(ROAD_LEFT, 0, ROAD_RIGHT, 0);
  crossGrad.addColorStop(0, `rgba(78, 62, 44, ${edgeAlpha})`);
  crossGrad.addColorStop(0.18, `rgba(66, 58, 46, ${edgeAlpha * 0.88})`);
  crossGrad.addColorStop(0.5, `rgba(54, 58, 52, ${centerAlpha})`);
  crossGrad.addColorStop(0.82, `rgba(66, 58, 46, ${edgeAlpha * 0.88})`);
  crossGrad.addColorStop(1, `rgba(78, 62, 44, ${edgeAlpha})`);
  ctx.fillStyle = crossGrad;
  ctx.fillRect(ROAD_LEFT - 4, 0, ROAD_WIDTH + 8, CANVAS_HEIGHT);

  // 2. Organic swirling silt / mud plumes scrolling with the water so it feels liquid and turbid
  const plumeStep = 140;
  const plumeOffset = roadOffset % plumeStep;
  for (let y = -plumeStep; y < CANVAS_HEIGHT + plumeStep; y += plumeStep) {
    const py = y + plumeOffset;
    const rowIdx = Math.round((y - roadOffset) / plumeStep);
    const drift = Math.sin(timeSec * 1.4 + rowIdx * 0.9) * 18;

    // Warm muddy silt patch
    ctx.fillStyle = `rgba(92, 74, 52, ${0.14 * floodLevel})`;
    ctx.beginPath();
    ctx.ellipse(ROAD_LEFT + 115 + drift, py + 24, 96, 34, 0.18, 0, Math.PI * 2);
    ctx.ellipse(ROAD_RIGHT - 125 - drift, py + 86, 108, 38, -0.14, 0, Math.PI * 2);
    ctx.fill();

    // Darker deep-water depression eddy
    ctx.fillStyle = `rgba(26, 34, 38, ${0.18 * floodLevel})`;
    ctx.beginPath();
    ctx.ellipse(CANVAS_WIDTH / 2 + drift * 0.8, py + 58, 84, 28, -0.08, 0, Math.PI * 2);
    ctx.fill();
  }

  // 3. Soft overcast sky specular sheen bands across the water surface
  const sheenGrad = ctx.createLinearGradient(ROAD_LEFT, 0, ROAD_RIGHT, 0);
  sheenGrad.addColorStop(0, 'rgba(203, 213, 225, 0)');
  sheenGrad.addColorStop(0.28, `rgba(186, 204, 214, ${0.09 * floodLevel})`);
  sheenGrad.addColorStop(0.5, `rgba(226, 232, 240, ${0.13 * floodLevel})`);
  sheenGrad.addColorStop(0.72, `rgba(186, 204, 214, ${0.08 * floodLevel})`);
  sheenGrad.addColorStop(1, 'rgba(203, 213, 225, 0)');
  ctx.fillStyle = sheenGrad;
  ctx.fillRect(ROAD_LEFT, 0, ROAD_WIDTH, CANVAS_HEIGHT);

  // 4. Subtle turbulent water current ripples (layered dark trough + faint glossy crest)
  const waveStep = 76;
  const waveOffset = roadOffset % waveStep;
  for (let y = -waveStep; y < CANVAS_HEIGHT + waveStep; y += waveStep) {
    const wy = y + waveOffset;
    const sway = Math.sin(timeSec * 2.6 + y * 0.025) * 12;

    // Dark trough line
    ctx.strokeStyle = `rgba(20, 24, 26, ${0.14 * floodLevel})`;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(ROAD_LEFT + 22 + sway, wy + 2);
    ctx.bezierCurveTo(
      ROAD_LEFT + 140,
      wy - 6,
      ROAD_LEFT + 260,
      wy + 8,
      ROAD_LEFT + 340 + sway,
      wy + 1
    );
    ctx.stroke();

    // Soft pale-grey water crest highlight
    ctx.strokeStyle = `rgba(214, 226, 232, ${0.13 * floodLevel})`;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(ROAD_LEFT + 22 + sway, wy);
    ctx.bezierCurveTo(
      ROAD_LEFT + 140,
      wy - 8,
      ROAD_LEFT + 260,
      wy + 6,
      ROAD_LEFT + 340 + sway,
      wy - 1
    );
    ctx.moveTo(ROAD_LEFT + 135 - sway, wy + 38);
    ctx.bezierCurveTo(
      ROAD_LEFT + 235,
      wy + 32,
      ROAD_LEFT + 355,
      wy + 44,
      ROAD_RIGHT - 20 - sway,
      wy + 37
    );
    ctx.stroke();
  }

  // 5. Subtle water-surface disturbance rings right over submerged obstacles (barely hinting something is under the murk!)
  if (floodLevel > 0.35) {
    for (const obs of obstacles) {
      const pulse = (Math.sin(timeSec * 5 + obs.id) + 1) * 0.5;
      ctx.strokeStyle = `rgba(214, 206, 194, ${(0.12 + pulse * 0.08) * floodLevel})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(obs.x, obs.y, obs.width * 0.44 + pulse * 3, obs.height * 0.34 + pulse * 2, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // 6. Floating small leaves & runoff debris drifting in murky curb water
  if (floodLevel > 0.25) {
    const speckStep = 130;
    const speckOffset = (roadOffset * 1.06) % speckStep;
    ctx.fillStyle = `rgba(46, 38, 28, ${0.42 * floodLevel})`;
    for (let y = -speckStep; y < CANVAS_HEIGHT + speckStep; y += speckStep) {
      const sy = y + speckOffset;
      ctx.beginPath();
      ctx.ellipse(ROAD_LEFT + 28 + Math.sin(y) * 14, sy + 14, 4, 2, 0.5, 0, Math.PI * 2);
      ctx.ellipse(ROAD_RIGHT - 34 + Math.cos(y) * 16, sy + 72, 3.5, 1.8, -0.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 7. Realistic expanding double-ring raindrop ripples across the flood surface
  if (rainIntensity > 0.12) {
    const rippleCount = Math.floor(10 + rainIntensity * 18);
    for (let i = 0; i < rippleCount; i++) {
      const phase = timeSec * 2.2 + i * 0.43;
      const cycle = phase % 1;
      const seed = Math.floor(phase);
      const rx = ROAD_LEFT + 18 + ((i * 97 + seed * 53) % (ROAD_WIDTH - 36));
      const ry = ((i * 151 + seed * 89) % (CANVAS_HEIGHT - 36)) + 18;
      const radius = 2.5 + cycle * (11 + floodLevel * 5);
      const fade = (1 - cycle) * (1 - cycle);

      ctx.strokeStyle = `rgba(226, 232, 240, ${fade * 0.34 * rainIntensity})`;
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      ctx.ellipse(rx, ry, radius, radius * 0.62, 0, 0, Math.PI * 2);
      ctx.stroke();

      if (cycle > 0.25) {
        const innerR = (cycle - 0.25) * 9;
        ctx.strokeStyle = `rgba(30, 41, 59, ${fade * 0.22 * rainIntensity})`;
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.ellipse(rx, ry, innerR, innerR * 0.62, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  ctx.restore();
}

function drawPedestrianWaterRipple(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  floodLevel: number,
  phase: number
): void {
  ctx.save();
  const cycle = (phase * 1.8) % 1;
  const r = 9 + cycle * 11;
  ctx.strokeStyle = `rgba(226, 222, 212, ${(1 - cycle) * 0.38 * floodLevel})`;
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.ellipse(x, y + 3, r, r * 0.62, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawWetLightReflection(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  color: string,
  alpha: number,
  ahead: boolean
): void {
  if (alpha <= 0.01) return;
  ctx.save();
  const length = ahead ? 72 : 42;
  const endY = ahead ? y - length : y + length;
  const grad = ctx.createLinearGradient(x, y, x, endY);
  grad.addColorStop(0, color);
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.globalAlpha = alpha;
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(x - width * 0.35, y);
  ctx.lineTo(x + width * 0.35, y);
  ctx.lineTo(x + width * 0.65, endY);
  ctx.lineTo(x - width * 0.65, endY);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawWaterWake(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  spread: number,
  floodLevel: number,
  timeSec: number,
  speedKmh: number
): void {
  ctx.save();
  const speedScale = Math.max(0.55, Math.min(1.35, speedKmh / 62));
  const wakeLen = (30 + floodLevel * 28) * speedScale;
  const flutter = Math.sin(timeSec * 24 + x * 0.1) * 2.2;

  // Inner turbid trough pushed aside by tires
  const wakeGrad = ctx.createLinearGradient(x, y, x, y + wakeLen);
  wakeGrad.addColorStop(0, `rgba(214, 206, 192, ${0.32 * floodLevel})`);
  wakeGrad.addColorStop(0.65, `rgba(186, 198, 204, ${0.14 * floodLevel})`);
  wakeGrad.addColorStop(1, 'rgba(186, 198, 204, 0)');
  ctx.fillStyle = wakeGrad;
  ctx.beginPath();
  ctx.moveTo(x - spread * 0.32, y);
  ctx.lineTo(x + spread * 0.32, y);
  ctx.lineTo(x + spread * 0.92 + flutter, y + wakeLen);
  ctx.lineTo(x - spread * 0.92 - flutter, y + wakeLen);
  ctx.closePath();
  ctx.fill();

  // Foamy V-shaped outer spray crests
  ctx.strokeStyle = `rgba(236, 232, 224, ${0.42 * floodLevel})`;
  ctx.lineWidth = 2.0 + floodLevel * 1.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - spread * 0.34, y);
  ctx.quadraticCurveTo(x - spread * 0.65, y + wakeLen * 0.45, x - spread * 0.94 - flutter, y + wakeLen);
  ctx.moveTo(x + spread * 0.34, y);
  ctx.quadraticCurveTo(x + spread * 0.65, y + wakeLen * 0.45, x + spread * 0.94 + flutter, y + wakeLen);
  ctx.stroke();

  // Secondary subtle trailing ripple chevrons inside the wake
  ctx.strokeStyle = `rgba(226, 232, 240, ${0.22 * floodLevel})`;
  ctx.lineWidth = 1.2;
  for (let k = 1; k <= 2; k++) {
    const frac = k * 0.38;
    const wy = y + wakeLen * frac;
    const hw = spread * (0.3 + frac * 0.42);
    ctx.beginPath();
    ctx.moveTo(x - hw, wy + 5);
    ctx.quadraticCurveTo(x, wy - 3, x + hw, wy + 5);
    ctx.stroke();
  }
  ctx.restore();
}

function drawRainOverlay(ctx: CanvasRenderingContext2D, rainIntensity: number, timeSec: number): void {
  ctx.save();
  const dropCount = Math.floor(45 + rainIntensity * 125);
  const windAngleX = -14 - rainIntensity * 10;
  const dropLen = 22 + rainIntensity * 22;

  ctx.strokeStyle = `rgba(203, 213, 225, ${0.22 + rainIntensity * 0.3})`;
  ctx.lineWidth = 1.2 + rainIntensity * 0.5;
  ctx.beginPath();
  for (let i = 0; i < dropCount; i++) {
    const speed = 980 + (i % 5) * 140 + rainIntensity * 320;
    const x = ((i * 73.13 + timeSec * windAngleX * 14) % (CANVAS_WIDTH + 120) + (CANVAS_WIDTH + 120)) % (CANVAS_WIDTH + 120) - 40;
    const y = ((i * 119.7 + timeSec * speed) % (CANVAS_HEIGHT + 80)) - 40;
    ctx.moveTo(x, y);
    ctx.lineTo(x + windAngleX * 0.55, y + dropLen);
  }
  ctx.stroke();
  ctx.restore();
}

function drawSpeedLines(ctx: CanvasRenderingContext2D, speedKmh: number, timeSec: number): void {
  const intensity = Math.min(1, (speedKmh - 96) / 36);
  ctx.save();
  ctx.strokeStyle = `rgba(255, 255, 255, ${intensity * 0.16})`;
  ctx.lineWidth = 2;

  for (let i = 0; i < 10; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const x = side === 1 ? ROAD_LEFT + 12 + (i * 19) % 44 : ROAD_RIGHT - 12 - (i * 23) % 44;
    const y = ((timeSec * 1400 + i * 173) % (CANVAS_HEIGHT + 160)) - 80;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y + 64 + intensity * 45);
    ctx.stroke();
  }
  ctx.restore();
}

function drawRearWarnings(
  ctx: CanvasRenderingContext2D,
  warnings: { lane: number; kind: 'grab_bike' | 'foodpanda_bike'; urgency: number }[],
  timeSec: number
): void {
  if (warnings.length === 0) return;

  const blink = 0.65 + Math.sin(timeSec * 24) * 0.35;
  for (const w of warnings) {
    const cx = getLaneCenterX(w.lane);
    const y = CANVAS_HEIGHT - 36;
    const color = w.kind === 'grab_bike' ? '#00b14f' : '#e11d74';
    const label = w.kind === 'grab_bike' ? 'GRAB' : 'PANDA';

    ctx.save();
    ctx.globalAlpha = blink;
    ctx.translate(cx, y);

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, -18);
    ctx.lineTo(16, 4);
    ctx.lineTo(-16, 4);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 12px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${label} FAST`, 0, 19);
    ctx.restore();
  }
}

function drawCallouts(ctx: CanvasRenderingContext2D, callouts: FloatingCallout[]): void {
  for (const c of callouts) {
    const ratio = c.life / c.maxLife;
    ctx.save();
    ctx.globalAlpha = Math.min(1, ratio * 1.6);
    ctx.translate(c.x, c.y);
    ctx.scale(c.scale, c.scale);

    ctx.font = '800 22px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(9, 9, 11, 0.9)';
    ctx.strokeText(c.text, 0, 0);
    ctx.fillStyle = c.color;
    ctx.fillText(c.text, 0, 0);
    ctx.restore();
  }
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}
