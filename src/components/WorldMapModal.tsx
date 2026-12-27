import { Compass, Globe2, Plus, Sparkles, X } from 'lucide-react';
import type { RealmTribeSummary } from '../world/realm';
import { ERA_METADATA, type ArchStyle, type BiomeType } from '../world/types';

interface WorldMapModalProps {
  tribes: RealmTribeSummary[];
  activeTribeId: string;
  onSwitchTribe: (tribeId: string) => void;
  onDiscoverTribe: () => void;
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
  onClose,
}: WorldMapModalProps) {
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
              当前已发现 {tribes.length} 个完全独立的部落世界 · 壁纸一次专注展示 1 个部落，其余部落在幕后同步自主演进
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            {tribes.length < 9 && (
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
            {tribes.slice(1).map((tr) => {
              const hub = tribes[0];
              return (
                <line
                  key={`route_${tr.id}`}
                  x1={hub.mapX}
                  y1={hub.mapY}
                  x2={tr.mapX}
                  y2={tr.mapY}
                  stroke="rgba(244, 218, 168, 0.24)"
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
