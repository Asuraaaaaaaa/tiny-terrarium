import { duties } from '../world/eraLife';
import { craft } from '../world/evolution';
import { ResidentWardrobe } from './ResidentWardrobe';
import { petStage } from '../world/petLife';
import { Award, Crosshair, Heart, PawPrint, ScrollText, Sparkles, X } from 'lucide-react';
import { buildingDisplayName, roleLabel } from '../world/civilization';
import {
  HOBBY_META,
  NEIGHBORHOOD_META,
  SEASON_LABEL,
  type Building,
  type EraId,
  type ChronicleEntry,
  type OfflineReport,
  type PendingDilemma,
  type Pet,
  type PetCoat,
  type Villager,
  type VillagerTask,
} from '../world/types';

interface InspectorProps {
  era: EraId;
  toolEra: EraId;
  facility?: string;
  selectedVillager: Villager | null;
  selectedPet: Pet | null;
  followingVillagerId: string | null;
  followingPetId: string | null;
  selectedBuilding: Building | null;
  buildingResidents: Villager[];
  buildingPets: Pet[];
  pendingDilemma: PendingDilemma | null;
  chronicle: ChronicleEntry[];
  showChronicle: boolean;
  offlineReport: OfflineReport | null;
  onToggleFollowVillager: (id: string) => void;
  onToggleFollowPet: (id: string) => void;
  onFocusVillager: (id: string) => void;
  onFocusPet: (id: string) => void;
  onFocusBuilding: (b: Building) => void;
  onPetAnimal: (id: string) => void;
  onResolveDilemma: (optionId: string) => void;
  onCloseVillager: () => void;
  onClosePet: () => void;
  onCloseBuilding: () => void;
  onCloseChronicle: () => void;
  onDismissOfflineReport: () => void;
}

const TASK_LABEL: Record<VillagerTask, string> = {
  duty: '当值',
  idle: '感受山谷微风',
  wander: '漫步群岛小径',
  gather: '外出采集物资',
  deliver: '运送物资回仓库',
  build: '协力修建工程',
  farm: '照料金黄麦田',
  heal: '提灯上门巡诊',
  patrol: '举火把守夜巡逻',
  chase_beast: '勇敢驱赶野兽!',
  extinguish: '拎水扑灭山火!',
  rest_sick: '卧床休养康复中',
  mourn: '山坡献花缅怀故人',
  trade: '在码头与商船交易',
  socialize: '与邻居谈天说地',
  warm: '围坐灯火夜话',
  skate: '在冰面快乐滑冰 ⛸️',
  pet_care: '蹲下投喂路边萌宠 🐾',
  angling: '在暮色里垂钓',
  hobby: '沉浸在兴趣爱好中 ✨',
  event_hangout: '在社区夜生活凑热闹 🎉',
  attend_ceremony: '参加部落生老病死仪式 💐',
  celebrate: '欢呼庆祝中 ✨',
  respond: '参与救援与重建',
  flee: '紧急避险中',
};

const STAGE_LABEL = {
  child: '幼童',
  adult: '青壮年',
  elder: '银发长者',
};

const ILLNESS_LABEL = {
  none: '健康',
  cold: '风寒',
  fever: '潮热症',
  injured: '驱兽擦伤',
};

const COAT_LABEL: Record<PetCoat, string> = {
  orange_tabby: '大橘猫',
  calico: '三花小猫',
  tuxedo: '奶牛礼服猫',
  cream_cat: '奶油布偶猫',
  shiba: '微笑柴犬',
  corgi: '短腿柯基',
  golden: '暖心金毛',
  spotted_dog: '中华小花狗',
};

export function Inspector({
  era, toolEra, facility,
  selectedVillager,
  selectedPet,
  followingVillagerId,
  followingPetId,
  selectedBuilding,
  buildingResidents,
  buildingPets,
  pendingDilemma,
  chronicle,
  showChronicle,
  offlineReport,
  onToggleFollowVillager,
  onToggleFollowPet,
  onFocusVillager,
  onFocusPet,
  onFocusBuilding,
  onPetAnimal,
  onResolveDilemma,
  onCloseVillager,
  onClosePet,
  onCloseBuilding,
  onCloseChronicle,
  onDismissOfflineReport,
}: InspectorProps) {
  if (!selectedVillager && !selectedPet && !selectedBuilding && !showChronicle && !offlineReport && !pendingDilemma) {
    return null;
  }

  const isFollowing = Boolean(selectedVillager && followingVillagerId === selectedVillager.id);
  const isFollowingPet = Boolean(selectedPet && followingPetId === selectedPet.id);

  return (
    <div className="side-stack">
      {pendingDilemma && (
        <div className="panel-card dilemma-card">
          <div className="panel-header">
            <div className="panel-title">
              <ScrollText size={14} color="#f3c978" />
              居民心愿笺 · {pendingDilemma.title}
            </div>
            <span className="dilemma-ttl">{Math.ceil(pendingDilemma.ttl)}s</span>
          </div>
          <div className="meta-line">
            发起人：<strong>{pendingDilemma.speaker}</strong>（若不介入，居民将自行商议）
          </div>
          <div className="thought-quote">{pendingDilemma.prompt}</div>
          <div className="dilemma-options">
            {pendingDilemma.options.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`dilemma-btn ${opt.tone === 'primary' ? 'primary' : ''}`}
                onClick={() => onResolveDilemma(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {offlineReport && (
        <div className="panel-card report-card">
          <div className="panel-header">
            <div className="panel-title">
              <Sparkles size={14} color="#e5b567" />
              欢迎回来 · 离线演化日报
            </div>
            <button type="button" className="icon-btn" onClick={onDismissOfflineReport} aria-label="关闭日报">
              <X size={13} />
            </button>
          </div>
          <div className="meta-line">
            离开{' '}
            <strong>
              {offlineReport.elapsedMinutes >= 60
                ? `${Math.floor(offlineReport.elapsedMinutes / 60)} 小时 ${offlineReport.elapsedMinutes % 60} 分钟`
                : `${offlineReport.elapsedMinutes} 分钟`}
            </strong>{' '}
            期间，微境仍在悄然呼吸与成长：
          </div>
          <ul className="report-list">
            {offlineReport.summaryLines.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        </div>
      )}

      {selectedPet && (
        <div className="panel-card">
          <div className="panel-header">
            <div className="panel-title">
              <PawPrint size={14} color="#e5b567" />
              <span className="panel-name">{selectedPet.name}</span>
            </div>
            <div className="panel-header-actions">
              <button
                type="button"
                className={`icon-btn ${isFollowingPet ? 'active' : ''}`}
                onClick={() => onToggleFollowPet(selectedPet.id)}
              >
                <Crosshair size={12} />
                {isFollowingPet ? '跟随中' : '跟随'}
              </button>
              <button type="button" className="icon-btn" onClick={onClosePet} aria-label="关闭宠物卡">
                <X size={13} />
              </button>
            </div>
          </div>
          <div className="panel-tags">
            <span className="trait-tag">{COAT_LABEL[selectedPet.coat]}</span>
            <span className="trait-tag subtle">
              {selectedPet.status === 'adopted' ? '家养宝贝' : '街头流浪'}
            </span>
          </div>
          <div className="meta-line">
            {petStage(selectedPet)} · {selectedPet.age} 岁 · <strong>{NEIGHBORHOOD_META[selectedPet.neighborhood].name}</strong>
            {selectedPet.parentName && ' · 亲代 ' + selectedPet.parentName}
          </div>
          <div className="meta-line">
            {selectedPet.ownerName ? (
              <>
                铲屎官：<strong>{selectedPet.ownerName}</strong>
              </>
            ) : (
              '尚未被收养（好感度满 60 将被热心居民领回家！）'
            )}
          </div>
          <div className="thought-quote">最爱的事：{selectedPet.favoriteThing}</div>
          <div className="meter-row">
            <span style={{ width: 34 }}>亲密度</span>
            <div className="meter-track">
              <div
                className="meter-fill"
                style={{
                  width: `${Math.round(selectedPet.affection)}%`,
                  background: 'linear-gradient(90deg, #ff99b5, #ffd17c)',
                }}
              />
            </div>
            <span style={{ width: 28, textAlign: 'right' }}>{Math.round(selectedPet.affection)}</span>
          </div>
          <button
            type="button"
            className="icon-btn primary"
            style={{ width: '100%', justifyContent: 'center', marginTop: 10 }}
            onClick={() => onPetAnimal(selectedPet.id)}
          >
            <Heart size={13} />
            摸摸头并投喂零食 (+20 亲密度)
          </button>
        </div>
      )}

      {selectedVillager && (
        <div className="panel-card">
          <div className="panel-header">
            <div className="panel-title">
              <span className="color-dot" style={{ background: selectedVillager.tunicColor }} />
              <span className="panel-name">{selectedVillager.name}</span>
            </div>
            <div className="panel-header-actions">
              <button
                type="button"
                className={`icon-btn ${isFollowing ? 'active' : ''}`}
                onClick={() => onToggleFollowVillager(selectedVillager.id)}
                title="纪录片跟随镜头：自动贴身跟随这位居民的一天"
              >
                <Crosshair size={12} />
                {isFollowing ? '跟随中' : '跟随'}
              </button>
              <button type="button" className="icon-btn" onClick={onCloseVillager} aria-label="关闭居民卡">
                <X size={13} />
              </button>
            </div>
          </div>
          <div className="panel-tags">
            {selectedVillager.honorTitle && <span className="trait-tag master">「{selectedVillager.honorTitle}」</span>}
            <span className="trait-tag">{roleLabel(selectedVillager.role)}</span>
            {selectedVillager.skillXp >= 100 && (
              <span className="trait-tag master" title="大师级工匠，建造效率 +45%">
                <Award size={10} /> 大师
              </span>
            )}
          </div>

          <div className="meta-line">
            {NEIGHBORHOOD_META[selectedVillager.neighborhood].name} · {STAGE_LABEL[selectedVillager.stage]} · 第 {selectedVillager.generation ?? 1} 代 · {selectedVillager.ageDays}/{selectedVillager.maxAgeDays} 岁
            {selectedVillager.originTown && ' · 来自' + selectedVillager.originTown}
            {selectedVillager.talent && ' · 天赋 ' + roleLabel(selectedVillager.talent)}
          </div>
          <div className="meta-line">
            爱好：
            <strong>
              {HOBBY_META[selectedVillager.hobby].icon} {HOBBY_META[selectedVillager.hobby].label}
            </strong>
          </div>
          <div className="meta-line">
            当前：<strong>{selectedVillager.task === 'duty' && selectedVillager.duty ? duties[selectedVillager.duty].title : TASK_LABEL[selectedVillager.task]}</strong> · 状态：
            <strong style={{ color: selectedVillager.illness === 'none' ? '#a4e08a' : '#ffaaa0' }}>
              {ILLNESS_LABEL[selectedVillager.illness]}
            </strong>
          </div>

          <div className="meta-line">{craft[toolEra].name}工具 · 采集、耕作、施工与运送{toolEra === 1 ? '使用基础速度' : '提速 ' + Math.round((craft[toolEra].speed-1)*100) + '%'}</div>
          <ResidentWardrobe key={selectedVillager.id + ':' + era} person={selectedVillager} era={era}/>
          <div className="thought-quote">“{selectedVillager.thought}”</div>

          <div className="stats-grid">
            <div className="mini-stat">
              <span>参与建设</span>
              <strong>{selectedVillager.buildingsHelped} 次</strong>
            </div>
            <div className="mini-stat">
              <span>采集贡献</span>
              <strong>{selectedVillager.resourcesGathered} 份</strong>
            </div>
          </div>

          {(selectedVillager.partnerName || selectedVillager.children.length > 0 || selectedVillager.friends.length > 0) && (
            <div className="family-box">
              {selectedVillager.partnerName && (
                <div className="meta-line">
                  <Heart size={11} style={{ display: 'inline', marginRight: 4, color: '#ff8da1' }} />
                  伴侣：<strong>{selectedVillager.partnerName}</strong>
                </div>
              )}
              {selectedVillager.children.length > 0 && (
                <div className="meta-line">子女：{selectedVillager.children.join('、')}</div>
              )}
              {selectedVillager.friends.length > 0 && (
                <div className="meta-line">好友：{selectedVillager.friends.slice(0, 4).join('、')}</div>
              )}
            </div>
          )}

          <div className="meter-row">
            <span style={{ width: 28 }}>健康</span>
            <div className="meter-track">
              <div
                className="meter-fill"
                style={{
                  width: `${Math.round(selectedVillager.health)}%`,
                  background: selectedVillager.health > 50 ? '#86db9d' : '#f28274',
                }}
              />
            </div>
            <span style={{ width: 28, textAlign: 'right' }}>{Math.round(selectedVillager.health)}</span>
          </div>

          <div className="meter-row">
            <span style={{ width: 28 }}>心情</span>
            <div className="meter-track">
              <div
                className="meter-fill"
                style={{
                  width: `${Math.round(selectedVillager.mood)}%`,
                  background: 'linear-gradient(90deg, #e5b567, #f5e296)',
                }}
              />
            </div>
            <span style={{ width: 28, textAlign: 'right' }}>{Math.round(selectedVillager.mood)}</span>
          </div>

          {selectedVillager.diary.length > 0 && (
            <div className="diary-box">
              <div className="diary-title">人生小记</div>
              {selectedVillager.diary.slice(0, 3).map((d, idx) => (
                <div key={idx} className="diary-line">
                  · {d}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {selectedBuilding && (
        <div className="panel-card">
          <div className="panel-header">
            <div className="panel-title">
              <span className="panel-name">{buildingDisplayName(selectedBuilding)}</span>
            </div>
            <div className="panel-header-actions">
              <button
                type="button"
                className="icon-btn"
                onClick={() => onFocusBuilding(selectedBuilding)}
                title="拉近特写镜头欣赏这座建筑"
              >
                <Crosshair size={12} />
                特写
              </button>
              <button type="button" className="icon-btn" onClick={onCloseBuilding} aria-label="关闭建筑卡">
                <X size={13} />
              </button>
            </div>
          </div>
          <div className="meta-line">
            {selectedBuilding.progress < 1
              ? `正在协力施工：${Math.round(selectedBuilding.progress * 100)}%`
              : `落成于第 ${selectedBuilding.builtDay} 天`}
          </div>
          {facility && selectedBuilding.progress >= 1 && <div className="meta-line">现有设施 · {facility}</div>}
          {selectedBuilding.wear !== undefined && <div className="meta-line">
            磨损 {selectedBuilding.wear}% · {selectedBuilding.wear >= 60 ? '待修缮，可在年鉴的兴衰曲线中安排' : '维护良好'}
          </div>}
          {selectedBuilding.kind === 'house' && selectedBuilding.level < 6 && (
            <div className="meta-line" style={{ marginTop: 4 }}>
              {selectedBuilding.level < 4 ? '四级时，根据住户和周边街区确定宅院样式。' : '扩建时保留原有宅院样式，增加庭院细节。'}
            </div>
          )}
          {selectedBuilding.homeHistory?.slice(0, 3).map((line, i) => (
            <div className="meta-line" key={i}>{line}</div>
          ))}
          {selectedBuilding.kind === 'clinic' && (
            <div className="meta-line" style={{ marginTop: 4 }}>
              累计治愈病患：<strong>{selectedBuilding.curedCount ?? 0}</strong> 人次
            </div>
          )}
          {buildingResidents.length > 0 && (
            <div className="family-box" style={{ marginTop: 8 }}>
              <div className="diary-title" style={{ marginBottom: 4 }}>
                本户居民（{buildingResidents.length} 人）
              </div>
              <div className="resident-chip-row">
                {buildingResidents.map((res) => (
                  <button
                    key={res.id}
                    type="button"
                    className="resident-chip-btn"
                    onClick={() => onFocusVillager(res.id)}
                    title="点击查看履历并飞镜跟随"
                  >
                    <span className="color-dot" style={{ background: res.tunicColor }} />
                    <span>{res.name}</span>
                    <span className="resident-chip-role">{roleLabel(res.role)}</span>
                  </button>
                ))}
              </div>
              {buildingPets.length > 0 && (
                <div className="resident-chip-row" style={{ marginTop: 5 }}>
                  {buildingPets.map((pet) => (
                    <button
                      key={pet.id}
                      type="button"
                      className="resident-chip-btn pet"
                      onClick={() => onFocusPet(pet.id)}
                      title="点击查看这只萌宠"
                    >
                      <PawPrint size={10} />
                      <span>{pet.name}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          {selectedBuilding.note ? (
            <div className="thought-quote" style={{ marginBottom: 2 }}>
              {selectedBuilding.note}
            </div>
          ) : (
            <div className="thought-quote" style={{ marginBottom: 2 }}>
              建造署名：{selectedBuilding.builtBy.length > 0 ? selectedBuilding.builtBy.join('、') : '初代拓荒居民'}
            </div>
          )}
        </div>
      )}

      {showChronicle && (
        <div className="panel-card">
          <div className="panel-header">
            <div className="panel-title">微境编年史（永久存档）</div>
            <button type="button" className="icon-btn" onClick={onCloseChronicle} aria-label="关闭编年史">
              <X size={13} />
            </button>
          </div>
          <div className="chronicle-list">
            {chronicle.map((entry) => (
              <div key={entry.id} className={`chronicle-item ${entry.tone}`}>
                <span className="chronicle-time">
                  D{entry.day}·{SEASON_LABEL[entry.season]}
                </span>
                <span>{entry.text}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
