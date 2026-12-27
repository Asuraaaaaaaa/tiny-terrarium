import type { SeasonType, TimeMode, WeatherType } from '../world/types';

export type UniverseMode = 'fantasy' | 'city';
export type CityDistrictId = 'beijing_tongzhou';

export type CitySpriteKey =
  | 'universal_resort'
  | 'wanli_outlets'
  | 'taiyiyuan_east'
  | 'randeng_pagoda'
  | 'beijing_library'
  | 'canal_museum'
  | 'art_center'
  | 'canal_cbd'
  | 'modern_apartment'
  | 'beijing_siheyuan'
  | 'batong_station'
  | 'beijing_ginkgo_trees';

export interface CityLandmark {
  id: string;
  name: string;
  subtitle: string;
  category: 'resort' | 'mall' | 'hospital' | 'heritage' | 'culture' | 'cbd' | 'residential' | 'transit';
  sprite: CitySpriteKey;
  gx: number;
  gy: number;
  /** Projected sprite width in isometric world units (at zoom = 1) */
  width: number;
  description: string;
  statusTag: string;
  lightColor: 'warm' | 'cool' | 'neon';
  lightRadius: number;
}

export interface CityTree {
  gx: number;
  gy: number;
  scale: number;
  flip: boolean;
  seed: number;
}

export interface CityVehicle {
  id: string;
  kind: 'sedan' | 'ev' | 'bus' | 'ambulance';
  axis: 'x' | 'y';
  lanePos: number; // fixed coordinate on perpendicular axis
  pos: number;     // coordinate along travel axis
  dir: 1 | -1;
  speed: number;
  color: string;
}

export interface CityMetroTrain {
  id: string;
  y: number;
  x: number;
  dir: 1 | -1;
  speed: number;
  dwellTimer: number;
  stationStopX: number;
  stoppedOnce: boolean;
}

export interface CityCanalBoat {
  id: string;
  t: number; // 0..1 along canal spline
  dir: 1 | -1;
  speed: number;
  name: string;
}

export interface CityPedestrian {
  id: string;
  gx: number;
  gy: number;
  targetGx: number;
  targetGy: number;
  speed: number;
  coatColor: string;
  phase: number;
}

export interface CityFireworkSpark {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  color: string;
}

export interface CityRoadLine {
  axis: 'x' | 'y';
  coord: number;
  start: number;
  end: number;
  lanes: 2 | 4;
  label?: string;
}

export interface CityDistrictConfig {
  id: CityDistrictId;
  cityName: string;
  districtName: string;
  emblem: string;
  motto: string;
  gridSize: number;
  roads: CityRoadLine[];
  metroLineY: number;
  metroStationX: number;
  canalCenterX: (y: number) => number;
  canalHalfWidth: number;
  bridgesY: number[];
  landmarks: CityLandmark[];
  trees: CityTree[];
  bulletins: string[];
}

export interface CityWorldState {
  districtId: CityDistrictId;
  cityName: string;
  districtName: string;
  emblem: string;
  motto: string;
  gridSize: number;
  timeMode: TimeMode;
  timeOfDay: number;
  season: SeasonType;
  weather: WeatherType;
  elapsed: number;
  trafficPhase: number; // 0..24s cycle: <11 EW green, 11..12 yellow, 12..23 NS green, 23..24 yellow
  metroLineY: number;
  metroStationX: number;
  roads: CityRoadLine[];
  bridgesY: number[];
  landmarks: CityLandmark[];
  trees: CityTree[];
  vehicles: CityVehicle[];
  metroTrains: CityMetroTrain[];
  boats: CityCanalBoat[];
  pedestrians: CityPedestrian[];
  sparks: CityFireworkSpark[];
  selectedLandmarkId: string | null;
  bulletinIndex: number;
  bulletinTimer: number;
  currentBulletin: string;
  visitorFlow: number;
  airQualityText: string;
}
