import { useRef, useState } from 'react';
import { Award, Crosshair, Download, Edit3, Heart, Share2, Upload, Users, X } from 'lucide-react';
import { roleLabel } from '../world/civilization';
import type { WorldState } from '../world/types';

interface AlmanacModalProps {
  world: WorldState;
  isGuestMode: boolean;
  guestTownName: string | null;
  onFocusVillager: (id: string) => void;
  onRenameVillager: (id: string, newName: string, honorTitle?: string) => void;
  onExportBottle: () => void;
  onImportBottle: (fileText: string, asGuest: boolean) => void;
  onExitGuestMode: () => void;
  onClose: () => void;
}

type TabKey = 'roster' | 'families' | 'charts' | 'bottle';

export function AlmanacModal({
  world,
  isGuestMode,
  guestTownName,
  onFocusVillager,
  onRenameVillager,
  onExportBottle,
  onImportBottle,
  onExitGuestMode,
  onClose,
}: AlmanacModalProps) {
  const [tab, setTab] = useState<TabKey>('roster');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [draftTitle, setDraftTitle] = useState('');
  const [importAsGuest, setImportAsGuest] = useState(true);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Group villagers by familyName
  const families = new Map<string, typeof world.villagers>();
  for (const v of world.villagers) {
    const arr = families.get(v.familyName) ?? [];
    arr.push(v);
    families.set(v.familyName, arr);
  }
  const memorials = world.buildings.filter((b) => b.kind === 'memorial');

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    onImportBottle(text, importAsGuest);
    e.target.value = '';
  };

  // Build SVG polyline path for history trends
  const hist = world.history.length >= 2 ? world.history : [...world.history, ...world.history];
  const makeLine = (getter: (p: (typeof hist)[number]) => number, maxVal: number) => {
    const w = 520;
    const h = 130;
    return hist
      .map((pt, i) => {
        const x = (i / Math.max(1, hist.length - 1)) * w;
        const y = h - (Math.min(maxVal, getter(pt)) / Math.max(1, maxVal)) * (h - 14) - 7;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="almanac-modal" onClick={(e) => e.stopPropagation()}>
        <div className="panel-header">
          <div className="panel-title">
            <Users size={15} color="#e5b567" />
            微境小镇年鉴 · 第 {world.dayCount} 天
            {isGuestMode && <span className="trait-tag master">游客参观：{guestTownName}</span>}
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭年鉴">
            <X size={14} />
          </button>
        </div>

        <div className="tab-strip">
          <button type="button" className={`icon-btn ${tab === 'roster' ? 'active' : ''}`} onClick={() => setTab('roster')}>
            居民花名册 ({world.villagers.length})
          </button>
          <button type="button" className={`icon-btn ${tab === 'families' ? 'active' : ''}`} onClick={() => setTab('families')}>
            家族血脉 ({families.size} 姓)
          </button>
          <button type="button" className={`icon-btn ${tab === 'charts' ? 'active' : ''}`} onClick={() => setTab('charts')}>
            兴衰曲线
          </button>
          <button type="button" className={`icon-btn ${tab === 'bottle' ? 'active' : ''}`} onClick={() => setTab('bottle')}>
            <Share2 size={12} /> 漂流瓶分享
          </button>
        </div>

        {tab === 'roster' && (
          <div className="almanac-body">
            {world.villagers.map((v) => {
              const isEdit = editingId === v.id;
              return (
                <div key={v.id} className="roster-row">
                  <div className="roster-main">
                    <span className="color-dot" style={{ background: v.tunicColor }} />
                    {isEdit ? (
                      <div className="inline-edit-group">
                        <input
                          value={draftName}
                          onChange={(e) => setDraftName(e.target.value)}
                          placeholder="姓名"
                          className="mini-input"
                          maxLength={12}
                        />
                        <input
                          value={draftTitle}
                          onChange={(e) => setDraftTitle(e.target.value)}
                          placeholder="荣誉称号(可选)"
                          className="mini-input"
                          maxLength={10}
                        />
                        <button
                          type="button"
                          className="icon-btn primary"
                          onClick={() => {
                            onRenameVillager(v.id, draftName, draftTitle);
                            setEditingId(null);
                          }}
                        >
                          保存
                        </button>
                      </div>
                    ) : (
                      <>
                        <strong>{v.name}</strong>
                        {v.honorTitle && <span className="trait-tag master">「{v.honorTitle}」</span>}
                        <span className="trait-tag">{roleLabel(v.role)}</span>
                        {v.skillXp >= 100 && <Award size={12} color="#ffe082" />}
                        <span className="meta-line">
                          {v.ageDays}天 · 建{v.buildingsHelped} · 健{Math.round(v.health)}
                        </span>
                      </>
                    )}
                  </div>
                  {!isEdit && (
                    <div style={{ display: 'flex', gap: 4 }}>
                      <button
                        type="button"
                        className="icon-btn"
                        title="改名 / 授勋称号"
                        onClick={() => {
                          setEditingId(v.id);
                          setDraftName(v.name);
                          setDraftTitle(v.honorTitle ?? '');
                        }}
                      >
                        <Edit3 size={12} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn active"
                        title="飞镜并跟随这位居民"
                        onClick={() => {
                          onFocusVillager(v.id);
                          onClose();
                        }}
                      >
                        <Crosshair size={12} />
                        定位
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {tab === 'families' && (
          <div className="almanac-body">
            {Array.from(families.entries()).map(([fam, members]) => (
              <div key={fam} className="family-card">
                <div className="family-card-title">「{fam}」氏家族 · {members.length} 人</div>
                <div className="family-members">
                  {members.map((m) => (
                    <div key={m.id} className="meta-line">
                      <strong>{m.name}</strong>（{m.stage === 'child' ? '幼童' : m.stage === 'elder' ? '银发长者' : '青壮年'}）
                      {m.partnerName && (
                        <span>
                          {' '}
                          <Heart size={10} style={{ display: 'inline', color: '#ff8da1' }} /> 伴侣 {m.partnerName}
                        </span>
                      )}
                      {m.children.length > 0 && <span> · 子女：{m.children.join('、')}</span>}
                    </div>
                  ))}
                </div>
              </div>
            ))}
            {memorials.length > 0 && (
              <div className="family-card">
                <div className="family-card-title">🕯️ 山坡星辰纪念园（已故 {world.deceasedCount} 位先辈）</div>
                {memorials.map((m) => (
                  <div key={m.id} className="meta-line">
                    · {m.note}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'charts' && (
          <div className="almanac-body">
            <div className="meta-line" style={{ marginBottom: 8 }}>
              近 {hist.length} 个微境日演进趋势（
              <span style={{ color: '#8ff5ae' }}>■ 人口</span> ·{' '}
              <span style={{ color: '#f5cf72' }}>■ 粮食</span> ·{' '}
              <span style={{ color: '#7cc8ff' }}>■ 建筑数</span>）
            </div>
            <div className="chart-box">
              <svg viewBox="0 0 520 130" className="trend-svg">
                <polyline fill="none" stroke="#8ff5ae" strokeWidth="2.4" points={makeLine((p) => p.pop, 28)} />
                <polyline fill="none" stroke="#f5cf72" strokeWidth="2.0" points={makeLine((p) => p.food, 200)} />
                <polyline fill="none" stroke="#7cc8ff" strokeWidth="2.2" points={makeLine((p) => p.buildings, 36)} />
              </svg>
            </div>
            <div className="stats-grid" style={{ marginTop: 10 }}>
              <div className="mini-stat">
                <span>累计先辈纪念</span>
                <strong>{world.deceasedCount} 位</strong>
              </div>
              <div className="mini-stat">
                <span>已完成桌面专注</span>
                <strong>{world.pomodoro.completedCount} 轮</strong>
              </div>
            </div>
          </div>
        )}

        {tab === 'bottle' && (
          <div className="almanac-body">
            <div className="thought-quote" style={{ marginTop: 0 }}>
              把你的微境群岛封装成一只 <code>.terrarium</code> 漂流瓶文件：既可以换电脑无缝迁移，也能发给朋友，让他们以「游客模式」来你的 5 岛蒸汽城做客！
            </div>

            {isGuestMode && (
              <div className="family-card" style={{ borderColor: 'rgba(243, 201, 120, 0.5)' }}>
                <div className="meta-line">
                  你当前正以游客身份参观「<strong>{guestTownName}</strong>」，你的原存档完好无损。
                </div>
                <button type="button" className="icon-btn primary" style={{ marginTop: 8 }} onClick={onExitGuestMode}>
                  返回我自己的小镇
                </button>
              </div>
            )}

            <div className="bottle-actions">
              <button type="button" className="icon-btn primary" onClick={onExportBottle}>
                <Download size={13} />
                封装并导出 .terrarium 漂流瓶
              </button>

              <div className="import-box">
                <label className="meta-line" style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={importAsGuest}
                    onChange={(e) => setImportAsGuest(e.target.checked)}
                  />
                  以「游客模式」参观（不覆盖我自己原本的小镇存档）
                </label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".terrarium,.json"
                  style={{ display: 'none' }}
                  onChange={(e) => void handleFileChange(e)}
                />
                <button
                  type="button"
                  className="icon-btn active"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload size={13} />
                  打开朋友的 .terrarium 漂流瓶
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
