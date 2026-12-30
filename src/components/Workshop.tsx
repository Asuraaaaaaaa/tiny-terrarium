import { residentEra } from '../world/evolution';
import { isTownKind } from '../world/town';
import { populationRoom } from '../world/households';
import { petStage } from '../world/petLife';
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { recordScene } from '../engine/capture';
import { screenToGrid, type CameraState } from '../render/isoCamera';
import { pickSubject } from '../render/picking';
import { pickBridge, pickScenery, previewTools, type Gesture, type Target } from '../render/workshopPreview';
import { buildingDisplayName, BUILDING_NAMES, roleLabel } from '../world/civilization';
import { appoint, birthday, canMarry, careers, gift, habitats, invite, relationship, tendPet, wedding } from '../world/companions';
import { tileAt } from '../world/mapGen';
import { callNature, miracleMenu, natureMiracles, triggerQuickMiracle } from '../world/miracles';
import { exportBlobFile } from '../world/persistence';
import { applyWorldTool } from '../world/simulation';
import { bridgeRemoval, brushes, brushProblem, develop, GardenHistory, localPlant, paths, plans, plants, stroke, zones,
  type BrushId } from '../world/townEditor';
import type { Building, Garden, MiracleKind, NatureMiracle, Pet, Villager, VillagerRole, Wildlife, WorldState } from '../world/types';
import { Cat, Dog } from 'lucide-react';
import { BuildingArt, DockArt, JobArt, PlanArt, PlantArt, ResidentArt, WildlifeArt } from './WorkshopArt';
import { WorkshopPicker } from './WorkshopPicker';
import './workshop.css';

export interface WorkshopPort {
  aiming:boolean;
  key:(event:KeyboardEvent) => boolean;
  cancel:() => void;
  pointer:(phase:'down'|'move'|'up',x:number,y:number) => boolean;
  paint:(c:HTMLCanvasElement,ratio:number) => void;
}
type Props = {
  port:RefObject<WorkshopPort|null>;
  world:WorldState;
  canvas:HTMLCanvasElement;
  camera:CameraState;
  clean:boolean;
  hidden:boolean;
  setClean:(value:boolean)=>void;
  setAiming:(value:boolean)=>void;
  redraw:()=>void;
  save:(w:WorldState)=>void;
  focus:(subject:Villager|Pet|Building|Wildlife|null, follow?:boolean)=>void;
  overview:()=>void;
  lock:()=>void;
  photo:()=>void;
  frames:number;
  open:(name:'roster'|'families'|'chronicle'|'timelapse'|'newspaper')=>void;
};
const groups = ['万物观察','自然造景','文明建设','生命陪伴','神迹降临','时光留影'];
const taglines = ['点选居民、动物与房屋，双击跟随','拖动绘制，松开落笔','按住 ⌥ 拖动可移动镜头','一份点心，一封回信','点亮此刻的村庄','记录群岛的四季'];
const entries = <T extends object>(o:T) => Object.keys(o) as Array<keyof T & string>;
const newGesture = ():Gesture => ({down:false,stroke:new Set()});
const basePlants:Garden[] = ['cherry','maple','pine','ginkgo','lavender','sunflower','meadow','rock','bush','lamp','bench'];
const spotSpells = ['spring','gather','fireflies'];

export default function Workshop(props:Props) {
  const {world:w,canvas,camera,hidden,clean,setClean,port,save,focus,open,redraw}=props;
  const [page,setPage]=useState<number|null>(null);
  const [tool,setTool]=useState<Target|null>(null);
  const [radius,setRadius]=useState(0);
  const [tab,setTab]=useState(0);
  const [who,setWho]=useState('');
  const [other,setOther]=useState('');
  const [petId,setPetId]=useState('');
  const [role,setRole]=useState<VillagerRole>('builder');
  const [animalId,setAnimalId]=useState('');
  const [buildingId,setBuildingId]=useState('');
  const [message,setMessage]=useState('');
  const [recording,setRecording]=useState(false);
  const [replace,setReplace]=useState(-1);
  const timer=useRef(0), clip=useRef<ReturnType<typeof recordScene>|null>(null);
  const history=useMemo(()=>new GardenHistory(w),[w]);
  const gesture=useRef(newGesture());
  const limit = populationRoom(w).limit;
  const animalList=w.wildlife.filter(a=>a.kind!=='boat');
  const animal=animalList.find(a=>a.id===animalId)??animalList[0];
  const v=w.villagers.find(o=>o.id===who)??w.villagers.find(o=>o.id===w.selectedVillagerId)??w.villagers[0];
  const others=w.villagers.filter(o=>o!==v);
  const b=others.find(o=>o.id===other)??others[0];
  const pet=w.pets.find(o=>o.id===petId)??w.pets.find(p=>p.id===w.selectedPetId)??w.pets[0];
  const house=w.buildings.find(o=>o.id===buildingId)??w.buildings.find(o=>o.id===w.selectedBuildingId)??w.buildings[0];
  const active=hidden||clean ? null : tool;
  const brush=active?.kind==='brush' ? active.brush : null;
  const brushRadius=brush && !(brush in paths) ? radius : 0;
  const specialty=localPlant[w.tribeId] ?? 'moon';

  function notify(text:string) {
    setMessage(text);
    window.clearTimeout(timer.current);
    timer.current=window.setTimeout(()=>setMessage(''),2400);
  }
  function commit(text:string) {
    save(w);
    notify(text);
  }
  function cancel() {
    gesture.current=newGesture();
    redraw();
  }
  function select(next:Target|null) {
    cancel();
    setPage(null);
    setTool(next);
    setMessage('');
    if(next) focus(null);
  }
  function toggle(index:number) {
    setPage(index===page ? null : index);
    setTab(0); setReplace(-1); setTool(null); setMessage(''); cancel();
    if (index===0 || index===3) {
      setWho(w.selectedVillagerId ?? '');
      setPetId(w.selectedPetId ?? '');
      setBuildingId(w.selectedBuildingId ?? '');
      if (w.selectedPetId) setTab(index===0?2:1);
      if (w.selectedBuildingId && index===0) setTab(1);
    }
  }
  function undo() {
    cancel();
    commit(history.undo());
  }
  function quick(id:MiracleKind) {
    select(null);
    triggerQuickMiracle(w,id);
    save(w);
  }
  function spell(id:NatureMiracle) {
    if (spotSpells.includes(id)) return select({kind:'spell',spell:id});
    select(null);
    commit(callNature(w,id));
  }
  function pointer(phase:'down'|'move'|'up',x:number,y:number) {
    if (!active) {
      if (phase==='down' && page!==null) setPage(null);
      return false;
    }
    const pen=gesture.current;
    if (active.kind==='removeBridge') {
      const t=pickBridge(w,camera,canvas.clientWidth,canvas.clientHeight,x,y);
      if (phase==='down') {
        pen.down=true;
        pen.stroke=t ? bridgeRemoval(w,t).tiles : new Set();
      }
      pen.hover=pen.down && t && !pen.stroke.has(t) ? undefined : t;
      redraw();
      if (phase==='up' && pen.down) {
        cancel();
        if (!t || !pen.stroke.has(t)) notify('请点选要拆除的桥面');
        else {
          const result=history.removeBridge(t);
          if (result.error) notify(result.error);
          else commit('已拆除 '+result.count+' 格桥面 · ⌘Z 撤销');
        }
      }
      return true;
    }
    const grid=screenToGrid(x,y,camera,canvas.clientWidth,canvas.clientHeight,w);
    const singleErase=brush==='erase' && brushRadius===0;
    const scenery=singleErase ? pickScenery(w,camera,canvas.clientWidth,canvas.clientHeight,x,y) : undefined;
    const t=scenery ?? (grid && tileAt(w,grid.gx,grid.gy));
    if (phase==='down') { pen.down=true; pen.stroke.clear(); }
    if (brush && pen.down && t) {
      // Crossing a canopy can jump several ground tiles. Don't erase the gap.
      if (singleErase) pen.stroke.add(t);
      else stroke(w,phase==='down'?t:pen.hover??t,t,brushRadius,pen.stroke);
    }
    pen.hover=t??undefined;
    redraw();
    if (phase!=='up' || !pen.down) return true;
    pen.down=false;
    if (brush) {
      const count=history.commit(brush,pen.stroke);
      pen.stroke.clear();
      if (count) {
        if (brush==='erase') cancel();
        commit(brush==='erase' ? '已清除 '+count+' 格景物 · ⌘Z 撤销' : brushes[brush]+' · '+count+' 格');
      }
      else notify((t && brushProblem(w,t,brush)) || '没有可更改的地块');
      return true;
    }
    if (active.kind==='pick') {
      const picked=pickSubject(w,camera,canvas.clientWidth,canvas.clientHeight,x,y);
      const building=w.buildings.find(o=>o.id===(picked?.id??t?.buildingId));
      if (!building) notify('请点选要迁移的建筑');
      else select({kind:'site',building});
      return true;
    }
    if (!t?.unlocked || t.terrain==='sky_void') { notify('请点选已解锁的地块'); return true; }
    if ((active.kind==='spell' || active.kind==='invite') && t.terrain==='water') {
      notify('请选择已解锁的陆地'); return true;
    }
    if (active.kind==='site') {
      const result=develop(w,t,active.building,active.building==='memorial'?v?.name:undefined);
      if (!result.building) { notify(result.error); return true; }
      select(null);
      commit(buildingDisplayName(result.building)+(typeof active.building==='string'?' · 开始施工':' · 已迁移'));
    } else if (active.kind==='invite') {
      if (t.buildingId) { notify('请在空地迎接旅人'); return true; }
      const text=invite(w,t,role);
      select(null);
      commit(text);
    } else if (active.kind==='spell') {
      const text=callNature(w,active.spell,t);
      select(null); commit(text);
    } else {
      applyWorldTool(w,active.kind==='heal'?'heal_bless':'bless_growth',t.gx,t.gy);
      save(w);
    }
    return true;
  }

  function finishRecording() {
    clip.current?.stop();
    setClean(false);
  }
  function record() {
    if (clip.current) return;
    select(null);
    try {
      const capture=recordScene(canvas);
      clip.current=capture;
      setClean(true); setRecording(true);
      const limit=window.setTimeout(()=>capture.stop(),30000);
      capture.done.then(async data=>{
        const ext=data.type.includes('mp4')?'mp4':'webm';
        await exportBlobFile(data,'微境-'+w.tribeName+'-'+Date.now()+'.'+ext);
      }).catch(()=>notify('录制中断，请重试')).finally(()=>{
        window.clearTimeout(limit);
        if (clip.current===capture) {
          clip.current=null; setRecording(false); setClean(false);
        }
      });
    } catch { notify('当前环境无法录制，可以使用高清拍照'); }
  }

  useEffect(()=>()=>{
    window.clearTimeout(timer.current);
    clip.current?.stop();
    clip.current=null;
    props.setAiming(false);
    setClean(false);
  },[w,props.setAiming,setClean]);

  useEffect(()=>{
    if (hidden) {
      select(null);
      if (clean) finishRecording();
    }
  },[hidden]);

  useEffect(()=>{
    props.setAiming(!!active);
    port.current={
      aiming:!!active, cancel, pointer,
      paint:(canvas,ratio)=>{ if (active) previewTools(canvas,ratio,w,camera,active,brushRadius,gesture.current); },
      key:e=>{
        if (hidden) return false;
        if (clean) {
          if (e.key==='Escape') { finishRecording(); return true; }
          if (e.key.toLowerCase()==='p' && !recording) { props.photo(); return true; }
          return !['w','a','s','d','arrowleft','arrowright','arrowdown','arrowup','shift'].includes(e.key.toLowerCase());
        }
        if (e.key==='Escape' && (page!==null || tool)) { select(null); return true; }
        if ((e.metaKey||e.ctrlKey) && e.key.toLowerCase()==='z' && history.size) { undo(); return true; }
        if (e.ctrlKey || e.metaKey || e.altKey || !/^[1-9]$/.test(e.key)) return false;
        if (e.repeat) return true;
        if (e.key==='7') quick('fireworks');
        else if (e.key==='8') {
          if (w.villagers.length>=limit) notify('暂无新名额');
          else select({kind:'invite'});
        }
        else if (e.key==='9') quick('meteor');
        else toggle(Number(e.key)-1);
        return true;
      },
    };
    return ()=>{ port.current=null; };
  });

  if (hidden) return null;
  if (clean) return recording ? <button className="finish-clip" onClick={finishRecording}>停止录制并保存 · Esc</button> : null;

  const personSelect=v && <WorkshopPicker label="选择居民" hint="搜索姓名或职业" value={v.id} onChange={setWho}
    options={w.villagers.map(person=>({
      id:person.id, name:person.name, detail:roleLabel(person.role), icon:<ResidentArt person={person} era={residentEra(w,person)}/>,
    }))}/>;
  const pairSelect=b && <WorkshopPicker label="另一位居民" hint="搜索姓名或关系" value={b.id} onChange={setOther}
    options={others.map(person=>({
      id:person.id, name:person.name, detail:relationship(w,v,person), keywords:roleLabel(person.role),
      icon:<ResidentArt person={person} era={residentEra(w,person)}/>,
    }))}/>;
  const petSelect=pet && <WorkshopPicker label="选择宠物" hint="搜索宠物或主人" value={pet.id} onChange={setPetId}
    options={w.pets.map(p=>({
      id:p.id, name:p.name, detail:p.ownerName??'流浪中', keywords:p.species==='cat'?'猫':'狗',
      icon:p.species==='cat'?<Cat size={17}/>:<Dog size={17}/>,
    }))}/>;
  const roleSelect=<WorkshopPicker<VillagerRole> label="选择职业" hint="搜索职业" value={role} onChange={setRole}
    options={careers.map(job=>({id:job, name:roleLabel(job), icon:<JobArt role={job}/>}))}/>;
  function tabs(names:string[]) {
    return <div className="work-tabs">{names.map((name,i)=>
      <button key={name} aria-pressed={tab===i} onClick={()=>setTab(i)}>{name}</button>)}</div>;
  }
  function observe(){
    return <>
      {tabs(['居民','建筑','猫狗','野外','关系'])}
      {tab===0 && (v ? <>
        <div className="work-row">{personSelect}
          <button onClick={()=>{select(null);focus(v);}}>查看档案</button>
          <button onClick={()=>{select(null);focus(v,true);}}>跟随一天</button>
          <button onClick={()=>open('roster')}>住户名册</button>
        </div>
        <p>{v.diary[0] || v.thought}</p>
      </> : <p>还没有居民，先邀请一位旅人。</p>)}
      {tab===1 && house && <>
        <div className="work-row">
          <WorkshopPicker label="选择建筑" hint="搜索建筑或坐标" value={house.id} onChange={setBuildingId}
            options={w.buildings.map(o=>({
              id:o.id, name:buildingDisplayName(o), detail:o.gx+', '+o.gy, keywords:o.gx+','+o.gy,
              icon:<BuildingArt building={o} world={w}/>,
            }))}/>
        <button onClick={()=>{select(null);focus(house);}}>建筑档案</button>
        <button onClick={()=>open('chronicle')}>编年史</button></div>
        <p>第 {house.builtDay} 天动工 · {house.progress<1?'施工 '+Math.round(house.progress*100)+'%':
          house.kind==='house' ? w.villagers.filter(p=>p.homeId===house.id).length+' 人居住' : '已建成'}
          {' · '}{house.note || house.homeHistory?.[0] || house.builtBy.join('、') || '初代拓荒者'}</p>
      </>}
      {tab===2 && (pet ? <div className="work-row">{petSelect}<span>亲密 {Math.floor(pet.affection)} · {pet.favoriteThing}</span>
        <button onClick={()=>{select(null);focus(pet,true);}}>跟随它</button></div> : <p>村里还没有猫狗。</p>)}
      {tab===3 && (animal ? <div className="work-row">
        <WorkshopPicker label="选择野生动物" hint="搜索动物或编号" value={animal.id} onChange={setAnimalId}
          options={animalList.map((a,i)=>({
            id:a.id, name:habitats[a.kind][0], detail:String(i+1), icon:<WildlifeArt kind={a.kind}/>,
          }))}/>
      <span>{habitats[animal.kind][1]} · {Math.hypot(animal.vx,animal.vy)<.08?'停留':'活动中'}</span>
      <button onClick={()=>{select(null);focus(animal);}}>前往栖息地</button></div> : <p>还没有发现野生动物。</p>)}
      {tab===4 && <div className="work-row">{personSelect}{pairSelect}<span>{b?relationship(w,v,b):'至少需要两位居民'}</span><button onClick={()=>open('families')}>家族谱系</button></div>}
    </>;
  }
  const paintButton=(id:BrushId)=><button key={id} onClick={()=>select({kind:'brush',brush:id})}>{brushes[id]}</button>;
  const sizes=<div className="work-row brush-sizes"><span>笔刷</span>{['单格','五格','十三格'].map((r,i)=>
    <button key={r} onClick={()=>setRadius(i)} aria-pressed={radius===i}>{r}</button>)}</div>;
  const back=<button onClick={undo} disabled={!history.size} title="撤销上一次造景、道路与桥或分区操作 · ⌘Z">撤销{history.size ? ' '+history.size:''}</button>;
  function garden(){
    return <>
      <div className="seed-grid">{[specialty,...basePlants].map((id,i)=>
        <button key={id} onClick={()=>select({kind:'brush',brush:id})} title={i===0?w.tribeName+'特色':plants[id]}>
          <PlantArt kind={id} />{i===0 && <i>✦</i>}{plants[id]}
        </button>)}</div>
      <div className="work-row garden-foot">{sizes}{paintButton('erase')}{back}</div>
      <p>橡皮擦可清除树木、山石、花草和手动造景。单格模式可直接点树冠。</p>
    </>;
  }
  function build(){
    const availablePlans = entries(plans).filter(id => id !== 'memorial' && isTownKind(id) === (tab === 3));
    return <>
      {tabs(['道路与桥','区域规划','建筑与地标','街区建筑','搬迁'])}
      {tab===0 && <><div className="work-row">{entries(paths).map(paintButton)}
        <button onClick={()=>select({kind:'removeBridge'})}>拆桥</button>{back}</div>
        <p>拆桥时，点击桥面可拆除相连的高亮部分。主桥和通行中的桥会保留。</p></>}
      {tab===1 && <><div className="work-row">{entries(zones).map(paintButton)}{back}</div>
        <p>绘制分区后，居民会优先在对应区域建设。选中分区笔刷时显示范围。</p></>}
      {(tab===2 || tab===3) && <div className={tab===3 ? "work-grid town-grid" : "work-grid"}>{availablePlans.map(id=>{
        const [wood,stone]=plans[id];
        return <button key={id} disabled={w.resources.wood<wood || w.resources.stone<stone}
          onClick={()=>select({kind:'site',building:id})}>
          <PlanArt world={w} kind={id}/>
          <strong>{BUILDING_NAMES[id]}</strong><small>木 {wood}　石 {stone}</small></button>;
      })}</div>}
      {tab===3 && <p>选中建筑后点空地施工。时代 7 起，居民也会用余料建设老街和已开拓的街区。</p>}
      {tab===4 && <div className="work-row"><button onClick={()=>select({kind:'pick'})}>在地图上选建筑</button>
        <span>再点选空地。保留原有住户、等级和建造记录。</span></div>}
    </>;
  }
  function company(){
    const allowed=b && canMarry(v,b);
    return <>
      {tabs(['居民','宠物','旅人','庆典'])}
      {tab===0 && (v ? <>
        <div className="work-row">{personSelect}
          <button disabled={!!v.thanksDue||w.resources.food<2} onClick={()=>commit(gift(w,v))}>{v.thanksDue?'等待回信':'送点心 · 粮 2'}</button>
          <button disabled={w.resources.stone<6} onClick={()=>{setWho(v.id);select({kind:'site',building:'memorial'});}}>立像 · 石 6</button>
        </div><div className="work-row">{roleSelect}<button disabled={v.stage!=='adult'||v.role===role} onClick={()=>commit(appoint(w,v,role))}>安排职业</button>
          <span>{v.stage==='adult'?'手头事务完成后转入新工作':'成年居民可以转职'}</span></div>
      </> : <p>还没有居民。</p>)}
      {tab===1 && (pet ? <>
        <div className="work-row">{petSelect}<span>{petStage(pet)} · {pet.age} 岁 · 亲密 {Math.floor(pet.affection)}</span>
          <button onClick={()=>commit(tendPet(w,pet,'stroke'))}>摸摸头</button>
          <button disabled={w.resources.food<1} onClick={()=>commit(tendPet(w,pet,'feed'))}>喂食 · 粮 1</button>
        </div>
        {pet.status==='stray' ? <div className="work-row">{personSelect}
          <button onClick={()=>commit(tendPet(w,pet,'adopt',v))}>接回家</button><span>每位成年或长者居民最多养两只</span></div>
          : <p>{pet.name} 与 {pet.ownerName} 一起生活，最喜欢{pet.favoriteThing}。</p>}
      </> : <p>还没有来访的猫狗。</p>)}
      {tab===2 && <div className="work-row">{roleSelect}
        <button disabled={w.villagers.length>=limit} onClick={()=>select({kind:'invite'})}>邀请旅人</button>
        <span>{w.villagers.length} 人 · 可再邀请 {Math.max(0,limit-w.villagers.length)} 人{w.villagers.length>=limit?' · 可为居民转职':' · 在空地迎接新住户'}</span>
      </div>}
      {tab===3 && v && <>
        <div className="work-row">{personSelect}
          <button disabled={v.birthdayDay===w.dayCount || w.resources.food<4}
            onClick={()=>{const text=birthday(w,v); select(null);focus(v);commit(text);}}>生日宴 · 粮 4</button>
        </div>
        <div className="work-row">{pairSelect}
          <button disabled={!allowed} onClick={()=>{
            const event=wedding(w,v,b);
            if (!event) return notify('请等双方健康、空闲时再举办');
            select(null);focus(v);commit(event.title);
          }}>举办婚礼</button>
          {!allowed && <span>请选择两位单身、非近亲的成年居民</span>}
        </div>
      </>}
    </>;
  }
  function miracles(){
    return <>
      <div className="spell-grid">
        {miracleMenu(w).map(({id,title,hint})=><button key={id} onClick={()=>quick(id)} title={hint}>
          <DockArt id={id}/>{title.split('　')[0]}<small>{title.split('　')[1]}</small></button>)}
        {entries(natureMiracles).map(id=><button key={id} onClick={()=>spell(id)} title={natureMiracles[id][1]}>
          <DockArt id={id}/>{natureMiracles[id][0]}<small>{spotSpells.includes(id)?'点选地点':'全岛演出'}</small>
        </button>)}
      </div>
      <div className="work-row"><span>局部施放</span>
        <button onClick={()=>select({kind:'growth'})}>催生与助建</button>
        <button onClick={()=>select({kind:'heal'})}>疗伤驱兽</button>
      </div>
    </>;
  }
  function photography() {
    return <>
      <div className="work-row">
        <button onClick={()=>{select(null); focus(null); setClean(true);}}>自由取景</button>
        <button onClick={props.photo}>高清拍照</button>
        <button onClick={record}>录制 · 最长 30 秒</button>
        <button onClick={()=>open('timelapse')}>延时影集 · {props.frames}</button>
      </div>
      <div className="work-row">
        <button onClick={()=>{focus(null);props.overview();}}>全景</button>
        <button onClick={props.lock}>设为壁纸机位</button>
        {[0,1,2].map(i=>{
          const bookmark=w.viewpoints?.[i];
          return <div key={i} className="viewpoint">
            {bookmark && <button onClick={()=>{
              focus(null);
              camera.targetZoom=bookmark.zoom; camera.targetPanX=bookmark.panX; camera.targetPanY=bookmark.panY;
              setReplace(-1);
            }}>机位 {i+1}</button>}
            <button onClick={()=>{
              if (bookmark && replace!==i) {setReplace(i);return;}
              w.viewpoints??=[];
              w.viewpoints[i]={zoom:camera.targetZoom,panX:camera.targetPanX,panY:camera.targetPanY};
              setReplace(-1);
              commit('已保存机位 '+(i+1));
            }}>{bookmark ? replace===i?'确认覆盖':'更新' : '存机位 '+(i+1)}</button>
          </div>;
        })}
      </div>
      <p>自由取景时拖动、滚轮缩放，P 拍照，Esc 恢复界面。录制仅包含村庄画面。</p>
    </>;
  }
  const actionName = active && (active.kind==='brush' ? brushes[active.brush] : active.kind==='site' ?
    (typeof active.building==='string' ? BUILDING_NAMES[active.building] : '搬迁'+buildingDisplayName(active.building)) :
    active.kind==='spell' ? natureMiracles[active.spell][0] :
    {pick:'选择建筑',invite:'邀请'+roleLabel(role),growth:'催生与助建',heal:'疗伤驱兽',removeBridge:'拆桥'}[active.kind]);
  const section = active ? active.kind==='brush' ? (active.brush in plants || active.brush==='erase' ? 1:2) :
    active.kind==='pick'||active.kind==='site'||active.kind==='removeBridge'?2:active.kind==='invite'?3:4 : page;
  return <div className="workshop">
    {message && <div role="status" className="work-toast">{message}</div>}
    {page!==null && <section className="work-sheet" aria-label={groups[page]}>
      <header><strong>{groups[page]}</strong><span>{taglines[page]}</span>
        <button aria-label="收起工具" onClick={()=>select(null)}>×</button>
      </header>
      {[observe,garden,build,company,miracles,photography][page]()}
    </section>}
    {active && <div className="work-row work-active">
      <strong>{actionName}</strong>
      {brush && !(brush in paths) && sizes}
      {(brush || active.kind==='removeBridge') && back}
      <span>{brush==='erase'?'点选或拖动清除':brush?'拖动绘制':active.kind==='removeBridge'?'点桥面拆除高亮部分':active.kind==='pick'?'点选原址':active.kind==='site'?'点空地放置':'点选地点'}</span>
      <button onClick={()=>select(null)}>完成</button>
    </div>}
    <nav aria-label="互动工具" className="work-dock">
      {groups.map((name,index)=>
        <button type="button" key={name} aria-pressed={section===index} aria-expanded={page===index}
          title={taglines[index]} onClick={()=>toggle(index)}>
          <DockArt id={['watch','garden','town','friend','meteor','camera'][index]}/>
          <span>{name}</span><kbd>{index+1}</kbd>
        </button>)}
    </nav>
  </div>;
}
