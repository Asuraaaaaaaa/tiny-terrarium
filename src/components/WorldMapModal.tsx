import { chart } from '../render/seaCamera';
import { usesPort, voyageTitle, type Voyage } from '../world/voyages';
import './voyages.css';
import { bond, relationshipName, type Route } from '../world/relations';
import { useEffect, useRef, useState } from 'react';
import { goods, tradePair } from '../world/exchange';
import { Compass, Globe2, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { removalDestination, type DiscoveryStartMode, type RealmTribeSummary } from '../world/realm';
import { ERA_METADATA, type ArchStyle, type BiomeType } from '../world/types';

interface WorldMapModalProps {
  tribes: RealmTribeSummary[];
  activeTribeId: string;
  onSwitchTribe: (tribeId: string) => void;
  onExchange?: (id: string, action?: 'gift' | 'settle') => string;
  relations?: Route[];
  voyages?: Voyage[];
  onFollow: (ship: Voyage) => void;
  stayLocal: boolean;
  onStayLocal: (stay: boolean) => void;
  initialPartner?: string;
  onOpenSea?: () => void;
  onDiscoverTribe?: (startMode: DiscoveryStartMode) => void;
  onRemoveTribe?: (id: string) => boolean;
  onClose: () => void;
}

const BIOME_LABEL: Record<BiomeType, string> = {
  meadow: '绿洲',
  sakura: '樱谷',
  alpine: '雪林',
};

const STYLE_LABEL: Record<ArchStyle, string> = {
  mixed: '混搭群岛',
  oriental: '东方飞檐',
  euro: '欧式蒸汽',
  nordic: '北欧木构',
};

function RemoveTribeDialog({ tribe, switchTo, cancel, confirm }: {
  tribe: RealmTribeSummary;
  switchTo?: string;
  cancel: () => void;
  confirm: () => boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return (
    <dialog ref={dialog} className="remove-tribe-dialog" aria-labelledby="remove-tribe-title"
      aria-describedby="remove-tribe-detail" onCancel={cancel}
      onKeyDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()}>
      <h3 id="remove-tribe-title">{tribe.emblem} 删除「{tribe.name}」？</h3>
      <div id="remove-tribe-detail">
        <p>这个部落的 {tribe.villagerCount} 位居民、{tribe.petCount} 只宠物、{tribe.buildingCount} 座建筑和相关航线将一并移除。</p>
        {switchTo && <p>删除后将自动切换到{switchTo}。</p>}
        <p>此操作无法撤销。</p>
      </div>
      {failed && <p role="alert">删除失败，原部落已保留。请检查存档后再试。</p>}
      <div className="remove-tribe-actions">
        <button type="button" className="icon-btn" onClick={cancel}>取消</button>
        <button type="button" className="icon-btn confirm-remove" onClick={() => {
          if (!confirm()) setFailed(true);
        }}>确认删除</button>
      </div>
    </dialog>
  );
}

export function WorldMapModal({
  tribes,
  activeTribeId,
  onSwitchTribe,
  initialPartner,
  onOpenSea,
  onDiscoverTribe,
  onRemoveTribe,
  onExchange,
  relations, voyages = [], onFollow,
  stayLocal,
  onStayLocal,
  onClose,
}: WorldMapModalProps) {
  const [pendingId, setPendingId] = useState('');
  const pending = tribes.find(t => t.id === pendingId);
  const afterRemoval = pending && removalDestination(tribes, activeTribeId, pendingId);
  const [partner, setPartner] = useState(initialPartner ?? '');
  const [discoverMode, setDiscoverMode] = useState<DiscoveryStartMode>('era1');
  const [notice, setNotice] = useState('');
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 5500);
    return () => window.clearTimeout(timer);
  }, [notice]);
  const routes = tribes.filter(t => t.id !== activeTribeId);
  const routeTo = (id: string) => bond({ routes: relations }, activeTribeId, id);
  const destination = routes.find(t => t.id === partner) ?? routes[0];
  const { give, take } = destination ? tradePair(activeTribeId, destination.id) : {};
  const route = destination && routeTo(destination.id);
  // Use the sea chart's reserved positions so nine labels can coexist even
  // when the active badge changes width. Keep saved discovery coordinates.
  const sites = chart(tribes);
  const atlas = tribes.map((t,i) => ({ ...t, mapX:50 + sites[i].x/70, mapY:52 + sites[i].y/35 }));
  const origin = atlas.find(t => t.id === activeTribeId) ?? atlas[0];
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="worldmap-modal" onClick={(e) => e.stopPropagation()}>
        <div className="newspaper-masthead">
          <div>
            <div className="newspaper-title">
              <Globe2 size={17} color="#e5b567" />
              大世界版图 · 部落往来
            </div>
            <div className="meta-line">
              当前已发现 {tribes.length} 个部落 · 远方部落按班次发展
            </div>
          </div>
          <div className="atlas-header-actions">
            {onOpenSea && <button type="button" className="icon-btn" onClick={onOpenSea}>群岛全景</button>}
            {onDiscoverTribe && tribes.length < 9 && (
              <>
                <div className="discover-mode-toggle" role="group" aria-label="新部落起点">
                  <button
                    type="button"
                    className={discoverMode === 'era1' ? 'active' : ''}
                    aria-pressed={discoverMode === 'era1'}
                    title="从时代 1 荒野营地白手起家，完整见证文明成长"
                    onClick={() => setDiscoverMode('era1')}
                  >
                    时代1开荒
                  </button>
                  <button
                    type="button"
                    className={discoverMode === 'random' ? 'active' : ''}
                    aria-pressed={discoverMode === 'random'}
                    title="发现远方已独立发展至随机时代的既有部落"
                    onClick={() => setDiscoverMode('random')}
                  >
                    随机文明
                  </button>
                </div>
                <button
                  type="button"
                  className="icon-btn active"
                  onClick={() => onDiscoverTribe(discoverMode)}
                  title={
                    discoverMode === 'era1'
                      ? '在海雾之外开拓一座全新荒岛，从时代 1 荒野营地起步！'
                      : '向外探索海雾之外，发现一座随机进度与风格的既有部落！'
                  }
                >
                  <Plus size={13} />
                  探索新部落
                </button>
              </>
            )}
            <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭大世界版图">
              <X size={14} />
            </button>
          </div>
        </div>

        {/* Visual interactive archipelago star-map */}
        <div className="atlas-canvas">
          <svg className="atlas-routes" viewBox="0 0 100 100" preserveAspectRatio="none">
            <circle cx="48" cy="50" r="22" fill="none" stroke="rgba(244, 218, 168, 0.08)" strokeWidth="0.35" strokeDasharray="1 1.5" />
            <circle cx="48" cy="50" r="39" fill="none" stroke="rgba(244, 218, 168, 0.06)" strokeWidth="0.35" strokeDasharray="1.2 2" />
            {atlas.filter(t => t.id !== activeTribeId).map((tr) => {
              const hub = origin;
              const selected = !!onExchange && tr.id === destination?.id;
              const link = routeTo(tr.id);
              return (
                <line
                  key={`route_${tr.id}`}
                  x1={hub.mapX}
                  y1={hub.mapY}
                  x2={tr.mapX}
                  y2={tr.mapY}
                  stroke={link.embargo ? '#ea8065' : link.trust >= 75 ? '#81d9b9' : selected ? '#efc479' : 'rgba(244, 218, 168, 0.24)'}
                  strokeWidth={selected ? .7 : .4}
                  strokeDasharray={link.trust >= 75 && !link.embargo ? undefined : "1.4 1.4"}
                />
              );
            })}
          </svg>

          {atlas.map((tr) => {
            const isActive = tr.id === activeTribeId;
            return (
              <button
                key={tr.id}
                type="button"
                className={`atlas-node ${isActive ? 'active' : ''}`}
                style={{
                  left: `${tr.mapX}%`,
                  top: `${tr.mapY}%`,
                  borderColor: isActive ? tr.color : 'rgba(244, 225, 190, 0.28)',
                }}
                onClick={() => onSwitchTribe(tr.id)}
              >
                <span className="atlas-node-halo" style={{ background: tr.color }} />
                <span className="atlas-node-emblem">{tr.emblem}</span>
                <span className="atlas-node-info">
                  <strong>{tr.name}</strong>
                  <span>
                    时代 {tr.era} · {ERA_METADATA[tr.era].name}
                  </span>
                </span>
                {isActive && <span className="atlas-active-tag">展示中</span>}
              </button>
            );
          })}
        </div>

        {onExchange && destination && route && (
          <section className="trade-route">
            <div className="studio-row">
              <strong>部落互市</strong>
              <select aria-label="贸易伙伴" value={destination.id} onChange={e => {
                setPartner(e.currentTarget.value);
                setNotice('');
              }}>
                {routes.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
              <span className="route-trust" data-blocked={!!route.embargo}>
                {relationshipName(route)} · 友好度 {route.trust}{route.embargo > 0 && ` · 停市还有 ${route.embargo} 天`}
              </span>
              <span>{route.crossings} 次往来</span>
            </div>
            <div className="studio-row route-actions">
              {give && take && <button className="icon-btn" type="button" disabled={route.embargo > 0}
                title={give.name + ' 换 ' + take.name} onClick={() => setNotice(onExchange(destination.id))}>
                用 {give.quantity} {goods[give.key]} 换 {take.quantity} {goods[take.key]}
              </button>}
              <button className="icon-btn" type="button" onClick={() => setNotice(onExchange(destination.id, 'gift'))}>
                {route.embargo ? '调停争端' : '派遣使者'} · 粮 12
              </button>
              <button className="icon-btn" type="button" disabled={route.trust < 55 || !!route.embargo}
                title="友好度达到 55，可协助一位没有家庭和宠物的成年居民迁到对岸"
                onClick={() => setNotice(onExchange(destination.id, 'settle'))}>协助一人迁出</button>
            </div>
            <label className="route-move">
              <input type="checkbox" checked={!stayLocal} onChange={e => onStayLocal(!e.currentTarget.checked)}/>
              允许本村居民在满员或衰退时自动迁出 · 收藏的居民会留下
            </label>
            <div className="meta-line" role="status">
              {notice || route.last || '每个村庄日各可互市、出使一次。友好度 55 开放迁居，75 结盟，盟友优先救援。'}
            </div>
            {!!voyages.length && <div className="voyage-list">
              <strong>在途航船 · {voyages.length}</strong>
              {voyages.map(ship => <button key={ship.id} type="button" onClick={() => onFollow(ship)}>
                <span>{voyageTitle(ship, tribes)}</span>
                <progress value={ship.waiting ? 1 : ship.elapsed / ship.duration} max={1}/>
                <span>{ship.waiting ? '等待靠岸' : Math.ceil(ship.duration - ship.elapsed) + ' 秒'}</span>
                <span>跟船观看</span>
              </button>)}
            </div>}
          </section>
        )}

        {/* Detailed Tribe Cards Strip */}
        <div className="atlas-card-grid">
          {tribes.map((tr) => {
            const isActive = tr.id === activeTribeId;
            return (
              <div
                key={tr.id}
                className={`atlas-tribe-card ${isActive ? 'active' : ''}`}
                style={{ borderColor: isActive ? tr.color : undefined }}
                onClick={() => onSwitchTribe(tr.id)}
              >
                <div className="atlas-card-head">
                  <span className="atlas-card-title">
                    {tr.emblem} {tr.name}
                  </span>
                  <span className="trait-tag" style={{ color: tr.color }}>
                    时代 {tr.era}
                  </span>
                  {onRemoveTribe && removalDestination(tribes, activeTribeId, tr.id) && (
                    <button type="button" className="atlas-remove" aria-label={`删除${tr.name}`}
                      disabled={usesPort(voyages, tr.id)} title={usesPort(voyages, tr.id) ? '航船在途，抵港后可删除' : undefined}
                      onClick={e => { e.stopPropagation(); setPendingId(tr.id); }}>
                      <Trash2 size={12} />删除
                    </button>
                  )}
                </div>
                <div className="meta-line">{tr.motto}</div>
                <div className="atlas-card-stats">
                  <span>{BIOME_LABEL[tr.biome]} · {STYLE_LABEL[tr.archStyle]}</span>
                  <span>
                    {tr.villagerCount}人 · {tr.buildingCount}筑 · {tr.unlockedZoneCount}/5岛
                  </span>
                </div>
                <div className="atlas-era-bar" title={`文明演进进度：时代 ${tr.era}/7 (${ERA_METADATA[tr.era].name})`}>
                  <div
                    className="atlas-era-fill"
                    style={{ width: `${Math.round((tr.era / 7) * 100)}%`, background: tr.color }}
                  />
                </div>
                <div className="atlas-card-foot">
                  <span className="meta-line">第 {tr.dayCount} 天</span>
                  <span className="atlas-go-btn">
                    {!isActive && relationshipName(routeTo(tr.id)) + ' · '}
                    {isActive ? (
                      <>
                        <Sparkles size={11} /> 当前壁纸
                      </>
                    ) : (
                      <>
                        <Compass size={11} /> 切换查看
                      </>
                    )}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      {onRemoveTribe && pending && afterRemoval && (
        <RemoveTribeDialog tribe={pending} switchTo={pending.id === activeTribeId ? afterRemoval.name : undefined}
          cancel={() => setPendingId('')}
          confirm={() => {
            if (!onRemoveTribe(pending.id)) return false;
            setPendingId('');
            if (partner === pending.id) setPartner('');
            setNotice(`已删除${pending.name}，可以继续探索新部落。`);
            return true;
          }} />
      )}
    </div>
  );
}
