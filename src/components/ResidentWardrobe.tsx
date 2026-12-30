import { useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown, Shirt } from 'lucide-react';
import { drawFitting } from '../render/actorVillager';
import { eraAttire } from '../render/eraAttire';
import { craft } from '../world/evolution';
import { ERA_METADATA, type EraId, type Villager } from '../world/types';

function Fitting({ person, era }: { person: Villager; era: EraId }) {
  const ref = useRef<HTMLCanvasElement>(null);
  // The HUD supplies a new snapshot during walks. Only repaint the still
  // when an input to the costume or silhouette changes.
  useLayoutEffect(() => {
    const c = ref.current?.getContext('2d');
    if (!c) return;
    c.clearRect(0, 0, 180, 300);
    c.save();
    c.translate(104, 278);
    c.scale(9, 9);
    drawFitting(c, person, era);
    c.restore();
  }, [era, person.appearance, person.role, person.stage, person.name, person.hairColor, person.skinColor, person.tunicColor]);
  return <canvas ref={ref} width={180} height={300} aria-hidden="true"/>;
}

export function ResidentWardrobe({ person, era }: { person: Villager; era: EraId }) {
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState(era);
  const outfit = eraAttire[preview];
  return (
    <details className="wardrobe" onToggle={e => {
      setOpen(e.currentTarget.open);
      if (!e.currentTarget.open) setPreview(era);
    }}>
      <summary>
        <Shirt size={13}/>日常衣装 · {eraAttire[era].name}
        <span>七代图鉴</span><ChevronDown size={13}/>
      </summary>
      {open && <>
        <div className="wardrobe-look" aria-live="polite">
          <Fitting person={person} era={preview}/>
          <div>
            <small>{preview === era ? '当前' : '预览'} · 时代 {preview}　{ERA_METADATA[preview].name}</small>
            <strong>{outfit.name}</strong>
            <p>{outfit.detail}</p>
            <p>{craft[preview].name}工具 · {craft[preview].field}</p>
          </div>
        </div>
        <div className="wardrobe-eras" role="group" aria-label="预览各时代衣装">
          {Object.values(ERA_METADATA).map(({ id, name }) =>
            <button key={id} type="button" aria-pressed={preview === id}
              aria-label={`时代 ${id} ${name} · ${eraAttire[id].name}${id === era ? '（当前）' : ''}`}
              title={name + ' · ' + eraAttire[id].name} onClick={() => setPreview(id)}>
              <Fitting person={person} era={id}/>
              {id === era ? '当前' : id}
            </button>)}
        </div>
      </>}
    </details>
  );
}
