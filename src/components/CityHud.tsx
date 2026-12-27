import {
  Building2,
  Clock,
  CloudRain,
  FastForward,
  MapPin,
  Maximize2,
  Monitor,
  Pause,
  Play,
  Sparkles,
  Sun,
  TrainFront,
  Trees,
  X,
} from 'lucide-react';
import type { CityLandmark, CityWorldState, UniverseMode } from '../city/cityTypes';
import { formatClock } from '../world/mapGen';
import { SEASON_LABEL } from '../world/types';

interface CityHudProps {
  city: CityWorldState;
  paused: boolean;
  speed: 1 | 2 | 4;
  cinemaTour: boolean;
  isNativeShell: boolean;
  selectedLandmark: CityLandmark | null;
  onSwitchUniverse: (u: UniverseMode) => void;
  onCycleSeason: () => void;
  onToggleWeather: () => void;
  onToggleTimeMode: () => void;
  onTogglePause: () => void;
  onCycleSpeed: () => void;
  onToggleCinemaTour: () => void;
  onResetCamera: () => void;
  onFocusLandmark: (lm: CityLandmark) => void;
  onCloseLandmark: () => void;
  onEnterWallpaperMode: () => void;
}

const FEATURED_ORDER = [
  'universal_resort',
  'wanli_outlets',
  'taiyiyuan_east',
  'randeng_pagoda',
  'beijing_library',
  'canal_museum',
  'art_center',
  'canal_cbd',
  'batong_station',
];

export function CityHud({
  city,
  paused,
  speed,
  cinemaTour,
  isNativeShell,
  selectedLandmark,
  onSwitchUniverse,
  onCycleSeason,
  onToggleWeather,
  onToggleTimeMode,
  onTogglePause,
  onCycleSpeed,
  onToggleCinemaTour,
  onResetCamera,
  onFocusLandmark,
  onCloseLandmark,
  onEnterWallpaperMode,
}: CityHudProps) {
  const featured = FEATURED_ORDER.map((id) => city.landmarks.find((l) => l.id === id)).filter(
    (x): x is CityLandmark => Boolean(x),
  );

  return (
    <>
      <div className="top-bar">
        <div className="glass-pill">
          <div className="universe-switch">
            <button
              type="button"
              className="universe-seg"
              onClick={() => onSwitchUniverse('fantasy')}
              title="切换回 5 个手绘奇幻微缩部落"
            >
              <Trees size={12} />
              奇幻微境
            </button>
            <button type="button" className="universe-seg active">
              <Building2 size={12} />
              现实城邦
            </button>
          </div>
          <span className="stat-divider" />
          <span className="era-pill">
            {city.emblem} {city.cityName} · {city.districtName}
          </span>
          <button type="button" className="icon-btn season-btn" onClick={onCycleSeason} title="切换北京四季">
            {SEASON_LABEL[city.season]}
          </button>
          <span className="stat-chip">
            <Sun size={13} color="#e5b567" />
            <strong>{formatClock(city.timeOfDay)}</strong>
          </span>
          <span className="stat-chip muted">
            <TrainFront size={13} color="#e06658" />
            八通线准点
          </span>
          <span className="stat-chip muted">客流 {city.visitorFlow}% · {city.airQualityText}</span>
        </div>

        <div className="glass-pill">
          <button
            type="button"
            className={`icon-btn ${city.weather !== 'clear' ? 'active' : ''}`}
            onClick={onToggleWeather}
            title="切换晴天 / 细雨 / 瑞雪"
          >
            <CloudRain size={13} />
            {city.weather === 'clear' ? '晴' : city.weather === 'rain' ? '雨' : '雪'}
          </button>
          <button
            type="button"
            className={`icon-btn ${city.timeMode === 'realtime' ? 'active' : ''}`}
            onClick={onToggleTimeMode}
            title="同步北京现实时间 / 加速昼夜光影"
          >
            <Clock size={13} />
            {city.timeMode === 'realtime' ? '北京实时' : '昼夜循环'}
          </button>
          <button type="button" className="icon-btn" onClick={onTogglePause} title="暂停 / 继续 (Space)">
            {paused ? <Play size={13} /> : <Pause size={13} />}
          </button>
          <button type="button" className={`icon-btn ${speed > 1 ? 'active' : ''}`} onClick={onCycleSpeed}>
            <FastForward size={13} />
            {speed}x
          </button>
          <button
            type="button"
            className={`icon-btn ${cinemaTour ? 'active' : ''}`}
            onClick={onToggleCinemaTour}
            title="纯享电影巡游（按 C / Esc 退出）"
          >
            <Sparkles size={13} />
            巡游
          </button>
          <button type="button" className="icon-btn" onClick={onResetCamera} title="复位通州全景沙盘">
            <Maximize2 size={13} />
          </button>
        </div>
      </div>

      {/* Always-visible top-right wallpaper exit button */}
      <button
        type="button"
        className="pinned-wallpaper-exit"
        onClick={onEnterWallpaperMode}
        title="切回纯净桌面壁纸 (Esc / ⌥⇧T)"
      >
        <Monitor size={14} />
        <span>{isNativeShell ? '回壁纸' : '壁纸模式'}</span>
      </button>

      {/* Landmark detail card on right */}
      {selectedLandmark && (
        <div className="inspector-stack">
          <div className="panel-card">
            <div className="panel-header">
              <div className="panel-title">{selectedLandmark.name}</div>
              <button type="button" className="icon-btn" onClick={onCloseLandmark} aria-label="关闭地标卡">
                <X size={13} />
              </button>
            </div>
            <div className="meta-line" style={{ color: '#f3d48c', marginBottom: 6 }}>
              {selectedLandmark.subtitle}
            </div>
            <div className="meta-line" style={{ lineHeight: 1.55 }}>
              {selectedLandmark.description}
            </div>
            <div className="city-status-chip">
              <MapPin size={12} />
              <span>{selectedLandmark.statusTag}</span>
            </div>
          </div>
        </div>
      )}

      {/* Bottom real-world Tongzhou landmark quick-jump dock + live bulletin */}
      <div className="bottom-dock-wrap">
        <div className="news-ticker-pill" style={{ cursor: 'default' }}>
          <span>{city.currentBulletin}</span>
        </div>
        <div className="tool-dock city-landmark-dock">
          {featured.map((lm) => (
            <button
              key={lm.id}
              type="button"
              className={`tool-btn city-jump-btn ${selectedLandmark?.id === lm.id ? 'active' : ''}`}
              onClick={() => onFocusLandmark(lm)}
            >
              <span className="tool-btn-label">{lm.name.replace('北京', '').replace(' · ', ' ')}</span>
            </button>
          ))}
        </div>
      </div>
    </>
  );
}
