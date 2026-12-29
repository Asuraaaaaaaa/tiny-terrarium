import { Compass, Expand, Map, Minus, Monitor, Pause, Play, Plus, Sailboat, X } from 'lucide-react';
import { bond, relationshipName, type Route } from '../world/relations';
import type { RealmTribeSummary } from '../world/realm';
import type { Archipelago } from '../render/archipelago';
import type { SeaCamera } from '../render/seaCamera';
import './sea.css';

interface SeaHudProps {
  tribes: RealmTribeSummary[];
  active: string;
  selected: string;
  routes?: Route[];
  camera: SeaCamera;
  painter: Archipelago;
  paused: boolean;
  cruise: boolean;
  onSelect: (id: string) => void;
  onCruise: (enabled: boolean) => void;
  onPause: () => void;
  onPin: () => void;
  onExit: () => void;
  onMap: () => void;
}

export function SeaHud({ tribes, active, selected, routes, camera, painter, paused, cruise,
  onSelect, onCruise, onPause, onPin, onExit, onMap }: SeaHudProps) {
  const town = tribes.find(t => t.id === selected) ?? tribes.find(t => t.id === active);
  if (!town) return null;
  const route = bond({ routes }, active, town.id);
  const move = (factor: number) => {
    onCruise(false);
    if (factor) camera.zoomBy(factor);
    else camera.overview();
  };
  return (
    <div className="sea-hud">
      {tribes.map(t => (
        <button key={t.id} type="button" className="sea-label" data-island={t.id}
          ref={node => { painter.label(t.id, node); }}
          aria-pressed={town.id === t.id} onClick={() => onSelect(t.id)}
          onDoubleClick={() => camera.enter(t.id)} title={t.motto + ' · 双击进入'}>
          <span>{t.emblem}</span>{t.name.replace(/部落$/, '')}
        </button>
      ))}
      <div className="sea-bar sea-heading">
        <Compass size={19}/><strong>群岛全景</strong>
        <span>{tribes.length} 个部落 · {tribes.reduce((n, t) => n + t.villagerCount, 0)} 人</span>
        <button onClick={onMap}><Map size={15}/>部落往来</button>
      </div>
      <div className="sea-bar sea-actions">
        <button onClick={onPause} title={paused ? '继续时间' : '暂停时间'}>{paused ? <Play size={15}/> : <Pause size={15}/>}</button>
        <button onClick={() => onCruise(!cruise)} aria-pressed={cruise}><Sailboat size={15}/>{cruise ? '停止巡游' : '巡游'}</button>
        <button onClick={onPin} title="保留当前群岛取景或巡游，返回桌面"><Monitor size={15}/>设为壁纸</button>
        <button onClick={onExit} title="返回壁纸 (Esc)" aria-label="返回壁纸"><X size={17}/></button>
      </div>
      <div className="sea-bar sea-zoom">
        <button onClick={() => move(1.32)} aria-label="放大"><Plus size={17}/></button>
        <button onClick={() => move(1/1.32)} aria-label="缩小"><Minus size={17}/></button>
        <button onClick={() => move(0)} title="全景复位" aria-label="全景复位"><Expand size={16}/></button>
      </div>
      <div className="sea-dock">
        <div className="sea-bar sea-info">
          <span className="sea-emblem">{town.emblem}</span>
          <div>
            <strong>{town.name}</strong>
            <small>{town.id === active ? '当前部落' : relationshipName(route)}</small>
            <div>时代 {town.era}　·　第 {town.dayCount} 天　·　{town.villagerCount} 人　{town.petCount} 宠</div>
          </div>
          <button className="sea-land" onClick={() => { onCruise(false); camera.enter(town.id); }}>进入部落</button>
        </div>
        <div className="sea-hint">拖动平移　·　滚轮缩放　·　单击查看　·　双击进入</div>
      </div>
    </div>
  );
}
