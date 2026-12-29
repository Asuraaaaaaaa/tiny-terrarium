import { createPet, tileAt } from './mapGen';
import { isWalkable } from './pathfinding';
import { addChronicle, appendDiary } from './chronicle';
import { populationRoom } from './households';
import type { Pet, WorldState } from './types';

export function petStage(p: Pet) {
  return p.age < 2 ? '幼崽' : p.age >= p.lifespan - 4 ? '老年' : '成年';
}

function rememberPet(w: WorldState, p: Pet) {
  const owner = w.villagers.find(v => v.id === p.ownerId);
  for (const v of w.villagers) v.petIds = v.petIds.filter(id => id !== p.id);
  if (w.selectedPetId === p.id) w.selectedPetId = null;
  if (owner) appendDiary(owner, `第 ${w.dayCount} 天，在窗前给${p.name}留了一束花。记得它最爱${p.favoriteThing}。`);
  w.petMemories.unshift({ name: p.name, species: p.species, day: w.dayCount, age: p.age, owner: owner?.name ?? null });
  if (w.petMemories.length > 24) w.petMemories.length = 24;
  addChronicle(w, `${p.name}在熟悉的小镇安静地走完了 ${p.age} 年。大家把它的名字写进了年鉴。`, 'memorial');
  w.terrainVersion++;
}

// One opportunity per village day. Birthdays may occur at a very different pace.
export function welcomeYoung(w: WorldState) {
  if (w.crisis.active || w.resources.food < 40 || w.pets.length >= populationRoom(w).petLimit) return;
  const adults = w.pets.filter(p => p.status === 'adopted' && petStage(p) === '成年');
  const parents = adults.filter(p => adults.some(other => other !== p && p.species === other.species &&
    p.parentName !== other.name && other.parentName !== p.name && (!p.parentName || p.parentName !== other.parentName)) &&
    w.villagers.some(v => v.id === p.ownerId && v.stage !== 'child' && v.petIds.length < 2));
  if (!parents.length || Math.random() >= .25) return;
  const parent = parents[Math.floor(Math.random() * parents.length)];
  const owner = w.villagers.find(v => v.id === parent.ownerId);
  if (!owner) return;
  const home = w.buildings.find(b => b.id === owner.homeId);
  const center = home ?? owner;
  const spot = w.tiles.find(t => isWalkable(t) && !t.bridge && !t.resource?.burning &&
    Math.hypot(t.gx - center.gx, t.gy - center.gy) < 1.8) ?? tileAt(w, owner.gx, owner.gy);
  if (!spot || !isWalkable(spot) || spot.bridge || spot.resource?.burning) return;
  const baby = createPet(w, spot.gx, spot.gy, {
    ownerId: owner.id, ownerName: owner.name, status: 'adopted', species: parent.species,
    existingNames: new Set([...w.pets, ...w.petMemories].map(p => p.name)),
  });
  baby.age = 0;
  baby.coat = parent.coat;
  baby.parentName = parent.name;
  owner.petIds.push(baby.id);
  w.pets.push(baby);
  w.terrainVersion++;
  const story = `${owner.name}家迎来${parent.name}的幼崽「${baby.name}」，连毛色都一样。`;
  appendDiary(owner, story);
  addChronicle(w, story, 'growth');
}

// Use the existing birthday clock. Weather, lighting and FPS never age pets.
export function agePets(w: WorldState) {
  const peaceful = w.crisis.mode === 'peaceful';
  const survivors: Pet[] = [];
  for (const pet of w.pets) {
    if (peaceful && pet.age >= pet.lifespan - 1) {
      survivors.push(pet);
      continue;
    }
    pet.age++;
    if (pet.age >= pet.lifespan) {
      rememberPet(w, pet);
      continue;
    }
    if (pet.age === 2 || pet.age === pet.lifespan - 4) {
      addChronicle(w, pet.age === 2 ? pet.name + '长大了，开始独自探索街巷。' : pet.name + '步入老年，喜欢窝在家门口晒太阳。', 'life');
    }
    survivors.push(pet);
  }
  if (w.pets.length !== survivors.length) w.pets = survivors;
}
