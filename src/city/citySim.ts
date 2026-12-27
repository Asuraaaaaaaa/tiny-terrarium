import { getRealtimeHours } from '../world/mapGen';
import type { SeasonType, TimeMode, WeatherType } from '../world/types';
import { TONGZHOU_CONFIG } from './tongzhouConfig';
import type {
  CityCanalBoat,
  CityDistrictConfig,
  CityDistrictId,
  CityMetroTrain,
  CityPedestrian,
  CityVehicle,
  CityWorldState,
} from './cityTypes';

export const CITY_DISTRICTS: Record<CityDistrictId, CityDistrictConfig> = {
  beijing_tongzhou: TONGZHOU_CONFIG,
};

export function createCityWorld(
  districtId: CityDistrictId = 'beijing_tongzhou',
  timeMode: TimeMode = 'realtime',
): CityWorldState {
  const cfg = CITY_DISTRICTS[districtId];
  const carColors = ['#f5f7fa', '#2f3842', '#3a75b5', '#c94138', '#469e72', '#d7dce2', '#d9a441'];

  const vehicles: CityVehicle[] = [];
  let vid = 0;
  for (const road of cfg.roads) {
    const count = road.lanes === 4 ? 4 : 2;
    for (let i = 0; i < count; i++) {
      const dir: 1 | -1 = i % 2 === 0 ? 1 : -1;
      const laneOffset = dir === 1 ? 0.32 : -0.32;
      const isBus = i === 0 && road.lanes === 4;
      const isAmbulance = vid === 5;
      vehicles.push({
        id: `car_${vid++}`,
        kind: isAmbulance ? 'ambulance' : isBus ? 'bus' : i % 3 === 0 ? 'ev' : 'sedan',
        axis: road.axis,
        lanePos: road.coord + laneOffset,
        pos: road.start + ((i + 0.5) / count) * (road.end - road.start),
        dir,
        speed: isBus ? 1.55 : isAmbulance ? 2.45 : 1.9 + (vid % 4) * 0.25,
        color: isAmbulance ? '#ffffff' : isBus ? '#2b73b8' : carColors[vid % carColors.length],
      });
    }
  }

  const metroTrains: CityMetroTrain[] = [
    {
      id: 'batong_eastbound',
      y: cfg.metroLineY - 0.16,
      x: 4.5,
      dir: 1,
      speed: 3.4,
      dwellTimer: 0,
      stationStopX: cfg.metroStationX,
      stoppedOnce: false,
    },
    {
      id: 'batong_westbound',
      y: cfg.metroLineY + 0.18,
      x: 20.5,
      dir: -1,
      speed: 3.4,
      dwellTimer: 0,
      stationStopX: cfg.metroStationX,
      stoppedOnce: false,
    },
  ];

  const boats: CityCanalBoat[] = [
    { id: 'boat_canal_1', t: 0.22, dir: 1, speed: 0.022, name: '大运河观光1号' },
    { id: 'boat_canal_2', t: 0.72, dir: -1, speed: 0.019, name: '副中心画舫号' },
  ];

  const pedColors = ['#3c5a7a', '#c95c48', '#e2b154', '#507c64', '#4d4f5c', '#8e6299', '#d87a86'];
  const pedestrians: CityPedestrian[] = [];
  for (let i = 0; i < 24; i++) {
    const anchor = cfg.landmarks[i % cfg.landmarks.length];
    const gx = Math.max(1.5, Math.min(cfg.gridSize - 1.5, anchor.gx + (Math.random() - 0.5) * 3.4));
    const gy = Math.max(1.5, Math.min(cfg.gridSize - 1.5, anchor.gy + (Math.random() - 0.5) * 3.4));
    pedestrians.push({
      id: `ped_${i}`,
      gx,
      gy,
      targetGx: gx,
      targetGy: gy,
      speed: 0.55 + (i % 4) * 0.14,
      coatColor: pedColors[i % pedColors.length],
      phase: Math.random() * Math.PI * 2,
    });
  }

  return {
    districtId: cfg.id,
    cityName: cfg.cityName,
    districtName: cfg.districtName,
    emblem: cfg.emblem,
    motto: cfg.motto,
    gridSize: cfg.gridSize,
    timeMode,
    timeOfDay: timeMode === 'realtime' ? getRealtimeHours() : 15.6,
    season: 'autumn',
    weather: 'clear',
    elapsed: 0,
    trafficPhase: 0,
    metroLineY: cfg.metroLineY,
    metroStationX: cfg.metroStationX,
    roads: cfg.roads,
    bridgesY: cfg.bridgesY,
    landmarks: cfg.landmarks.map((l) => ({ ...l })),
    trees: cfg.trees,
    vehicles,
    metroTrains,
    boats,
    pedestrians,
    sparks: [],
    selectedLandmarkId: null,
    bulletinIndex: 0,
    bulletinTimer: 0,
    currentBulletin: cfg.bulletins[0],
    visitorFlow: 86,
    airQualityText: '优 · 北京蓝',
  };
}

export function getTrafficSignal(state: CityWorldState): { ew: 'green' | 'yellow' | 'red'; ns: 'green' | 'yellow' | 'red' } {
  const p = state.trafficPhase % 24;
  if (p < 10.5) return { ew: 'green', ns: 'red' };
  if (p < 12) return { ew: 'yellow', ns: 'red' };
  if (p < 22.5) return { ew: 'red', ns: 'green' };
  return { ew: 'red', ns: 'yellow' };
}

export function stepCityWorld(state: CityWorldState, dtRaw: number, speedMult = 1): void {
  const dt = Math.min(0.08, Math.max(0, dtRaw)) * speedMult;
  state.elapsed += dt;
  state.trafficPhase = (state.trafficPhase + dt) % 24;

  if (state.timeMode === 'realtime') {
    state.timeOfDay = getRealtimeHours();
  } else {
    state.timeOfDay = (state.timeOfDay + dt * 0.24) % 24;
  }

  const sig = getTrafficSignal(state);
  const crossX = [6.2, 18.8];
  const crossY = [9.5, 17.0];

  // 1. Update vehicles with realistic intersection traffic light stops!
  for (const v of state.vehicles) {
    const myLight = v.axis === 'x' ? sig.ew : sig.ns;
    const stops = v.axis === 'x' ? crossX : crossY;
    let shouldStop = false;
    if (myLight !== 'green') {
      for (const sCoord of stops) {
        const stopLine = sCoord - v.dir * 1.05;
        const dist = (stopLine - v.pos) * v.dir;
        if (dist >= 0 && dist < 1.15) {
          shouldStop = true;
          break;
        }
      }
    }
    if (!shouldStop) {
      v.pos += v.dir * v.speed * dt;
      if (v.pos > state.gridSize - 0.8) v.pos = 1.0;
      if (v.pos < 0.8) v.pos = state.gridSize - 1.0;
    }
  }

  // 2. Update Beijing Subway Batong Line elevated trains with smooth station stops
  for (const train of state.metroTrains) {
    if (train.dwellTimer > 0) {
      train.dwellTimer = Math.max(0, train.dwellTimer - dt);
      continue;
    }
    const distToStation = (train.stationStopX - train.x) * train.dir;
    if (!train.stoppedOnce && distToStation >= 0 && distToStation < 0.35) {
      train.x = train.stationStopX;
      train.dwellTimer = 3.6;
      train.stoppedOnce = true;
      continue;
    }
    const slowFactor = !train.stoppedOnce && distToStation > 0 && distToStation < 2.2 ? 0.45 : 1;
    train.x += train.dir * train.speed * slowFactor * dt;
    if (train.x > state.gridSize + 2.5) {
      train.x = -2.5;
      train.stoppedOnce = false;
    } else if (train.x < -2.5) {
      train.x = state.gridSize + 2.5;
      train.stoppedOnce = false;
    }
  }

  // 3. Update Grand Canal sightseeing boats
  for (const boat of state.boats) {
    boat.t += boat.dir * boat.speed * dt;
    if (boat.t > 0.94) {
      boat.t = 0.94;
      boat.dir = -1;
    } else if (boat.t < 0.06) {
      boat.t = 0.06;
      boat.dir = 1;
    }
  }

  // 4. Update strolling/jogging city pedestrians
  for (const p of state.pedestrians) {
    p.phase += dt * 4.2;
    const dx = p.targetGx - p.gx;
    const dy = p.targetGy - p.gy;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.25) {
      const lm = state.landmarks[Math.floor(Math.random() * state.landmarks.length)];
      p.targetGx = Math.max(1.4, Math.min(state.gridSize - 1.4, lm.gx + (Math.random() - 0.5) * 4.2));
      p.targetGy = Math.max(1.4, Math.min(state.gridSize - 1.4, lm.gy + (Math.random() - 0.5) * 4.2));
    } else {
      p.gx += (dx / dist) * p.speed * dt;
      p.gy += (dy / dist) * p.speed * dt;
    }
  }

  // 5. Evening Universal Beijing Resort castle fireworks & sparkles (19:30–22:30)
  const h = ((state.timeOfDay % 24) + 24) % 24;
  if ((h >= 19.5 && h <= 22.5) && Math.random() < dt * 0.7) {
    const resort = state.landmarks.find((l) => l.id === 'universal_resort');
    if (resort) {
      const palette = ['#ffd86b', '#7be3ff', '#ff85b3', '#fff5cc', '#b894ff'];
      const col = palette[Math.floor(Math.random() * palette.length)];
      for (let i = 0; i < 14; i++) {
        const ang = (i / 14) * Math.PI * 2;
        const spd = 0.9 + Math.random() * 1.1;
        state.sparks.push({
          x: resort.gx + (Math.random() - 0.5) * 0.6,
          y: resort.gy - 0.4,
          z: 3.6 + Math.random() * 1.2,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd * 0.6,
          vz: 0.8 + Math.random() * 1.2,
          life: 1.3,
          maxLife: 1.3,
          color: col,
        });
      }
    }
  }
  for (let i = state.sparks.length - 1; i >= 0; i--) {
    const sp = state.sparks[i];
    sp.life -= dt;
    if (sp.life <= 0) {
      state.sparks.splice(i, 1);
      continue;
    }
    sp.x += sp.vx * dt;
    sp.y += sp.vy * dt;
    sp.z += sp.vz * dt;
    sp.vz -= 2.2 * dt;
  }

  // 6. Rotate authentic Tongzhou city bulletins
  state.bulletinTimer += dt;
  if (state.bulletinTimer >= 12) {
    state.bulletinTimer = 0;
    const cfg = CITY_DISTRICTS[state.districtId];
    state.bulletinIndex = (state.bulletinIndex + 1) % cfg.bulletins.length;
    state.currentBulletin = cfg.bulletins[state.bulletinIndex];
    const peak = (h >= 7.5 && h <= 9.5) || (h >= 17.5 && h <= 20.5);
    state.visitorFlow = peak ? 92 + Math.floor(Math.random() * 7) : h < 6 ? 28 : 74 + Math.floor(Math.random() * 14);
  }
}

export function setCitySeason(state: CityWorldState, season: SeasonType): void {
  state.season = season;
}

export function setCityWeather(state: CityWorldState, weather: WeatherType): void {
  state.weather = weather;
  state.airQualityText = weather === 'rain' ? '优 · 细雨润运河' : weather === 'blizzard' ? '优 · 京城瑞雪' : '优 · 北京蓝';
}
