import { CivicPanel, type CivicAction } from './CivicPanel';
import { CrisisPanel, type CrisisActions } from './CrisisPanel';
import { useRef, useState } from 'react';
import { Award, Crosshair, Download, Edit3, Heart, Share2, Upload, Users, X } from 'lucide-react';
import { homes, residents, populationRoom } from '../world/households';
import { buildingDisplayName, roleLabel } from '../world/civilization';
import type { WorldState } from '../world/types';

interface AlmanacModalProps {
  tab: AlmanacTab;
  setTab: (tab: AlmanacTab) => void;
  world: WorldState;
  crisisActions: CrisisActions;
  onCivic: (action: CivicAction) => void;
  isGuestMode: boolean;
  guestTownName: string | null;
  onFocusVillager: (id: string) => void;
  onRenameVillager: (id: string, newName: string, honorTitle?: string) => void;
  onExportBottle: () => void;
  onImportBottle: (fileText: string, kind: 'guest' | 'replace' | 'realm', source: WorldState) => boolean;
  onExportRealm: () => void;
  readOnly: boolean;
  onFavorite: (id: string) => void;
  onExitGuestMode: () => void;
  onClose: () => void;
}

export type AlmanacTab = 'roster' | 'families' | 'charts' | 'crisis' | 'bottle';

export function AlmanacModal({
  tab,
  setTab,
  world,
  crisisActions,
  onCivic,
  isGuestMode,
  guestTownName,
  onFocusVillager,
  onRenameVillager,
  onExportBottle,
  onExportRealm,
  readOnly,
  onFavorite,
  onImportBottle,
  onExitGuestMode,
  onClose,
}: AlmanacModalProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [draftTitle, setDraftTitle] = useState('');
  const [importAsGuest, setImportAsGuest] = useState(true);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [pending, setPending] = useState<{ text: string; kind: 'replace' | 'realm'; name: string } | null>(null);
  const [fileError, setFileError] = useState('');
  const backupInput = useRef<HTMLInputElement | null>(null);
  const families = homes(world).map(home => ({ home, members: residents(world, home) })).filter(f => f.members.length);
  const unassigned = world.villagers.filter(v => !v.homeId);
  const room = populationRoom(world);
  const memorials = world.buildings.filter((b) => b.kind === 'memorial');

  const applyFile = (text: string, kind: 'guest' | 'replace' | 'realm') => {
    if (!onImportBottle(text, kind, world)) {
      setPending(null);
      setFileError('无法导入。请检查文件是否完整，并确认选择了对应的备份类型。');
    }
  };
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>, backup = false) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    input.value = '';
    setPending(null);
    setFileError('');
    try {
      const text = await file.text();
      if (!input.isConnected) return;
      if (!backup && (importAsGuest || isGuestMode || readOnly)) applyFile(text, 'guest');
      else setPending({ text, kind: backup ? 'realm' : 'replace', name: file.name });
    } catch {
      setFileError('文件无法读取，请重新选择。');
    }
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
            住户与家谱 ({families.length} 户)
          </button>
          <button type="button" className={`icon-btn ${tab === 'charts' ? 'active' : ''}`} onClick={() => setTab('charts')}>
            兴衰曲线
          </button>
          <button type="button" className={`icon-btn ${tab === 'crisis' ? 'active' : ''}`} onClick={() => setTab('crisis')}>
            部落风云
          </button>
          <button type="button" className={`icon-btn ${tab === 'bottle' ? 'active' : ''}`} onClick={() => setTab('bottle')}>
            <Share2 size={12} /> 漂流瓶分享
          </button>
        </div>

        {tab === 'crisis' && <CrisisPanel world={world} actions={crisisActions} readOnly={readOnly || isGuestMode}/>}

        {tab === 'roster' && (
          <div className="almanac-body">
            {[...world.villagers].sort((a,b) => Number(!!b.favorite) - Number(!!a.favorite)).map((v) => {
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
                        <button type="button" className="favorite-btn" aria-pressed={!!v.favorite}
                          title={v.favorite ? '取消关注' : '关注居民，航拍时优先寻找'}
                          onClick={() => onFavorite(v.id)}>
                          <Heart size={13} fill={v.favorite ? 'currentColor' : 'none'} />
                        </button>
                        <strong>{v.name}</strong>
                        {v.honorTitle && <span className="trait-tag master">「{v.honorTitle}」</span>}
                        <span className="trait-tag">{roleLabel(v.role)}</span>
                        {v.skillXp >= 100 && <Award size={12} color="#ffe082" />}
                        <span className="meta-line">
                          {v.ageDays}岁 · 建{v.buildingsHelped} · 健{Math.round(v.health)}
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
            <div className="meta-line">
              现有 {world.villagers.length} 人 · 床位 {room.beds} 个 · {world.crisis.active ? '暂缓安家' : `还可自然定居 ${Math.max(0, room.automatic - world.villagers.length)} 人`}
              <br/>猫狗 {world.pets.length} 只 · {world.crisis.active ? '暂缓迎接幼崽' : `幼崽空位 ${Math.max(0, room.petLimit - world.pets.length)} 个`}
              {world.crisis.mode === 'peaceful' ? ' · 老年猫狗会一直陪伴你' : ' · 猫狗离世后会在这里留下纪念'}
              <br/>时代 6 起，粮食、高级住宅和已开发岛屿可增加定居名额。灾中暂停安家，已有住户保留。
            </div>
            {families.map(({ home, members }) => (
              <div key={home.id} className="family-card">
                <div className="family-card-title">{buildingDisplayName(home)} · {home.gx}, {home.gy}　{members.length}/{home.level + 2} 人</div>
                <div className="family-members">
                  {members.map((m) => (
                    <div key={m.id} className="meta-line">
                      <strong>{m.name}</strong>（{m.stage === 'child' ? '幼童' : m.stage === 'elder' ? '银发长者' : '青壮年'}）
                      <span> · 第 {m.generation ?? 1} 代</span>
                      {m.originTown && <span> · 来自{m.originTown}</span>}
                      {m.settledDay && <span> · 第 {m.settledDay} 天迁入</span>}
                      {m.talent && <span> · 天赋 {roleLabel(m.talent)}</span>}
                      {m.partnerName && (
                        <span>
                          {' '}
                          <Heart size={10} style={{ display: 'inline', color: '#ff8da1' }} /> 伴侣 {m.partnerName}
                        </span>
                      )}
                      {m.parents.length > 0 && <span> · 父母 {m.parents.join('、')}</span>}
                      {m.mentorName && <span> · 师从 {m.mentorName}</span>}
                      {m.children.length > 0 && <span> · 子女：{m.children.join('、')}</span>}
                    </div>
                  ))}
                </div>
              </div>
            ))}
            {unassigned.length > 0 && (
              <div className="meta-line">暂居营地 · {unassigned.map(v => v.name).join('、')}</div>
            )}
            {world.petMemories.length > 0 && (
              <div className="family-card">
                <div className="family-card-title">陪伴过我们的猫狗</div>
                {world.petMemories.map((p, i) => <div className="meta-line" key={i}>
                  第 {p.day} 天 · {p.species === 'cat' ? '猫咪' : '小狗'} {p.name} · {p.age} 岁
                  {p.owner && ' · ' + p.owner + ' 的伙伴'}
                </div>)}
              </div>
            )}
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
          <CivicPanel world={world} act={readOnly || isGuestMode ? undefined : onCivic}>
            <div className="meta-line" style={{ marginBottom: 8 }}>
              近 {hist.length} 个微境日演进趋势（
              <span style={{ color: '#8ff5ae' }}>■ 人口</span> ·{' '}
              <span style={{ color: '#f5cf72' }}>■ 粮食</span> ·{' '}
              <span style={{ color: '#7cc8ff' }}>■ 建筑数</span> ·{' '}
              <span style={{ color: '#eaa5d2' }}>■ 繁荣度</span>）
            </div>
            <div className="chart-box">
              <svg viewBox="0 0 520 130" className="trend-svg">
                <polyline fill="none" stroke="#8ff5ae" strokeWidth="2.4" points={makeLine((p) => p.pop, Math.max(30, ...hist.map(p => p.pop)))} />
                <polyline fill="none" stroke="#f5cf72" strokeWidth="2.0" points={makeLine((p) => p.food, 260)} />
                <polyline fill="none" stroke="#7cc8ff" strokeWidth="2.2" points={makeLine((p) => p.buildings, Math.max(36, ...hist.map(p => p.buildings)))} />
                <polyline fill="none" stroke="#eaa5d2" strokeWidth="2.4" points={hist.map((h,i) =>
                  typeof h.prosperity === 'number' ? `${i * 520 / Math.max(1,hist.length-1)},${123 - 116*h.prosperity/100}` : '').join(' ')}/>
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
          </CivicPanel>
        )}

        {tab === 'bottle' && (
          <div className="almanac-body">
            <div className="thought-quote" style={{ marginTop: 0 }}>
              漂流瓶只分享当前小镇。换电脑时请导出全部部落，备份包含各部落居民、建筑和年鉴，不含相册。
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
                    checked={importAsGuest || isGuestMode || readOnly}
                    disabled={isGuestMode || readOnly}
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
              {!isGuestMode && <div className="studio-row">
                {!readOnly && <button type="button" className="icon-btn" onClick={onExportRealm}>
                  <Download size={13}/> 导出全部部落
                </button>}
                <input ref={backupInput} type="file" accept=".json" hidden onChange={e => void handleFileChange(e, true)} />
                <button type="button" className="icon-btn" onClick={() => backupInput.current?.click()}>
                  <Upload size={13}/> 恢复完整备份
                </button>
              </div>}
              {fileError && <div role="alert" className="meta-line">{fileError}</div>}
              {pending && <div className="family-card" role="alert">
                <p>用「{pending.name}」替换{pending.kind === 'realm' ? '全部部落' : world.tribeName}？请先导出备份。</p>
                <div className="studio-row">
                  <button type="button" className="icon-btn" onClick={() => setPending(null)}>取消</button>
                  <button type="button" className="icon-btn danger" onClick={() => applyFile(pending.text, pending.kind)}>确认替换</button>
                </div>
              </div>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
