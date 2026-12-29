import { DEFAULT_STAY } from '../world/seaViews';
import { townStage } from '../world/society';
import { populationCap, tribeSizes } from '../world/tribeSize';
import { incidentLabel } from '../world/hazards';
import { miracleMenu } from '../world/miracles';
import { ERA_METADATA, SEASON_LABEL, type WallpaperQuality, type WorldState } from '../world/types';
import type { RealmState } from '../world/realm';
import { cadence, qualities } from './cadence';

interface MenuContext {
  guest: boolean;
  protectedSave: boolean;
  paused: boolean;
  muted: boolean;
  lowPower: boolean;
  onBattery: boolean;
}

// Keep this payload in sync with macos/TerrariumMenu.swift. Never send worldJson
// or the full resident list just to refresh the menu.
export function menuSnapshot(w: WorldState, realm: RealmState, ctx: MenuContext) {
  const { guest, protectedSave, paused, muted, lowPower, onBattery } = ctx;
  const population = w.villagers.length;
  const view = !guest ? realm.seaView : undefined;
  const saved = !guest && !protectedSave ? realm.seaBookmarks ?? [] : [];
  return {
    summary: `${w.tribeName} · ${SEASON_LABEL[w.season]} · 时代 ${w.era} · ${population} 人` + (w.crisis.active ? ' · ' + incidentLabel(w) : ''),
    miracles: miracleMenu(w),
    civilization: `时代 ${w.era} ${ERA_METADATA[w.era].name} · ${townStage(w.society.rating)} ${w.society.rating}`,
    activeTribeId: realm.activeTribeId,
    populationCap: populationCap(w),
    tribeSizes,
    tribes: realm.tribes.map(t => ({
      id: t.id, name: t.name, era: !guest && t.id === w.tribeId ? w.era : t.era,
    })),
    biome: w.biome,
    archStyle: w.archStyle,
    season: w.season,
    autoSeason: w.autoSeason,
    timeMode: w.timeMode,
    lifePace: w.lifePace,
    wallpaperQuality: w.wallpaperQuality,
    wallpaperFraming: !guest && realm.seaView ? 'sea' : w.wallpaperFraming ?? 'overview',
    seaStay: realm.seaStay ?? DEFAULT_STAY,
    seaPaused: !!view?.leg && !view.cruise,
    seaFocus: view?.focus,
    seaBookmarks: saved.map(({ id, name, shot }) => ({ id, name,
      checked: !!view && !view.cruise && !view.focus && !view.leg &&
        view.x === shot.x && view.y === shot.y && view.zoom === shot.zoom,
    })),
    hasCustomCamera: Boolean(w.customWallpaperCamera),
    wallpaperCruise: !guest && realm.seaView ? realm.seaView.cruise : w.wallpaperCruise,
    syncRealWeather: w.syncRealWeather,
    power: lowPower ? '系统低电量' : onBattery ? '电池供电' : '外接电源',
    qualities: (Object.keys(qualities) as WallpaperQuality[]).map(id => {
      const { idle, fps } = cadence('wallpaper', lowPower, onBattery, id);
      return { id, label: qualities[id].label, idle, moving: fps };
    }),
    guest, protectedSave, paused, muted,
    focusSeconds: w.pomodoro.active ? w.pomodoro.remainingSec : 0,
  };
}
