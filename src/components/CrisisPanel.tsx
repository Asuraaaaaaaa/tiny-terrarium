import { Crosshair, ShieldCheck, Sparkles, TriangleAlert } from 'lucide-react';
import { likelyRisks } from '../world/crisis';
import { defenses, hazards, modes, phases, type WorldMode } from '../world/hazards';
import type { WorldState } from '../world/types';
import './crisis.css';

export interface CrisisActions {
  changeMode: (mode: WorldMode) => void;
  visit: () => void;
  help: () => void;
}

export function CrisisPanel({ world, actions, readOnly }: {
  world: WorldState;
  actions: CrisisActions;
  readOnly: boolean;
}) {
  const { mode, active: c, history, defenses: works } = world.crisis;
  const protectedVillage = world.dayCount < 5 || world.villagers.length < 7;
  const risk = !c && !protectedVillage && mode !== 'peaceful' ? likelyRisks(world).slice(0, 3) : [];
  const spec = c && hazards[c.kind];
  const crew = world.villagers.filter(v => v.task === 'respond');
  const status = mode === 'peaceful' ? '世外桃源' : protectedVillage ? '新村庇护' : history.length && world.crisis.wait > (mode === 'harsh' ? 230 : 500) ? '休养生息' : '村庄安定';
  return (
    <div className="almanac-body crisis-panel">
      <section className={`crisis-report ${c?.phase ?? ''}`}>
        <div className="crisis-line">
          <strong>{c && c.phase !== 'rebuilding' ? <TriangleAlert size={16}/> : <ShieldCheck size={16}/>}
            {spec && c ? spec.name + ' · ' + phases[c.phase] : status}
          </strong>
          <span>{c ? `第 ${c.day} 天起 · ${['', '轻度', '中度', '重度'][c.severity]}` : world.tribeName}</span>
        </div>
        {c && spec ? <>
          <p>{c.phase === 'warning' ? spec.warning : c.phase === 'response' ? spec.impact + '。普通施工暂停。' :
            `居民正在修复受灾区域，完善${defenses[spec.defense]}。完工后恢复生产。`}</p>
          {c.evacuated.length > 0 && c.phase === 'warning' && <p>{c.evacuated.length} 位居民正前往广场避险。</p>}
          {c.losses && <p>{c.losses}{c.aidFrom && ' · ' + c.aidFrom + '已支援'}</p>}
          <div className="crisis-meter" role="progressbar" aria-label={phases[c.phase]} aria-valuemin={0} aria-valuemax={100}
            aria-valuenow={Math.round(100 * (1 - c.remaining / c.duration))}>
            <div style={{width: (100 * (1 - c.remaining / c.duration)) + '%'}}/>
          </div>
          <div className="crisis-line">
            <span>{c.phase === 'warning' ? `约 ${Math.ceil(c.remaining)} 秒后到来` :
              `${crew.length} 人出勤 · ${Math.round(100 * (1 - c.remaining / c.duration))}%`}</span>
            <div>
              <button type="button" className="icon-btn" onClick={actions.visit}><Crosshair size={13}/>看现场</button>
              {!readOnly && <button type="button" disabled={c.relief} className="icon-btn" onClick={actions.help}
                title="金穗归仓会补充物资。预警时可减轻损失，灾后可加快进度。每次危机限一次。">
                <Sparkles size={13}/>{c.relief ? '已支援' : '神迹支援'}
              </button>}
            </div>
          </div>
        </> : <p>{mode === 'peaceful' ? '部落没有重大灾情，居民照常生活。' : protectedVillage ?
          '到第 5 天且居民达到 7 人，部落才会遇到重大危机。' :
          '居民会自动避险、救援和重建。' + (risk.length ? '近期需防范' + risk.map(r => hazards[r.kind].name).join('、') + '。' : '')}</p>}
      </section>
      <div className="crisis-line"><strong>演化模式</strong><span>{readOnly ? '仅供查看' : '仅影响当前部落'}</span></div>
      <div className="crisis-modes">
        {(Object.keys(modes) as WorldMode[]).map(id => (
          <button type="button" key={id} className={'icon-btn' + (mode === id ? ' active' : '')}
            title={modes[id].detail} disabled={readOnly} aria-pressed={mode === id} onClick={() => actions.changeMode(id)}>
            {modes[id].name}
          </button>
        ))}
      </div>
      <p>{modes[mode].detail}{mode !== 'peaceful' && ' 离线时只处理已有灾情。'}</p>
      <div className="crisis-line"><strong>防灾设施</strong><span>{works.length} / {Object.keys(defenses).length}</span></div>
      <p>{works.length ? works.map(d => defenses[d.kind]).join(' · ') : '灾后由居民增设。再遇同类危机时，能减轻损失。'}</p>
      <div className="crisis-line"><strong>灾情记录</strong><span>最近 12 次</span></div>
      {!history.length && <p>尚无记录。预警与救援的经过也会写进编年史。</p>}
      {history.map((h,i) => <div className="crisis-entry" key={i}>
        <span>第 {h.day} 天</span><div><b>{hazards[h.kind].name}</b><p>{h.result}</p></div>
      </div>)}
    </div>
  );
}
