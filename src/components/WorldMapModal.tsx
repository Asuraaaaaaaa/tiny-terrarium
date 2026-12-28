import { useState } from 'react';
import { goods, specialties } from '../world/exchange';
import { Compass, Globe2, Plus, Sparkles, X } from 'lucide-react';
import type { RealmTribeSummary } from '../world/realm';
import { ERA_METADATA, type ArchStyle, type BiomeType } from '../world/types';

interface WorldMapModalProps {
  tribes: RealmTribeSummary[];
  activeTribeId: string;
  onSwitchTribe: (tribeId: string) => void;
  onExchange?: (id: string) => string;
  onDiscoverTribe?: () => void;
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

export function WorldMapModal({
  tribes,
  activeTribeId,
  onSwitchTribe,
  onDiscoverTribe,
  onExchange,
  onClose,
}: WorldMapModalProps) {
  const [partner, setPartner] = useState('');
  const [notice, setNotice] = useState('');
  const routes = tribes.filter(t => t.id !== activeTribeId && specialties[t.id]);
  const destination = routes.find(t => t.id === partner) ?? routes[0];
  const give = specialties[activeTribeId], take = destination && specialties[destination.id];
  const origin = tribes.find(t => t.id === activeTribeId) ?? tribes[0];
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="worldmap-modal" onClick={(e) => e.stopPropagation()}>
        <div className="newspaper-masthead">
          <div>
            <div className="newspaper-title">
              <Globe2 size={17} color="#e5b567" />
              微境大世界版图 · 多部落星海切换
            </div>
            <div className="meta-line">
              当前已发现 {tribes.length} 个部落 · 切换时结算离线进度
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            {onDiscoverTribe && tribes.length < 9 && (
              <button
                type="button"
                className="icon-btn active"
                onClick={onDiscoverTribe}
                title="向外探索海雾之外，发现一座全新随机进度与风格的独立部落！"
              >
                <Plus size={13} />
                探索新部落
              </button>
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
            {tribes.filter(t => t.id !== activeTribeId).map((tr) => {
              const hub = origin;
              const selected = !!onExchange && !!give && tr.id === destination?.id;
              return (
                <line
                  key={`route_${tr.id}`}
                  x1={hub.mapX}
                  y1={hub.mapY}
                  x2={tr.mapX}
                  y2={tr.mapY}
                  stroke={selected ? '#efc479' : 'rgba(244, 218, 168, 0.24)'}
                  strokeWidth="0.45"
                  strokeDasharray="1.4 1.4"
                />
              );
            })}
          </svg>

          {tribes.map((tr) => {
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

        {onExchange && give && take && (
          <section className="trade-route">
            <div className="studio-row">
              <strong>部落互市</strong>
              <select aria-label="贸易伙伴" value={destination.id} onChange={e => {
                setPartner(e.currentTarget.value);
                setNotice('');
              }}>
                {routes.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
              <span>{give.name} ×{give.quantity}　→　{take.name} ×{take.quantity}</span>
              <button className="icon-btn primary" type="button"
                onClick={() => setNotice(onExchange(destination.id))}>
                用 {give.quantity} {goods[give.key]} 换 {take.quantity} {goods[take.key]}
              </button>
            </div>
            <div className="meta-line" role="status">{notice || '每个村庄日可发起一次互市。双方库存同步结算，来往记录留在编年史里。'}</div>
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
    </div>
  );
}
