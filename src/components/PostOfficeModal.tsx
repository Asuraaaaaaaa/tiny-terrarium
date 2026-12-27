import { useState } from 'react';
import { Gift, Mail, Send, Sparkles, Trophy, X } from 'lucide-react';
import { roleLabel } from '../world/civilization';
import { RELIC_CATALOG } from '../world/postoffice';
import {
  NEIGHBORHOOD_META,
  SEASON_LABEL,
  type PostcardGiftKind,
  type WorldState,
} from '../world/types';

interface PostOfficeModalProps {
  world: WorldState;
  onReplyPostcard: (postcardId: string, gift: PostcardGiftKind) => void;
  onRequestPostcard: () => void;
  onClose: () => void;
}

const GIFT_LABELS: Record<PostcardGiftKind, string> = {
  starlight: '已回赠一束星光 ✨',
  pastry: '已寄送一篮点心 🥐',
  letter: '已送出一封回信 ✉️',
};

const RARITY_LABEL = {
  common: '日常珍藏',
  rare: '稀有奇物',
  legendary: '传世奇观',
};

export function PostOfficeModal({
  world,
  onReplyPostcard,
  onRequestPostcard,
  onClose,
}: PostOfficeModalProps) {
  const [tab, setTab] = useState<'mail' | 'museum'>('mail');
  const ownedMap = new Map(world.relics.map((r) => [r.catalogId, r]));

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="newspaper-modal" onClick={(e) => e.stopPropagation()}>
        <div className="newspaper-masthead">
          <div>
            <div className="newspaper-title">
              <Mail size={16} color="#e5b567" />
              微境邮局 · 明信片与奇物藏馆
            </div>
            <div className="meta-line">
              共收到 {world.postcards.length} 张居民手写明信片 · 已收集 {world.relics.length} / {RELIC_CATALOG.length} 件微境奇物
            </div>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭邮局">
            <X size={14} />
          </button>
        </div>

        <div className="newspaper-controls">
          <div className="tab-strip" style={{ borderBottom: 'none', paddingBottom: 0 }}>
            <button
              type="button"
              className={`icon-btn ${tab === 'mail' ? 'active' : ''}`}
              onClick={() => setTab('mail')}
            >
              <Mail size={12} />
              居民信箱 ({world.postcards.length})
            </button>
            <button
              type="button"
              className={`icon-btn ${tab === 'museum' ? 'active' : ''}`}
              onClick={() => setTab('museum')}
            >
              <Trophy size={12} />
              微境藏馆 ({world.relics.length}/{RELIC_CATALOG.length})
            </button>
          </div>

          {tab === 'mail' && (
            <button type="button" className="icon-btn active" onClick={onRequestPostcard}>
              <Sparkles size={12} />
              摇一摇邮筒收新信
            </button>
          )}
        </div>

        {tab === 'mail' && (
          <div className="almanac-body">
            {world.postcards.length === 0 ? (
              <div className="meta-line" style={{ padding: 24, textAlign: 'center' }}>
                邮筒暂时空空的，点击右上角「摇一摇邮筒」听听居民们的近况吧！
              </div>
            ) : (
              world.postcards.map((card) => {
                const hood = NEIGHBORHOOD_META[card.neighborhood];
                return (
                  <article
                    key={card.id}
                    className="postcard-item"
                    style={{ borderLeftColor: card.accentColor }}
                  >
                    <div className="postcard-head">
                      <div className="postcard-meta">
                        <span className="postcard-stamp" title="微境纪念邮票">
                          {card.stamp}
                        </span>
                        <div>
                          <div className="news-headline">{card.title}</div>
                          <div className="meta-line">
                            来自 <strong>{card.senderName}</strong>（{roleLabel(card.senderRole)} · {hood.name}）· 第 {card.day} 天 {SEASON_LABEL[card.season]}
                          </div>
                        </div>
                      </div>
                    </div>

                    <p className="postcard-body">“{card.message}”</p>

                    <div className="postcard-actions">
                      {card.repliedGift ? (
                        <span className="replied-badge">
                          <Send size={11} />
                          {GIFT_LABELS[card.repliedGift]}
                        </span>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="icon-btn"
                            onClick={() => onReplyPostcard(card.id, 'starlight')}
                          >
                            <Sparkles size={11} />
                            回赠星光
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            onClick={() => onReplyPostcard(card.id, 'pastry')}
                          >
                            <Gift size={11} />
                            寄送点心
                          </button>
                          <button
                            type="button"
                            className="icon-btn active"
                            onClick={() => onReplyPostcard(card.id, 'letter')}
                          >
                            <Send size={11} />
                            手写回信
                          </button>
                        </>
                      )}
                    </div>
                  </article>
                );
              })
            )}
          </div>
        )}

        {tab === 'museum' && (
          <div className="almanac-body">
            <div className="relic-grid">
              {RELIC_CATALOG.map((item) => {
                const found = ownedMap.get(item.id);
                return (
                  <div
                    key={item.id}
                    className={`relic-card ${found ? `owned ${item.rarity}` : 'locked'}`}
                  >
                    <div className="relic-top">
                      <span className="relic-icon">{found ? item.icon : '❓'}</span>
                      <span className={`rarity-pill ${item.rarity}`}>{RARITY_LABEL[item.rarity]}</span>
                    </div>
                    <div className="relic-name">{found ? item.name : '未发现的奇物'}</div>
                    {found ? (
                      <>
                        <div className="relic-flavor">{item.flavor}</div>
                        <div className="relic-found-meta">
                          第 {found.discoveredDay} 天 · {found.discoveredBy} 发现
                        </div>
                      </>
                    ) : (
                      <div className="relic-hint">线索：{item.sourceHint}</div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
