import { describe, expect, it } from 'vitest';
import { menuSnapshot } from '../../engine/menuSnapshot';
import { reframeAfterRemoval, SeaCamera } from '../../render/seaCamera';
import { createShowcase } from '../showcase';
import { DEFAULT_TRIBE_BLUEPRINTS, hydrateRealmFromJson, serializeRealm } from '../realm';
import { BOOKMARK_LIMIT, readBookmarks, readSeaView } from '../seaViews';

const sites = DEFAULT_TRIBE_BLUEPRINTS;
const camera = () => {
  const c = new SeaCamera();
  c.layout(sites, 1600, 1000);
  return c;
};

describe('群岛镜头和巡游', () => {
  it('previews two levels and recalls the exact shot without landing, even after resizing', () => {
    const c = camera();
    c.focus(sites[2].id, 'island');
    expect(c.advance(1.2, false)).toBeUndefined();
    const shot = c.snapshot();
    c.focus(sites[2].id, 'town');
    expect(c.advance(1.2, true)).toBeUndefined();
    expect(c.save().zoom).toBeGreaterThan(shot.zoom);
    expect(c.destination).toBe(sites[2].id);
    c.recall(shot);
    expect(c.advance(1.2, false)).toBeUndefined();
    expect(c.save()).toEqual({ ...shot, cruise: false });
    c.overview();
    c.pan(70, -80);
    const wide = c.save();
    c.layout(sites, 900, 650);
    expect(c.save()).toEqual(wide);
    c.enter(sites[0].id);
    c.layout(sites, 1300, 750);
    expect(c.advance(1, false)).toBe(sites[0].id);
    expect(c.advance(1, false)).toBeUndefined();
  });

  it('starts from the chosen coast, holds for the chosen interval and visits every island', () => {
    const c = camera();
    c.tour(sites[3].id);
    expect(c.destination).toBe(sites[3].id);
    c.advance(18, false, 60);
    expect(c.moving).toBe(false);
    c.advance(59, false, 60);
    expect(c.destination).toBe(sites[3].id);
    c.advance(1.1, false, 60);
    expect(c.destination).toBe(sites[4].id);
    const visited = new Set<string>();
    for (let t = 0; t < 250; t++) {
      expect(c.advance(.5, false, 8)).toBeUndefined();
      visited.add(c.destination!);
    }
    expect(visited).toEqual(new Set(sites.map(t => t.id)));
  });

  it('preserves the current crossing through both kinds of pause, preview and save/restore', () => {
    const c = camera();
    c.tour(sites[1].id);
    c.advance(2.6, false);
    const crossing = c.save();
    c.advance(10, true);
    expect(c.save()).toEqual(crossing);
    c.pauseTour();
    c.advance(10, false);
    const frozen = c.save();
    expect(c.canResume).toBe(true);
    expect(frozen).toEqual({ ...crossing, cruise: false });
    c.tour();
    c.advance(1, false);
    const again = camera();
    again.restore(frozen);
    again.tour();
    again.advance(1, false);
    expect(again.save()).toEqual(c.save());
    expect(again.save().leg!.phase).toBeGreaterThan(crossing.leg!.phase);
    again.zoomBy(1.1);
    expect(again.save().leg).toBeUndefined();
    expect(again.cruise).toBe(false);
    expect(reframeAfterRemoval(crossing, sites, sites[1].id)).toMatchObject({ zoom: 1, cruise: true });
    expect(reframeAfterRemoval(crossing, sites, sites[1].id).leg).toBeUndefined();
  });

  it('persists camera settings independently of village identity and filters invalid additions', () => {
    const { realm, activeWorld } = createShowcase('lindong');
    const c = camera();
    c.tour(sites[1].id);
    c.advance(2, false);
    realm.seaView = c.save();
    realm.seaStay = 60;
    realm.seaBookmarks = [{ id: 'dock', name: '码头', shot: c.snapshot() }];
    const raw = serializeRealm(realm, activeWorld);
    const restored = hydrateRealmFromJson(raw)!;
    expect(restored.realm.seaView).toEqual(realm.seaView);
    expect(restored.realm.seaBookmarks).toEqual(realm.seaBookmarks);
    expect(restored.realm.seaStay).toBe(60);
    const ctx = { guest: false, protectedSave: false, paused: false, muted: true, lowPower: false, onBattery: false };
    expect(menuSnapshot(restored.activeWorld, restored.realm, ctx).seaBookmarks).toEqual([
      { id: 'dock', name: '码头', checked: false },
    ]);
    expect(menuSnapshot(restored.activeWorld, restored.realm, { ...ctx, guest: true }).seaBookmarks).toEqual([]);
    const bad = JSON.parse(raw);
    bad.seaView.leg.id = 'retired';
    bad.seaStay = -1;
    bad.seaBookmarks.push(null, { id: 'b', name: '', shot: {} }, bad.seaBookmarks[0]);
    const recovered = hydrateRealmFromJson(JSON.stringify(bad))!;
    expect(recovered.activeWorld.tribeId).toBe('tribe_lindong');
    expect(recovered.realm.seaView?.leg).toBeUndefined();
    expect(recovered.realm.seaStay).toBeUndefined();
    expect(recovered.realm.seaBookmarks).toEqual(realm.seaBookmarks);
    expect(readBookmarks(Array.from({ length: 10 }, (_, n) => ({
      name: '港湾', id: String(n), shot: c.snapshot(),
    })))).toHaveLength(BOOKMARK_LIMIT);
  });

  it('continues an older cruise without route data and restores a focused shot only for existing islands', () => {
    const c = camera();
    c.restore({ x: -330, y: -1100, zoom: 2.5, cruise: true });
    expect(c.destination).toBe('tribe_lindong');
    c.focus('tribe_yingxue', 'town');
    const view = c.save();
    expect(readSeaView(view, new Set(sites.map(s => s.id)))).toEqual(view);
    expect(readSeaView(view, new Set())?.focus).toBeUndefined();
    c.restore(view);
    expect(c.focusKind).toBe('town');
    expect(c.moving).toBe(false);
  });
});
