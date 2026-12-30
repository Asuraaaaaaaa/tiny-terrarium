import { useEffect, useLayoutEffect, useRef } from 'react';
import { attireFor } from '../render/eraAttire';
import { coat, portrait } from '../render/actorWardrobe';
import { Axe, Backpack, Bird, BookOpen, Bug, Cog, Fish, Hammer, Leaf, PawPrint, Pickaxe, Shield, Wheat } from 'lucide-react';
import { drawGarden } from '../render/garden';
import { getSprite, loadIllustrations, paint } from '../render/illustrations';
import { buildingDesign } from '../render/villageArt';
import { plannedBuilding } from '../render/workshopPreview';
import type { Plan } from '../world/townEditor';
import type { Building, EraId, Garden, Villager, VillagerRole, Wildlife, WorldState } from '../world/types';

const jobs = {
  builder:Hammer, farmer:Wheat, healer:Leaf, guard:Shield, miner:Pickaxe,
  lumberjack:Axe, scholar:BookOpen, engineer:Cog, pioneer:Backpack,
};

export function JobArt({role}:{role:VillagerRole}) {
  const Icon = jobs[role];
  return <Icon size={16}/>;
}

export function WildlifeArt({kind}:{kind:Wildlife['kind']}) {
  const Icon = kind==='koi' ? Fish : ['firefly','butterfly'].includes(kind) ? Bug
    : ['bird','heron','duck','chicken'].includes(kind) ? Bird : PawPrint;
  return <Icon size={16}/>;
}

// Reuse each resident's actual clothes and headwear. The workshop HUD also
// refreshes while they walk, so redraw only when their appearance changes.
export function ResidentArt({person:v,era}:{person:Villager;era:EraId}) {
  const ref=useRef<HTMLCanvasElement>(null);
  useLayoutEffect(()=>{
    const ctx=ref.current?.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0,0,64,64);
    ctx.save();
    ctx.translate(34,33);
    ctx.scale(5.7,5.7);
    ctx.lineCap=ctx.lineJoin='round';
    ctx.translate(0,2.6);
    const look=attireFor(v,era);
    coat(ctx,v,look,0,0);
    ctx.translate(0,-2.6);
    portrait(ctx,v,look,0,false);
    ctx.restore();
  },[era,v,v.role,v.stage,v.illness,v.hairColor,v.skinColor,v.tunicColor,v.appearance]);
  return <canvas className="resident-portrait" aria-hidden ref={ref} width={64} height={64}
    style={{backgroundColor:v.appearance.accentColor}}/>;
}

export function PlanArt({kind, world}:{kind:Plan; world:WorldState}) {
  return <BuildingArt building={plannedBuilding(kind,world)} world={world}/>;
}

export function BuildingArt({building, world}:{building:Building; world:WorldState}) {
  const ref=useRef<HTMLCanvasElement>(null);
  const [sheet,index]=buildingDesign(world,building);
  useEffect(()=>{
    let cancelled=false;
    void loadIllustrations().then(()=>{
      const c=ref.current?.getContext('2d'), sprite=getSprite(sheet,index);
      if (!c || !sprite || cancelled) return;
      const scale=Math.min(100/sprite.w,96/sprite.h);
      c.clearRect(0,0,100,100);
      paint(c,sprite,50,50+sprite.h*scale/2,sprite.w*scale,sprite.h*scale);
    });
    return ()=>{cancelled=true;};
  },[sheet,index]);
  return <canvas width={100} height={100} aria-hidden ref={ref}/>;
}

export function PlantArt({kind}:{kind:Garden}) {
  const ref=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    const canvas=ref.current;
    if (!canvas) return;
    let disposed=false;
    void loadIllustrations().then(()=>{
      const c=canvas.getContext('2d');
      if (!c || disposed) return;
      c.clearRect(0,0,100,92);
      const size=['cherry','maple','pine','ginkgo','frost'].includes(kind)?1.24:kind==='bamboo'?1.65:2.32;
      drawGarden(c,kind,{gx:3,gy:6},312,50,79,size,true,false);
    });
    return ()=>{disposed=true;};
  },[kind]);
  return <canvas width={100} height={92} ref={ref} aria-hidden/>;
}

const star='M0 -5 Q.6 -.8 4.5 0 Q.5 .9 0 5 Q-.6 .9 -4.5 0 Q-.5 -.6 0 -5Z';
const art = {
  watch:<>
    <path fill="#d29354" d="M6 38 19 24l4 4L10 42Q4 44 6 38Z"/>
    <path d="M9 38l10-10" fill="none" stroke="#fff1ad" strokeWidth="2"/>
    <circle cx="28" cy="18" r="15" fill="#bf804b" stroke="#ffe199" strokeWidth="2.5"/>
    <circle cx="28" cy="18" r="11.8" fill="#468996"/>
    <path fill="#24585e" d="m18 22 6-9 5 8 5-6 5 6a12 12 0 0 1-21 1Z"/>
    <path fill="#a9dfca" d="M18 23q7-3 20-1q-11 13-20 1Z"/>
    <path stroke="#fffacc" strokeWidth="2.8" d="M20 15q2-5 8-5" fill="none"/>
    <path d={star} transform="translate(40 8)" fill="#fffac9"/>
  </>,
  garden:<>
    <path fill="none" stroke="#94b85d" strokeWidth="3" d="M12 42Q20 27 33 15M17 34l-5-16"/>
    <path fill="#7aab57" d="M17 34Q1 27 6 13q15 4 11 21M18 34Q31 21 44 29 35 45 18 34"/>
    <path stroke="#cde489" fill="none" d="m9 20 7 11m6 3 16-3"/>
    <g transform="translate(29 16)">{[0,72,144,216,288].map((d,i)=>
      <ellipse key={d} cy="-7.5" rx="5.7" ry="8.1" transform={'rotate('+d+')'} fill={['#ffdbc5','#ffaca1','#e7807d','#f59286','#ffd8bc'][i]}/>)}
      <circle r="5.5" fill="#f6ad48"/><circle r="3" fill="#fff6b1"/></g>
    <path fill="#ffed9a" d="m5 41 8-4 6 6Z"/>
  </>,
  town:<>
    <path fill="#799859" d="M1 35 22 26 47 36 26 45Z"/>
    <path fill="#f9cf91" d="m9 20 10-11 11 10v17l-9 4-12-4Z"/>
    <path fill="#ba8154" d="M21 20h9v16l-9 4Z"/>
    <path fill="#b85337" d="M4 22 17 5l14 3 8 12-15 4-7-10-7 9Z"/>
    <path fill="#ef8854" d="M17 5l14 3 8 12-15 4Z"/>
    <path fill="#ffd088" d="M4 22 17 5 9 23Z"/>
    <path fill="#674131" d="M13 37v-8a3 3 0 1 1 6 0v10Z"/>
    <circle cx="16" cy="21" r="2" fill="#79463b"/>
    <path fill="#ffe4a2" d="m26 25 7-7 8 6v12l-8 3-7-2Z"/>
    <path fill="#44888c" d="m23 26 9-12 13 10-9 2-4-5-4 5Z"/>
    <path fill="#7d5a40" d="M31 30h4v5h-4Z"/><path d="M29 5v5" stroke="#ffdda6" strokeWidth="4"/>
  </>,
  friend:<>
    <path fill="#c7793b" d="M7 15 8 3l12 8 13-1 10-7-1 22Q46 43 24 43T7 15Z"/>
    <path fill="#fcbd70" d="m10 17 1-9 8 6q8-4 15-1l7-6-1 17q0 14-16 15Q7 38 10 17Z"/>
    <path fill="#ffe6b4" d="M9 24q9 7 14-6 5 11 17 7-4 15-16 15T9 24Z"/>
    <path d="M16 23q2-3 4 0m9 0q2-3 4 0m-13 5q2 4 4 1 3 3 5-1m-13 1-11-2m27 1 12-2" stroke="#573627" fill="none" strokeWidth="1.8"/>
    <path fill="#8f493b" d="M21 26h6l-3 4Z"/>
    <path d="M24 9Q14 4 19 1q3-2 5 1 4-4 6 0 2 3-6 7" fill="#ff817b"/>
  </>,
  meteor:<>
    <path fill="#6499d7" d="M15 23Q2 21 3 8q7 0 10 7Q15 8 22 7q1 8-6 12C46 2 54 35 32 37Q21 38 15 23Z"/>
    <path fill="#9edbe2" d="M6 11q7 2 7 10L5 15Zm14 7Q37 5 43 22q-8-9-23-4"/>
    <path fill="#c6f2e7" d="M18 25q15 8 26 0-2 12-15 11Q22 34 18 25Z"/>
    <path d="M30 27q-1 12-14 12l9-11" fill="#7fbfe2"/>
    <circle fill="#203e6b" cx="36" cy="23" r="2"/>
    <path fill="#ffef98" d={star} transform="translate(30 6)"/><path fill="#ffe388" d={star} transform="translate(10 32) scale(1.5)"/>
    <path d="m20 22 6-3 5 2" stroke="#fff9be" strokeDasharray="2 1" fill="none"/>
  </>,
  camera:<>
    <path fill="#d4a573" d="M5 15h7l5-7h14l5 7h7v24H5Z"/>
    <rect x="3" y="14" width="42" height="26" rx="5" fill="#ffdb97"/>
    <path fill="#997055" d="M3 21h42v12H3Z"/>
    <circle cx="24" cy="27" r="13" fill="#554842"/>
    <circle cx="24" cy="27" r="10.5" stroke="#f4c17d" strokeWidth="2" fill="#508987"/>
    <circle cx="25" cy="28" r="6" fill="#204856"/>
    <circle cx="20" cy="23" r="3" fill="#baf4e1"/>
    <path d={star} transform="translate(39 9) scale(1.2)" fill="#fffcd4"/>
  </>,
};

export function DockArt({id}:{id:string}) {
  const symbol=art[id as keyof typeof art];
  return <svg viewBox="0 0 48 48" aria-hidden strokeLinejoin="round" strokeLinecap="round">
    {symbol || <SpellArt id={id}/>}
  </svg>;
}

function SpellArt({id}:{id:string}) {
  if(id==='fireworks') return <g transform="translate(24 24)">
    {Array.from({length:14},(_,i)=><g transform={'rotate('+i*360/14+')'} key={i} fill={i%2?'#ff9686':'#ffd875'}>
      <ellipse cy={i%2?15:11} rx="1.6" ry="5"/><circle cy={i%2?23:19} r="1.2"/>
    </g>)}<path d={star} fill="#fffcd6"/></g>;
  if(id==='rain') return <>
    <circle cx="31" cy="15" r="10" fill="#ffda7d"/>
    <path fill="#b6d8e7" d="M10 31a8 8 0 0 1 1-16 12 12 0 0 1 22 3 7 7 0 0 1 3 14Z"/>
    <path d="m14 34-4 7m13-7-4 7m13-7-4 7" stroke="#83cdf8" strokeWidth="2.6"/>
  </>;
  if(id==='bless') return <g transform="rotate(30 24 24)">
    <path d="M24 44V7" stroke="#ebae59" strokeWidth="2"/>
    {[0,1,2,3].map(i=><g key={i} transform={'translate(24 '+(11+i*7)+')'}>
      <ellipse cx="-5" rx="3.2" ry="6.5" transform="rotate(-43)" fill="#ffdb7d"/>
      <ellipse cx="5" rx="3.2" ry="6.5" transform="rotate(43)" fill="#dda04c"/>
    </g>)}</g>;
  if(id==='lanterns') return <><rect x="14" y="7" width="20" height="32" fill="#fada7c" rx="4"/>
    <ellipse cx="24" cy="22" rx="17" ry="14" fill="#e9764c"/><ellipse cx="24" cy="22" rx="8" ry="14" fill="#ffae66"/>
    <path d="M24 39v6" strokeWidth="3" stroke="#feb555"/><path d={star} transform="translate(24 21)" fill="#fff5bc"/></>;
  if(id==='fireflies') return <>{[0,1,2].map(i=><g key={i} transform={'translate('+(9+i*14)+' '+[26,11,33][i]+')'}>
    <circle r="9" fill="#d7f76744"/><circle r="4" fill="#e6fb8b"/><path d={star} fill="#fffde7"/></g>)}</>;
  if(id==='aurora') return <>{['#59c9ad','#8fb9ea','#e892ee'].map((v,i)=><path key={i} stroke={v} strokeWidth="4" fill="none"
    transform={'translate(0 '+i*6+')'} d="M4 7q17 28 40 0"/>)}
    <path d={star} fill="#ffefa2" transform="translate(21 11)"/></>;
  if(id==='spring') return art.garden;
  return <g>
    <path d="M21 21Q5 15 6 4m5 10L3 12m12 5-1-10M27 21Q43 15 42 4m-6 10 9-2m-12 5 1-10" stroke="#f2cc86" strokeWidth="2.5" fill="none"/>
    <path d="m16 26-11-7 3 9 8 3Q24 56 33 31l8-3 2-9-11 6q-8-11-16 1" fill={id==='heal'?'#baf2db':'#eeb677'}/>
    <circle cx="19" cy="30" r="1.7"/><circle cx="30" cy="30" r="1.7"/><path d="M21 37h6l-3 4Z"/>
  </g>;
}
