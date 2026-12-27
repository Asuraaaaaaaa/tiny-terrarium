import { useState } from 'react';
import { Award, Heart, Newspaper, PartyPopper, PawPrint, Sparkles, X } from 'lucide-react';
import { getActiveNeighborhoods } from '../world/communityNews';
import {
  NEIGHBORHOOD_META,
  SEASON_LABEL,
  type NeighborhoodId,
  type WorldState,
} from '../world/types';

interface NewspaperModalProps {
  world: WorldState;
  onLikeNews: (newsId: string) => void;
  onGenerateFreshGossip: () => void;
  onRunAwards: () => void;
  onSpawnStrayPet: () => void;
  onStartCommunityEvent: () => void;
  onTriggerWedding: () => void;
  onClose: () => void;
}

export function NewspaperModal({
  world,
  onLikeNews,
  onGenerateFreshGossip,
  onRunAwards,
  onSpawnStrayPet,
  onStartCommunityEvent,
  onTriggerWedding,
  onClose,
}: NewspaperModalProps) {
  const [filterHood, setFilterHood] = useState<'all' | NeighborhoodId>('all');
  const activeHoods = getActiveNeighborhoods(world);

  const visibleNews =
    filterHood === 'all'
      ? world.communityNews
      : world.communityNews.filter((n) => n.neighborhood === filterHood);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="newspaper-modal" onClick={(e) => e.stopPropagation()}>
        <div className="newspaper-masthead">
          <div>
            <div className="newspaper-title">
              <Newspaper size={16} color="#e5b567" />
              微境社区早报 · 邻里八卦与萌宠周刊
            </div>
            <div className="meta-line">
              第 {world.dayCount} 天 · {SEASON_LABEL[world.season]} · {activeHoods.length} 个活跃小区 ·{' '}
              {world.pets.length} 只猫狗居民（其中 {world.pets.filter((p) => p.status === 'stray').length} 只待收养流浪萌宠）
            </div>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭早报">
            <X size={14} />
          </button>
        </div>

        <div className="newspaper-controls">
          <div className="tab-strip" style={{ borderBottom: 'none', paddingBottom: 0 }}>
            <button
              type="button"
              className={`icon-btn ${filterHood === 'all' ? 'active' : ''}`}
              onClick={() => setFilterHood('all')}
            >
              全部小区 ({world.communityNews.length})
            </button>
            {activeHoods.map((hood) => {
              const meta = NEIGHBORHOOD_META[hood];
              const resCount = world.villagers.filter((v) => v.neighborhood === hood).length;
              const petCount = world.pets.filter((p) => p.neighborhood === hood).length;
              return (
                <button
                  key={hood}
                  type="button"
                  className={`icon-btn ${filterHood === hood ? 'active' : ''}`}
                  onClick={() => setFilterHood(hood)}
                  title={`${meta.vibe} · ${resCount}人 / ${petCount}宠`}
                >
                  <span className="color-dot" style={{ background: meta.color }} />
                  {meta.name}
                </button>
              );
            })}
          </div>

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button type="button" className="icon-btn active" onClick={onGenerateFreshGossip}>
              <Sparkles size={12} />
              打听新鲜八卦
            </button>
            <button
              type="button"
              className="icon-btn active"
              onClick={onStartCommunityEvent}
              title="在活跃小区开启一场露天电影 / 深夜烧烤 / 河灯夜市 / 民谣音乐会 / 蒸汽发明展！"
            >
              <PartyPopper size={12} />
              办社区夜生活
            </button>
            <button
              type="button"
              className="icon-btn active"
              onClick={onTriggerWedding}
              title="为一对适龄居民在广场花门下举办浪漫森林婚礼！"
            >
              <Heart size={12} />
              举办森林婚礼
            </button>
            <button type="button" className="icon-btn active" onClick={onSpawnStrayPet}>
              <PawPrint size={12} />
              招来流浪猫狗
            </button>
            <button type="button" className="icon-btn" onClick={onRunAwards}>
              <Award size={12} />
              小区评比
            </button>
          </div>
        </div>

        <div className="almanac-body">
          {visibleNews.length === 0 ? (
            <div className="meta-line" style={{ padding: 20, textAlign: 'center' }}>
              这个小区刚刚平静开张，点上方「打听新鲜八卦」听听邻里聊些什么吧！
            </div>
          ) : (
            visibleNews.map((item) => {
              const meta = NEIGHBORHOOD_META[item.neighborhood];
              return (
                <article key={item.id} className={`news-card ${item.category}`}>
                  <div className="news-card-top">
                    <span className="hood-badge" style={{ borderColor: meta.color, color: meta.color }}>
                      {meta.name} · {meta.tag}
                    </span>
                    <span className="chronicle-time">
                      D{item.day} {item.clock}
                    </span>
                  </div>
                  <h4 className="news-headline">{item.headline}</h4>
                  <p className="news-body">{item.body}</p>
                  <div className="news-footer">
                    <button
                      type="button"
                      className="like-btn"
                      onClick={() => onLikeNews(item.id)}
                      title="点赞这条八卦（该小区居民会收到夸奖并提升心情！）"
                    >
                      <Heart size={12} />
                      {item.likes} 人觉得有趣
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
