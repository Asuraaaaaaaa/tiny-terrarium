import { craft, delayReason, localEra, residentEra } from '../world/evolution';
import { ERA_METADATA } from '../world/types';
import { frontierStatus } from '../world/frontier';
import { populationRoom } from '../world/households';
import { MAX_POPULATION, MIN_POPULATION, populationCap, sizeLevel, tribeSizes, validPopulationCap } from '../world/tribeSize';
import { useState, type ReactNode } from 'react';
import { BookOpen, Hammer, MapPin, Sparkles } from 'lucide-react';
import { buildingDisplayName, eraGoals } from '../world/civilization';
import { availableWorks, workStatus } from '../world/heritage';
import { ageingSites, districts, prosperityFactors, repairCost } from '../world/renewal';
import { chances, townStage, workIds, works, type Chance, type Work } from '../world/society';
import type { WorldState } from '../world/types';
import './civic.css';

export type CivicAction = { type: 'repair' | 'visit'; id: string } | { type: 'start'; id: Work } |
  { type: 'pause' | 'expand' } | { type: 'accept'; id: Chance } | { type: 'size'; limit: number };

function TribeSizeSettings({ w, act }: { w: WorldState; act?: (action: CivicAction) => void }) {
  const cap = populationCap(w);
  const [draft, setDraft] = useState(String(cap));
  const value = Number(draft);
  const valid = validPopulationCap(value);
  const grid = tribeSizes[sizeLevel({ populationCap: valid ? value : cap })].grid;
  const reserved = w.incomingResidents ?? 0;
  return <div className="tribe-size">
    <div className="civic-line">
      <b>{w.tribeName} · 人口上限 {cap} 人</b>
      {act && <form onSubmit={e => {
        e.preventDefault();
        if (valid && value !== cap) act({ type: 'size', limit: value });
      }}>
        <label>自定义（{MIN_POPULATION}～{MAX_POPULATION}）<input type="number" aria-label="人口上限" min={MIN_POPULATION} max={MAX_POPULATION}
          required value={draft} onChange={e => setDraft(e.target.value)}/> 人</label>
        <button className="icon-btn" disabled={!valid || value === cap}>应用</button>
      </form>}
    </div>
    {act && <div className="size-presets" role="group" aria-label="部落规模">
      {tribeSizes.map(s => <button key={s.limit} type="button" aria-pressed={cap === s.limit}
        onClick={() => { setDraft(String(s.limit)); act({ type: 'size', limit: s.limit }); }}>
        {s.name} · {s.limit} 人<small>{s.grid} × {s.grid}</small>
      </button>)}
    </div>}
    <div aria-live="polite">
      {!valid ? <span className="size-warning">请输入 {MIN_POPULATION}～{MAX_POPULATION} 之间的整数。</span> :
        <>{value !== cap ? '应用后' : ''}{w.gridW > grid
          ? <>保留现有 {w.gridW} × {w.gridH} 领土和居民，停止开拓新区。</>
          : <>最多开拓至 {grid} × {grid}，保留已有居民。</>}
          调整上限不会改变镜头。</>}
      {reserved > 0 && <div>已为在途的 {reserved} 人保留名额。</div>}
      {w.villagers.length + reserved >= cap &&
        <div className="size-warning">已达到人口上限，暂停出生、招募和新迁入。</div>}
    </div>
  </div>;
}

export function CivicPanel({ world: w, act, children }: {
  world: WorldState; act?: (action: CivicAction) => void; children: ReactNode;
}) {
  const [page, setPage] = useState(0);
  const s = w.society, p = s.project, offer = s.opportunity;
  const tools = localEra(w,0);
  const field = localEra(w,1);
  const streets = localEra(w,3);
  const goals = eraGoals(w);
  const changed = w.villagers.filter(v => residentEra(w,v) === tools).length;
  const pause = delayReason(w);
  const { site, reason, level } = frontierStatus(w);
  const room = populationRoom(w);
  const worn = ageingSites(w), f = prosperityFactors(w);
  const available = availableWorks(w);
  const status = workStatus(w);
  const previous = w.history.at(-2)?.prosperity;
  const growth = typeof previous === 'number' ? s.rating - previous : 0;
  const quarter = districts(w).sort((a,b) => Number(b.id === s.quarter) - Number(a.id === s.quarter));
  const where = (id: string) => act && <button type="button" className="icon-btn" onClick={() => act({ type:'visit', id })}>
    <MapPin size={12}/>看现场</button>;
  return <div className="almanac-body civic-body">
    <section className={'civic-score' + (s.rating < 55 ? ' low' : '')}>
      <div className="civic-line"><strong>繁荣度 {s.rating} · {townStage(s.rating)}</strong>
        <span>{growth ? `较昨日 ${growth > 0 ? '+' : ''}${growth}　` : ''}已修缮 {s.repairs} 次</span></div>
      <div className="civic-bar"><i style={{ width: s.rating + '%' }}/></div>
      <div>粮食 {f.reserves}/24　民心与健康 {f.health}/35　安居 {f.homes}/20　建材 {f.materials}/21</div>
      <div>{s.unrest > 0 && `灾后不安 −${s.unrest}　`}{f.wear > 0 && `失修 −${f.wear}　`}
        {s.rating < 35 ? '减产两成，暂缓招徕旅人' : s.rating < 55 ? '优先安居，长期工程暂缓' :
          s.rating >= 78 ? '产量提高一成' : '居民生活有序'}{s.harvestUntil > w.dayCount && ' · 稻种增产中'}</div>
    </section>
    <section className="civic-score">
      <TribeSizeSettings key={populationCap(w)} w={w} act={act}/>
      <div className="civic-line"><strong>领土 {w.gridW} × {w.gridH} · 新区 {level}/3</strong>
        <span>居民 {w.villagers.length} 人 · 可再定居 {Math.max(0,room.automatic-w.villagers.length)} 人 · 猫狗 {w.pets.length}/{Math.max(room.petLimit,w.pets.length)}</span></div>
      {site && <div className="civic-line"><span>{site.name} · 木 {site.wood}、石 {site.stone} · {reason || '下次规划自动开拓'}</span>
        {act && <button className="icon-btn" disabled={!!reason} onClick={() => act({ type: 'expand' })}>立即开拓</button>}</div>}
      {!site && <div className="meta-line">东湾林场、南岸梯田和远岬新城已通路</div>}
    </section>
    <section className="civic-score" aria-label="时代演进">
      <div className="civic-line">
        <b>时代 {w.era} · {ERA_METADATA[w.era].name}</b>
        <span>{w.transition ? (pause || '正在翻新 · ' + w.transition.day + '/3 天') : '已完成翻新'}</span>
      </div>
      <div>{craft[tools].name}工具 · {tools === 1 ? '基础工效' : '工效 +' + Math.round((craft[tools].speed-1)*100) + '%'}　{craft[field].field} · {craft[streets].street}</div>
      {w.transition && <>
        <div className="civic-bar"><i style={{ width: w.transition.day/3*100 + '%' }}/></div>
        <div>正在翻新至时代 {tools} · 已换装 {changed}/{w.villagers.length} 人 · 下一步{['农田与畜牧','公共设施','街道与桥梁'][w.transition.day]}</div>
        <div>按住房条件分批送达。灾时暂停，物资紧缺或繁荣度低时最多延缓两天。</div>
      </>}
      {goals.length>0 ? <div className="era-goals">
        <strong>迈向{ERA_METADATA[(w.era+1) as keyof typeof ERA_METADATA].name} · {goals.filter(g=>g.done).length}/{goals.length} 项</strong>
        {goals.map(g=><div className={g.done?'met':''} key={g.title}>
          <span>{g.done?'✓':'○'}　{g.title}</span>
          <progress value={Math.min(g.current,g.required)} max={g.required} aria-label={g.title}/>
          <span title={'当前 '+g.current+'，需要 '+g.required}>{Math.min(g.current,g.required)}/{g.required}</span>
        </div>)}
      </div> : <div className="era-goals">已到达最高时代 · 浮空秘境</div>}
    </section>
    {offer && <div className="civic-line civic-chance">
      <div><b><Sparkles size={13}/> {chances[offer.id].name}</b>　{chances[offer.id].benefit}
        <div>{chances[offer.id].text} {w.crisis.active ? '灾后再议。' : `第 ${offer.expires} 天居民自行安排。`}</div>
      </div>
      {act && <button type="button" className="icon-btn" disabled={!!w.crisis.active ||
        (offer.id === 'plans' && (!p || s.pause)) || (offer.id === 'artisans' && !worn.length)}
        onClick={() => act({type:'accept', id: offer.id})}>把握机遇</button>}
    </div>}
    <div className="civic-tabs">
      {['街区与趋势', '长期工程', '部落记忆'].map((name,i) => <button type="button" key={name}
        className={'icon-btn' + (i === page ? ' active' : '')} aria-pressed={page === i} onClick={() => setPage(i)}>{name}</button>)}
    </div>
    {page === 0 && <>
      {quarter.length > 0 && <div className="civic-districts">{quarter.map(q =>
        <div key={q.id} style={{ borderColor: q.color }}>
          <b>{q.name}{s.quarter === q.id && ' · 开集'}</b>
          <div>{q.residents} 人居住 · {q.worn ? q.worn + ' 处待修' : '屋舍完好'}</div>
        </div>)}</div>}
      <div><b>房屋养护 · {worn.length} 处待修</b>　居民每天自动养护，灾中暂停。</div>
      {worn.map(b => {
        const cost = repairCost(w, b);
        return <div className="civic-line" key={b.id}><span>{buildingDisplayName(b)} · 磨损 {b.wear}%</span>
          <div className="studio-row">{where(b.id)}
            {act && <button type="button" className="icon-btn" disabled={!!w.crisis.active || b.burning > 0 ||
              w.resources.wood < cost.wood || w.resources.stone < cost.stone}
              onClick={() => act({type:'repair', id: b.id})}>修缮 · 木 {cost.wood} 石 {cost.stone}</button>}
          </div></div>;
      })}
      {children}
    </>}
    {page === 1 && <>
      <div className="civic-line">
        <span>已完成 {s.finished.length} / 3　{status || '居民每日备料，按阶段施工'}</span>
        {act && w.era >= 5 && s.finished.length < 3 && <button type="button" className="icon-btn"
          onClick={() => act({ type:'pause' })}>{s.pause ? '恢复工程' : '暂停工程'}</button>}
      </div>
      {[...workIds].sort((a,b) => Number(b === p?.id) - Number(a === p?.id)).map(id => {
        const done = s.finished.find(f => f.id === id);
        const spec = works[id], current = p?.id === id;
        const step = current ? Math.floor(p.days * 3 / spec.days) : 0;
        return <section key={id} className={'civic-work' + (current ? ' current' : '')}>
          <div className="civic-line"><b><Hammer size={13}/> {spec.name}</b>
            {current ? <span>{spec.stages[step]} · {p.days} / {spec.days} 天</span> :
              done ? <span>第 {done.day} 天落成</span> : <span>{spec.days} 个施工日</span>}</div>
          {current && <div className="civic-bar"><i style={{ width: (100 * p.days / spec.days) + '%' }}/></div>}
          <div className="civic-line"><span>{spec.effect}</span>
            {current ? where(p.site) : done?.site ? where(done.site) :
              !p && !done && act && w.era >= 5 && <button className="icon-btn" type="button"
                disabled={!!w.crisis.active || !available.includes(id)} onClick={() => act({type:'start',id})}>
                {available.includes(id) ? '优先开工' : '尚无选址'}</button>}</div>
          {!done && <div>每天消耗木 {spec.wood}、石 {spec.stone}</div>}
        </section>;
      })}
      <p>建设时保留 35 木、25 石，至少需要 65 粮。暂停后保留进度。空闲时居民会自行选址。</p>
    </>}
    {page === 2 && <>
      <div className="civic-line"><b><BookOpen size={14}/> 岁月留痕</b><span>最近 40 件大事</span></div>
      {!s.memories.length && <p>从今天起，家族新生、部落往来与城镇变迁会记在这里。</p>}
      {s.memories.map((m, i) => <article className="civic-note" key={i}>
        <span>第 {m.day} 天</span><b>{{people:'家族', town:'城镇', voyage:'往来', work:'工程', chance:'机遇'}[m.kind]}</b>
        <span>{m.text}</span></article>)}
    </>}
  </div>;
}
