import { describe, expect, it } from 'vitest';
import { chart, reframeAfterRemoval } from '../../render/seaCamera';
import {
  discoverNewTribeInRealm, hydrateRealmFromJson, removalDestination,
  removeTribeFromRealm, serializeRealm, switchActiveTribeInRealm,
} from '../realm';
import { bond } from '../relations';
import { createShowcase } from '../showcase';

describe('删除探索所得的部落', () => {
  it('protects all five founding IDs even after renaming or reordering', () => {
    const { realm, activeWorld } = createShowcase('lindong');
    const extra = discoverNewTribeInRealm(realm, 'fixed')!;
    realm.tribes.reverse();
    const founders = realm.tribes.slice(1);
    expect(founders).toHaveLength(5);
    founders[0].name = extra.name;
    for (const { id } of [...founders, { id: 'missing' }]) {
      expect(removalDestination(realm.tribes, activeWorld.tribeId, id)).toBeUndefined();
      expect(removeTribeFromRealm(realm, activeWorld, id)).toBeNull();
    }
    expect(realm.tribes).toHaveLength(6);
    expect(removalDestination([extra], extra.id, extra.id)).toBeUndefined();
  });

  it('keeps the live village and unrelated routes, including after a reload', () => {
    const { realm, activeWorld } = createShowcase('lindong');
    const extra = discoverNewTribeInRealm(realm, 'fixed')!;
    const other = discoverNewTribeInRealm(realm, 'fixed')!;
    const from = activeWorld.tribeId;
    const keep = { ...bond(realm, from, other.id), trust: 89, crossings: 7 };
    realm.routes = [bond(realm, from, extra.id), keep, bond(realm, extra.id, other.id)];
    activeWorld.society.stayLocal = true;
    const next = removeTribeFromRealm(realm, activeWorld, extra.id)!;
    expect(next.world).toBe(activeWorld);
    expect(realm.tribes).toHaveLength(7);
    expect(realm.routes).toHaveLength(3);
    const saved = hydrateRealmFromJson(serializeRealm(next.realm, next.world))!;
    expect(saved.realm.routes).toEqual([keep]);
    expect(saved.realm.activeTribeId).toBe(from);
    expect(saved.activeWorld.society.stayLocal).toBe(true);
    expect(saved.realm.tribes.map(t => t.id)).toEqual(realm.tribes.filter(t => t !== extra).map(t => t.id));
    expect(removeTribeFromRealm(next.realm, next.world, extra.id)).toBeNull();
  });

  it('loads 青岚河谷 before retiring the active discovery and refuses a broken fallback', () => {
    const { realm, activeWorld } = createShowcase('lindong');
    const extra = discoverNewTribeInRealm(realm, 'fixed')!;
    const { world } = switchActiveTribeInRealm(realm, activeWorld, extra.id)!;
    expect(removeTribeFromRealm(realm, activeWorld, extra.id)).toBeNull();
    const next = removeTribeFromRealm(realm, world, extra.id)!;
    expect(next.world.tribeId).toBe('tribe_qinglan');
    expect(next.realm.activeTribeId).toBe(next.world.tribeId);
    expect(next.realm.tribes).toHaveLength(5);
    realm.tribes[0].worldJson = 'broken';
    expect(removeTribeFromRealm(realm, world, extra.id)).toBeNull();
    expect(realm.activeTribeId).toBe(extra.id);
    expect(realm.tribes).toHaveLength(6);
  });

  it('frees a site at capacity without moving the other islands or leaving a pin at sea', () => {
    const { realm, activeWorld } = createShowcase('lindong');
    for (let i = 0; i < 4; i++) discoverNewTribeInRealm(realm, 'fixed');
    expect(discoverNewTribeInRealm(realm, 'fixed')).toBeNull();
    const old = chart(realm.tribes);
    const extra = realm.tribes[5];
    const pinned = { x: old[5].x, y: old[5].y, zoom: 5, cruise: true };
    expect(reframeAfterRemoval(pinned, realm.tribes, extra.id)).toMatchObject({ zoom: 1, cruise: true });
    expect(reframeAfterRemoval(pinned, realm.tribes, old[6].id)).toEqual(pinned);
    const next = removeTribeFromRealm(realm, activeWorld, extra.id)!;
    const replacement = discoverNewTribeInRealm(next.realm, 'fixed')!;
    expect(replacement.id).not.toBe(extra.id);
    expect([replacement.mapX, replacement.mapY]).toEqual([extra.mapX, extra.mapY]);
    const fresh = chart(next.realm.tribes);
    expect(fresh.slice(0, -1)).toEqual(old.filter(i => i.id !== extra.id));
    expect(fresh.at(-1)).toEqual({ ...old[5], id: replacement.id });
  });
});
