import { voyageTitle, type Voyage } from '../world/voyages';
import { useEffect, useRef, useState } from 'react';
import {
  Camera, ChevronLeft, ChevronRight, Compass, Expand, Map, Minus, Monitor,
  Pause, Play, Plus, Sailboat, Trash2, X,
} from 'lucide-react';
import { bond, relationshipName, type Route } from '../world/relations';
import type { RealmTribeSummary } from '../world/realm';
import { BOOKMARK_LIMIT, STAYS, type SeaBookmark, type SeaStay } from '../world/seaViews';
import type { Archipelago } from '../render/archipelago';
import type { SeaCamera } from '../render/seaCamera';
import './sea.css';

interface SeaHudProps {
  tribes: RealmTribeSummary[];
  active: string;
  selected: string;
  routes?: Route[];
  voyages?: Voyage[];
  camera: SeaCamera;
  painter: Archipelago;
  paused: boolean;
  stay: SeaStay;
  onStay: (seconds: SeaStay) => void;
  bookmarks: SeaBookmark[];
  onBookmarks: (action: 'add' | 'remove', value: string) => boolean;
  onChange: (id?: string) => void;
  onPause: () => void;
  onPin: () => void;
  onExit: () => void;
  onMap: () => void;
}

export function SeaHud({ tribes, active, selected, routes, voyages, camera, painter, paused,
  stay, onStay, bookmarks, onBookmarks, onChange, onPause, onPin, onExit, onMap }: SeaHudProps) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [removing, setRemoving] = useState('');
  const [error, setError] = useState('');
  const shelf = useRef<HTMLDivElement>(null);
  const town = tribes.find(t => t.id === selected) ?? tribes.find(t => t.id === active) ?? tribes[0];

  function focus(id: string, kind: 'island' | 'town') {
    camera.focus(id, kind);
    onChange(id);
  }

  function hop(direction: number) {
    const index = (tribes.indexOf(town) + direction + tribes.length) % tribes.length;
    focus(tribes[index].id, camera.focusKind ?? 'island');
  }

  function toggleTour() {
    if (camera.cruise) camera.pauseTour();
    else camera.tour(town.id);
    onChange(camera.destination);
  }

  function move(factor: number) {
    if (factor) camera.zoomBy(factor);
    else camera.overview();
    onChange();
  }

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || !town) return;
      if (open && e.key === 'Escape') {
        setOpen(false);
      } else {
        if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
        switch (e.key.toLowerCase()) {
          case '[': hop(-1); break;
          case ']': hop(1); break;
          case 'c': if (!e.repeat) toggleTour(); break;
          case '0': move(0); break;
          case '+': case '=': move(1.32); break;
          case '-': move(1 / 1.32); break;
          default: return;
        }
      }
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    const outside = (e: PointerEvent) => {
      if (!shelf.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('keydown', key, true);
    if (open) window.addEventListener('pointerdown', outside, true);
    return () => {
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('pointerdown', outside, true);
    };
  });

  if (!town) return null;
  const route = bond({ routes }, active, town.id);
  const ship = voyages?.find(v => v.id === camera.following);
  const tourLabel = camera.cruise ? '暂停巡游' : camera.canResume ? '继续巡游' : '巡游';
  const fallback = () => {
    const here = tribes.find(t => t.id === camera.nearest()?.id);
    const zoom = camera.snapshot().zoom;
    const base = zoom < 1.2 ? '群岛全景' : here?.name.replace(/部落$/, '') ?? '群岛';
    const label = camera.focusKind === 'town' ? base + '街景' : base;
    let candidate = label;
    for (let n = 2; bookmarks.some(b => b.name === candidate); n++) candidate = label + ' ' + n;
    return candidate;
  };
  return (
    <div className="sea-hud">
      {tribes.map(t => (
        <button key={t.id} type="button" className="sea-label" data-island={t.id}
          ref={node => { painter.label(t.id, node); }}
          aria-pressed={town.id === t.id} onClick={() => { camera.stop(); onChange(t.id); }}
          onDoubleClick={() => { camera.enter(t.id); onChange(t.id); }} title={t.motto + ' · 双击进入'}>
          <span>{t.emblem}</span>{t.name.replace(/部落$/, '')}
        </button>
      ))}
      <div className="sea-bar sea-heading">
        <Compass size={19}/><strong>群岛全景</strong>
        <span>{tribes.length} 个部落 · {tribes.reduce((n, t) => n + t.villagerCount, 0)} 人
          {voyages?.some(v => v.passenger) && ` · ${voyages.filter(v => v.passenger).length} 人在途`}</span>
        <button onClick={onMap}><Map size={15}/>部落往来</button>
      </div>
      {ship && <div className="sea-bar sea-voyage">
        <Sailboat size={16}/>
        <span>{voyageTitle(ship, tribes)}</span>
        <strong>{ship.waiting ? '等待靠岸' : paused ? '已暂停' : Math.ceil(ship.duration - ship.elapsed) + ' 秒'}</strong>
        <button onClick={() => { camera.overview(); onChange(); }}>结束跟船</button>
      </div>}
      <div className="sea-bar sea-actions">
        <button onClick={onPause} title={paused ? '继续世界时间' : '暂停世界时间'}>{paused ? <Play size={15}/> : <Pause size={15}/>}</button>
        <div className="sea-touring">
          <button onClick={toggleTour} aria-pressed={camera.cruise} title={tourLabel + ' (C)'}><Sailboat size={15}/>{tourLabel}</button>
          <select value={stay} aria-label="巡游每岛停留时间" title="每岛停留时间" onChange={e => onStay(Number(e.target.value) as SeaStay)}>
            {STAYS.map(s => <option key={s} value={s}>{s} 秒</option>)}
          </select>
        </div>
        <div ref={shelf}>
          <button aria-expanded={open} onClick={() => {
            setName(''); setError(''); setRemoving(''); setOpen(!open);
          }}><Camera size={15}/>机位</button>
          {open && <section className="sea-shelf" aria-label="收藏机位">
            <header><strong>收藏机位</strong><span>{bookmarks.length} / {BOOKMARK_LIMIT}</span>
              <button aria-label="关闭机位" onClick={() => setOpen(false)}><X size={15}/></button>
            </header>
            {bookmarks.map(b => (
              <div key={b.id} className="sea-shot">
                <button title={'预览' + b.name} onClick={() => {
                  camera.recall(b.shot); onChange(camera.nearest()?.id); setOpen(false);
                }}><span>{b.name}</span><small>{b.shot.zoom.toFixed(1)}×</small></button>
                {removing === b.id ? <>
                  <button className="sea-remove" onClick={() => {
                    if (!onBookmarks('remove', b.id)) setError('移除失败，请检查存档。');
                    setRemoving('');
                  }}>移除</button>
                  <button onClick={() => setRemoving('')}>取消</button>
                </> : <button aria-label={'移除机位' + b.name} onClick={() => setRemoving(b.id)}><Trash2 size={14}/></button>}
              </div>
            ))}
            {bookmarks.length < BOOKMARK_LIMIT && <form onSubmit={e => {
              e.preventDefault();
              if (onBookmarks('add', name.trim() || fallback())) {
                setName(''); setError(''); setRemoving('');
              } else setError('收藏失败，请检查存档。');
            }}>
              <input aria-label="机位名称" maxLength={20} placeholder="机位名称（可选）" value={name}
                onChange={e => setName(e.target.value)} />
              <button type="submit"><Plus size={13}/>收藏当前</button>
            </form>}
            <p>{error || '收藏后世界仍会变化。选中机位预览，点「设为壁纸」应用。'}</p>
          </section>}
        </div>
        <button onClick={onPin} title="保留当前群岛取景或巡游，返回桌面"><Monitor size={15}/>设为壁纸</button>
        <button onClick={onExit} title="恢复原壁纸 (Esc)" aria-label="返回壁纸"><X size={17}/></button>
      </div>
      <div className="sea-bar sea-zoom">
        <button onClick={() => move(1.32)} aria-label="放大"><Plus size={17}/></button>
        <button onClick={() => move(1/1.32)} aria-label="缩小"><Minus size={17}/></button>
        <button onClick={() => move(0)} title="全景复位 (0)" aria-label="全景复位"><Expand size={16}/></button>
      </div>
      <div className="sea-dock">
        <div className="sea-bar sea-info">
          <button title="上一座岛 ([)" aria-label="上一座岛" onClick={() => hop(-1)}><ChevronLeft size={17}/></button>
          <span className="sea-emblem">{town.emblem}</span>
          <div>
            <strong>{town.name}</strong>
            <small>{town.id === active ? '当前部落' : relationshipName(route)}</small>
            <div>时代 {town.era}　·　第 {town.dayCount} 天　·　{town.villagerCount} 人　{town.petCount} 宠</div>
          </div>
          <button title="下一座岛 (])" aria-label="下一座岛" onClick={() => hop(1)}><ChevronRight size={17}/></button>
          <div className="sea-presets">
            <button aria-pressed={camera.focusKind === 'island'} onClick={() => focus(town.id, 'island')}>单岛特写</button>
            <button aria-pressed={camera.focusKind === 'town'} onClick={() => focus(town.id, 'town')}>城镇近景</button>
          </div>
          <button className="sea-land" onClick={() => { camera.enter(town.id); onChange(town.id); }}>进入部落</button>
        </div>
        <div className="sea-hint">{paused ? '世界已暂停　·　按空格继续' : camera.cruise
          ? '巡游中　·　每岛停留 ' + stay + ' 秒　·　按 C 暂停巡游'
          : '拖动平移　·　滚轮或捏合缩放　·　单击查看　·　双击进入'}</div>
      </div>
    </div>
  );
}
