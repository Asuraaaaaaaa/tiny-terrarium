export { canMarry, wedding } from './ceremonies';
import { roleLabel } from './civilization';
import { closeKin, houseFamilies, partnerOf, populationRoom } from './households';
import { createVillager, nextId } from './mapGen';
import { adoptStrayPet, petAnimalByUser } from './pets';
import { addChronicle, appendDiary } from './storyteller';
import type { Pet, Tile, Villager, VillagerRole, Wildlife, WorldState } from './types';

export const careers: VillagerRole[] = ['builder','farmer','healer','guard','miner','lumberjack','scholar','engineer','pioneer'];
export const habitats: Record<Wildlife['kind'], [string,string]> = {
  deer:['林鹿','林间草地'], bird:['飞鸟','群岛上空'], butterfly:['蝴蝶','草丛花间'], firefly:['萤火虫','夜间林缘'],
  koi:['锦鲤','溪流'], duck:['野鸭','水面'], heron:['白鹭','沙岸'], chicken:['小鸡','农舍附近'],
  ox:['耕牛','田地附近'], horse:['驮马','货仓附近'], sheep:['绵羊','开阔草坡'], squirrel:['松鼠','林缘'], boat:['小船','航道'],
};

export function relationship(w: WorldState, a: Villager, b: Villager) {
  if (partnerOf(w,a) === b) return '伴侣';
  if (a.parentIds?.includes(b.id) || b.parentIds?.includes(a.id)) return '亲子';
  if (closeKin(a,b)) return '亲人';
  if (a.mentorId === b.id || b.mentorId === a.id) return '师徒';
  if (a.friends.includes(b.name) || b.friends.includes(a.name)) return '好友';
  if (a.homeId && a.homeId === b.homeId) return '同住';
  return a.neighborhood === b.neighborhood ? '邻居' : '同乡';
}

export function gift(w: WorldState, v: Villager) {
  if (v.thanksDue || v.giftDay === w.dayCount) return '点心已经收到，等一封回信吧';
  if (w.resources.food < 2) return '需要 2 份粮食';
  w.resources.food -= 2;
  v.giftDay = w.dayCount;
  v.thanksDue = w.dayCount + 2;
  v.mood = Math.min(100, v.mood + 18);
  v.thought = '舍不得一下子吃完，留一半给邻居。';
  v.bubble = { text: '谢谢你的点心！', ttl: 4 };
  appendDiary(v, '第 ' + w.dayCount + ' 天收到一盒手作点心。');
  return v.name + ' 收下了点心';
}

export function appoint(w: WorldState, v: Villager, role: VillagerRole) {
  if (v.stage !== 'adult') return '只有成年居民能转职';
  if (v.role === role) return '已经在做这份工作了';
  v.role = role;
  v.bubble = {text: '我的新工作！', ttl: 3};
  const note = v.name + ' 成为了' + roleLabel(role);
  appendDiary(v, '第 ' + w.dayCount + ' 天，' + note);
  addChronicle(w,note);
  return note;
}

export function invite(w: WorldState, t: Tile, role: VillagerRole) {
  const cap = populationRoom(w).limit;
  if (w.villagers.length >= cap) return '暂无新名额，可以为现有居民转职';
  if (!t.unlocked || t.buildingId || t.terrain === 'water' || t.terrain === 'sky_void') return '请在空地迎接旅人';
  const v = createVillager(w,t.gx,t.gy,role,new Set(w.villagers.map(v=>v.name)),{stage:'adult'});
  v.settledDay = w.dayCount;
  w.villagers.push(v);
  houseFamilies(w);
  const note = roleLabel(role) + '「' + v.name + '」来到村里';
  addChronicle(w,note,'wonder');
  return note;
}

export function tendPet(w: WorldState, p: Pet, action: 'adopt'|'feed'|'stroke', owner?: Villager) {
  if (action === 'adopt') {
    if (p.status === 'adopted') return '已经有家了';
    if (!owner || owner.stage === 'child' || owner.petIds.length >= 2) return '请选择有空位的成年或长者家庭';
    adoptStrayPet(w,p,owner);
    return p.name + ' 与 ' + owner.name + ' 成为家人';
  }
  if (action === 'feed') {
    if (w.resources.food < 1) return '需要 1 份粮食';
    w.resources.food--;
    p.mood = Math.min(100,p.mood+12);
    p.affection = Math.min(100,p.affection+10);
    p.bubble = {text:'吃饱啦！', ttl:3};
    return p.name + ' 吃完了小点心';
  }
  petAnimalByUser(w,p);
  return p.name + ' 蹭了蹭你的手';
}

export function birthday(w: WorldState, v: Villager) {
  if (v.birthdayDay === w.dayCount) return '今天已经庆祝过了';
  if (w.resources.food < 4) return '需要 4 份粮食';
  w.resources.food -= 4;
  v.birthdayDay = w.dayCount;
  v.mood = 100;
  v.bubble = {text:'我许好愿啦！',ttl:5};
  const title = v.name + ' 的生日宴';
  w.ceremonies.push({id:nextId('cer'),kind:'birthday',tribeId:v.tribeId,gx:Math.round(v.gx),gy:Math.round(v.gy),
    title,subjectName:v.name,participants:[v.name],timer:18,maxTimer:18});
  if (w.ceremonies.length>3) w.ceremonies.shift();
  addChronicle(w,title + ' 开始了，大家一起分享蛋糕。','life');
  appendDiary(v,'第 ' + w.dayCount + ' 天，大家为我点起生日蜡烛。');
  return title;
}
