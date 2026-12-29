import { describe, it, expect } from 'vitest';
import { createCamera, gridToScreen } from '../../render/isoCamera';
import { bridgeElevation } from '../../render/terrainBridge';
import { pickBridge } from '../../render/workshopPreview';
import { buildRiverBridge } from '../civilization';
import { appoint, birthday, gift, invite, relationship, tendPet, wedding } from '../companions';
import { advanceMiracle, callNature, natureMiracles } from '../miracles';
import { createNewWorld, tileAt } from '../mapGen';
import { advanceDayAndSeason } from '../storyteller';
import { serializeWorld, hydrateWorldFromJson } from '../persistence';
import { updatePets } from '../pets';
import { isWalkable } from '../pathfinding';
import { siteAffinity } from '../streets';
import { createShowcase } from '../showcase';
import { bridgeRemoval, dab, develop, GardenHistory, siteProblem, stroke } from '../townEditor';
import type { NatureMiracle, Tile, WorldState } from '../types';

const village = () => createNewWorld('meadow','fixed',242);
const load = (w:WorldState) => hydrateWorldFromJson(serializeWorld(w))!;
const land = (w:WorldState) => w.tiles.find(t=>t.unlocked && !t.roadLevel && !t.buildingId && t.terrain==='grass')!;

describe('造景和建设',()=>{
  it('interpolates skipped tiles, deduplicates a stroke and only invalidates once',()=>{
    const w=village(), undo=new GardenHistory(w), first=land(w), batch=new Set<Tile>();
    const mid=tileAt(w,16,18)!;
    expect([0,1,2].map(r=>dab(w,mid,r).length)).toEqual([1,5,13]);
    stroke(w,first,tileAt(w,first.gx+4,first.gy)!,0,batch);
    expect(batch.size).toBe(5);
    stroke(w,first,first,0,batch);
    expect(batch.size).toBe(5);
    const n=w.terrainVersion;
    expect(undo.commit('cherry',batch)).toBeGreaterThan(0);
    expect(w.terrainVersion).toBe(n+1);
    expect(first.protectedPark).toBe(true);
    const saved=load(w);
    expect(tileAt(saved,first.gx,first.gy)?.garden).toBe('cherry');
    w.resources.food=99;
    undo.undo();
    expect(first.garden).toBeUndefined();
    expect(w.resources.food).toBe(99);
  });
  it('preserves buildings, water, locked land and later edits',()=>{
    const w=village(), history=new GardenHistory(w);
    const t=land(w);
    expect(history.commit('bamboo',new Set(w.tiles.filter(o=>!!o.buildingId||!o.unlocked||o.terrain==='water')))).toBe(0);
    history.commit('bamboo',new Set([t]));
    history.commit('erase',new Set([t]));
    expect(t.garden).toBeUndefined();
    t.buildingId='new';
    history.undo();
    expect(t.garden).toBeUndefined();
    expect(t.buildingId).toBe('new');
  });
  it('erases natural scenery without collecting it or disturbing roads, fire and buildings',()=>{
    const w=village(), history=new GardenHistory(w);
    const tiles=w.tiles.filter(t=>t.unlocked && !t.buildingId && t.terrain==='grass').slice(0,7);
    const kinds=['tree','berry','herb','rock','tree','tree','tree'] as const;
    tiles.forEach((t,i)=>{ t.resource={type:kinds[i],amount:5,maxAmount:8,growth:.7,variant:1,burning:0}; });
    tiles[0].protectedPark=true;
    tiles[1].roadLevel=2;
    tiles[4].resource!.burning=4;
    tiles[5].buildingId='home';
    tiles[6].unlocked=false;
    const before=structuredClone(tiles), stock={...w.resources};
    expect(history.commit('erase',new Set(tiles))).toBe(4);
    expect(tiles[0].protectedPark).toBe(false);
    expect(tiles[1].roadLevel).toBe(2);
    expect(tiles.slice(4)).toEqual(before.slice(4));
    expect(w.resources).toEqual(stock);
    const saved=load(w);
    for (const t of tiles.slice(0,4)) expect(tileAt(saved,t.gx,t.gy)?.resource).toBeNull();
    history.undo();
    expect(tiles).toEqual(before);
  });
  it('lets dogs stuck at the edge of a saved bridge walk around open water and free the deck',()=>{
    const world=createNewWorld('meadow','fixed',243);
    buildRiverBridge(world,'east');
    for (const [x,y] of [[25,23],[25,24],[26,24],[25,25],[26,25],[25,26],[26,26]]) tileAt(world,x,y)!.bridge=true;
    const owner=world.villagers[0];
    Object.assign(owner,{gx:18,gy:20});
    world.pets=world.pets.slice(0,2);
    world.pets.forEach((p,i)=>Object.assign(p,{species:'dog',status:'adopted',ownerId:owner.id,
      state:'follow',stateTimer:-200,gx:26.39+i*.03,gy:23.5002,targetGx:26.39+i*.03,targetGy:23.5002}));
    const w=load(world), deck=tileAt(w,26,24)!;
    expect(bridgeRemoval(w,deck).error).toContain('通行');
    const dogs=w.pets.slice();
    for (let i=0;i<180;i++) {
      w.elapsed+=1/30;
      updatePets(w,1/30);
      for (const dog of dogs) expect(isWalkable(tileAt(w,dog.gx,dog.gy))).toBe(true);
    }
    expect(dogs.every(p=>p.gx<22)).toBe(true);
    expect(new GardenHistory(w).removeBridge(deck).count).toBe(7);
  });
  it('lays boardwalks and protects traffic on bridges',()=>{
    const w=village(), history=new GardenHistory(w);
    const t=land(w);
    history.commit('timber',new Set([t]));
    expect(t).toMatchObject({handPaved:true,roadLevel:2,boardwalk:true});
    const river=w.tiles.find(o=>o.terrain==='water' && !o.bridge)!;
    river.unlocked=true;
    history.commit('footbridge',new Set([river]));
    expect(river).toMatchObject({bridge:true,bridgeMaterial:'wood'});
    w.villagers[0].path=[{gx:river.gx,gy:river.gy}];
    history.undo();
    expect(river.bridge).toBe(true);
    expect(history.commit('clear',new Set([river]))).toBe(0);
    w.villagers[0].path=[];
    history.undo();
    expect(river.bridge).toBe(false);
  });
  it('picks raised arches and removes a connected legacy deck in one reversible edit',()=>{
    const w=createNewWorld('meadow','fixed',243);
    buildRiverBridge(w,'east');
    buildRiverBridge(w,'south');
    const main=w.tiles.filter(t=>t.bridge);
    const deck=[[25,23],[25,24],[26,24],[25,25],[26,25],[25,26],[26,26]].map(([x,y])=>{
      const t=tileAt(w,x,y)!;
      expect(t).toMatchObject({terrain:'water',unlocked:true});
      t.bridge=true;
      t.bridgeMaterial='stone';
      return t;
    });
    const cam={...createCamera(),panX:56,panY:-95,zoom:2.6};
    const t=deck[1];
    const p=gridToScreen(t.gx,t.gy,bridgeElevation(w,t,t.gx,t.gy),cam,1100,750,w.gridW,w.gridH);
    expect(pickBridge(w,cam,1100,750,p.x,p.y)).toBe(t);
    expect(pickBridge(w,cam,1100,750,0,0)).toBeUndefined();
    expect(bridgeRemoval(w,t).tiles).toEqual(new Set(deck));
    const history=new GardenHistory(w), version=w.terrainVersion;
    expect(history.removeBridge(t).count).toBe(7);
    expect(w.terrainVersion).toBe(version+1);
    expect(history.size).toBe(1);
    expect(w.tiles.filter(t=>t.bridge)).toEqual(main);
    const saved=load(w);
    for (const d of deck) expect(tileAt(saved,d.gx,d.gy)).toMatchObject({bridge:false,terrain:'water'});
    history.undo();
    expect(deck.every(d=>d.bridge && d.bridgeMaterial==='stone' && d.handPaved===undefined)).toBe(true);
  });
  it('stops at both expansion bridges and blocks the whole deck while any tile is in use',()=>{
    const w=village(), history=new GardenHistory(w);
    buildRiverBridge(w,'east');
    buildRiverBridge(w,'south');
    const main=w.tiles.filter(t=>t.bridge);
    for (const t of main) expect(history.removeBridge(t).error).toContain('主桥');
    const near=main.filter(t=>t.gy===17).map(t=>tileAt(w,t.gx,18)!).filter(t=>t.terrain==='water');
    expect(near.length).toBeGreaterThan(1);
    history.commit('footbridge',new Set(near));
    expect(history.commit('clear',new Set(near))).toBe(0);
    const end=near.at(-1)!;
    w.villagers[0].path=[{gx:end.gx,gy:end.gy}];
    expect(history.removeBridge(near[0]).error).toContain('通行');
    w.villagers[0].path=[];
    const pet=w.pets[0];
    Object.assign(pet,{gx:end.gx,gy:end.gy});
    expect(history.removeBridge(near[0]).count).toBe(0);
    expect(near.every(t=>t.bridge)).toBe(true);
    expect(history.size).toBe(1);
    Object.assign(pet,{gx:17,gy:19});
    expect(history.removeBridge(near[0]).count).toBe(near.length);
    expect(w.tiles.filter(t=>t.bridge)).toEqual(main);
    const road=land(w);
    history.commit('stone',new Set([road]));
    expect(history.removeBridge(road).count).toBe(0);
    expect(road.roadLevel).toBe(2);
  });
  it('routes autonomous building preferences to designated areas',()=>{
    const w=village(), t=land(w);
    const before=siteAffinity(w,t,'market');
    new GardenHistory(w).commit('commercial',new Set([t]));
    expect(siteAffinity(w,t,'market')).toBeGreaterThan(before);
    expect(tileAt(load(w),t.gx,t.gy)?.district).toBe('commercial');
  });
  it('charges for a new project once and preserves a moved building and its occupants',()=>{
    const w=village();
    const before={...w.resources};
    const t=w.tiles.find(o=>o.zone==='heartland' && !siteProblem(w,o,'house'))!;
    const b=develop(w,t,'house').building!;
    expect(b.progress).toBeLessThan(1);
    expect(develop(w,t,'house').error).toBeTruthy();
    expect(w.resources.wood).toBe(before.wood-10);
    expect(w.resources.stone).toBe(before.stone-4);
    b.progress=1;
    w.villagers[0].homeId=b.id;
    const next=w.tiles.find(o=>o.zone==='heartland' && !siteProblem(w,o,b))!;
    expect(develop(w,next,b).building).toBe(b);
    expect(t.buildingId).toBeNull();
    expect(next.buildingId).toBe(b.id);
    expect(w.villagers[0].homeId).toBe(b.id);
    expect(w.resources.wood).toBe(before.wood-10);
    expect(load(w).buildings.find(o=>o.id===b.id)?.gx).toBe(next.gx);
  });
  it('rejects unaffordable projects and protects garden sites',()=>{
    const w=village(), t=land(w);
    w.resources.wood=0;
    expect(develop(w,t,'house').error).toBeTruthy();
    new GardenHistory(w).commit('moon',new Set([t]));
    expect(develop(w,t,'memorial','阿木').error).toBeTruthy();
    expect(t.buildingId).toBeNull();
  });
});

describe('生活与记忆',()=>{
  it('delivers just one personal thank-you, even across restarts',()=>{
    const w=village(), v=w.villagers[0], food=w.resources.food;
    gift(w,v); gift(w,v);
    expect(w.resources.food).toBe(food-2);
    const future=load(w);
    advanceDayAndSeason(future);
    expect(future.postcards.some(c=>c.title.includes('点心'))).toBe(false);
    advanceDayAndSeason(future); advanceDayAndSeason(future);
    const letters=future.postcards.filter(c=>c.title.includes('点心'));
    expect(letters.map(c=>c.senderName)).toEqual([v.name]);
  });
  it('makes reciprocal households without overwriting family links',()=>{
    const w=village(), [a,b,c]=w.villagers;
    for (const v of [a,b,c]) Object.assign(v,{stage:'adult',partnerId:undefined,partnerName:null});
    b.parentIds=[a.id];
    expect(wedding(w,a,b)).toBeNull();
    expect(relationship(w,a,b)).toBe('亲子');
    b.parentIds=[];
    b.stage='child';
    expect(wedding(w,a,b)).toBeNull();
    b.stage='adult';
    expect(wedding(w,a,b)?.kind).toBe('wedding');
    expect(wedding(w,a,c)).toBeNull();
    const restored=load(w);
    expect(relationship(restored,...[restored.villagers[0],restored.villagers[1]] as const)).toBe('伴侣');
  });
  it('honours one birthday per day and keeps profession changes out of childhood',()=>{
    const w=village(), a=w.villagers[0], food=w.resources.food;
    a.stage='child'; a.role='farmer';
    appoint(w,a,'guard');
    expect(a.role).toBe('farmer');
    a.stage='adult'; appoint(w,a,'guard');
    expect(a.role).toBe('guard');
    birthday(w,a); birthday(w,a);
    expect(w.resources.food).toBe(food-4);
    expect(w.ceremonies.filter(c=>c.kind==='birthday')).toHaveLength(1);
  });
  it('feeds a stray and keeps its owner after save',()=>{
    const w=village(), a=w.villagers[0], p=w.pets.find(p=>p.status==='stray')!;
    const food=w.resources.food;
    tendPet(w,p,'feed');
    expect(w.resources.food).toBe(food-1);
    a.stage='adult'; a.petIds=[];
    tendPet(w,p,'adopt',a);
    expect(load(w).pets.find(o=>o.id===p.id)?.ownerId).toBe(a.id);
    expect(a.petIds).toContain(p.id);
  });
  it('welcomes a specialist without exceeding the population cap',()=>{
    const w=village(), t=land(w);
    for(let i=0;i<30;i++) invite(w,t,'healer');
    expect(w.villagers).toHaveLength(26);
    expect(w.villagers.at(-1)?.role).toBe('healer');
  });
});

describe('镜头与演出',()=>{
  it('can start a whole-island scene when the village leader is crossing water',()=>{
    const w=village();
    const bridge=w.tiles.find(t=>t.terrain==='water')!;
    Object.assign(w.villagers[0],{gx:bridge.gx,gy:bridge.gy});
    callNature(w,'aurora');
    expect(w.miracle?.kind).toBe('aurora');
  });
  it('stores sparse viewpoints per world and clamps malformed imports',()=>{
    const w=village();
    w.viewpoints=[null,{panX:44,panY:3,zoom:1.75},{panX:99999,panY:33,zoom:99}];
    const v=load(w).viewpoints!;
    expect(v[0]).toBeNull();
    expect(v[1]).toEqual(w.viewpoints[1]);
    expect(v[2]?.zoom).toBe(2.8);
    expect(village().viewpoints).toBeUndefined();
  });
  it('replaces each nature spell, drops it on restore, and keeps the population bounded',()=>{
    const {activeWorld:w}=createShowcase('qinglan');
    const count=w.wildlife.length, t=land(w);
    for(const kind of Object.keys(natureMiracles) as NatureMiracle[]) {
      callNature(w,kind,t);
      expect(w.miracle?.kind).toBe(kind);
      expect(load(w).miracle).toBeUndefined();
    }
    advanceMiracle(w,10);
    expect(w.miracle).toBeUndefined();
    expect(w.wildlife.length).toBe(count);
  });
});
