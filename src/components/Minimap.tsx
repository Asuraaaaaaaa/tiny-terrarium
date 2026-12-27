import { useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight, Globe2 } from 'lucide-react';
import type { CameraState } from '../render/isoCamera';
import type { RealmTribeSummary } from '../world/realm';
import type { WorldState } from '../world/types';

interface MinimapProps {
  world: WorldState | null;
  camera: CameraState;
  realmTribes: RealmTribeSummary[];
  activeTribeId: string;
  followingVillagerId: string | null;
  onJumpToGrid: (gx: number, gy: number, zoom?: number) => void;
  onSwitchTribe: (tribeId: string) => void;
  onOpenWorldMap: () => void;
}

const SIZE = 152;

export function Minimap({
  world,
  camera,
  realmTribes,
  activeTribeId,
  followingVillagerId,
  onJumpToGrid,
  onSwitchTribe,
  onOpenWorldMap,
}: MinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const terrainLayerRef = useRef<{ canvas: HTMLCanvasElement; key: string } | null>(null);
  const draggingRef = useRef(false);

  useEffect(() => {
    let timer = 0;
    const draw = () => {
      timer = window.setTimeout(draw, 140);
      const cvs = canvasRef.current;
      if (!cvs || !world) return;
      const ctx = cvs.getContext('2d');
      if (!ctx) return;

      const scale = SIZE / world.gridW;
      const tKey = `${world.tribeId}/${world.seed}/${world.season}/${world.terrainVersion}/${world.unlockedZones.length}`;
      if (!terrainLayerRef.current || terrainLayerRef.current.key !== tKey) {
        const off = terrainLayerRef.current?.canvas ?? document.createElement('canvas');
        off.width = SIZE;
        off.height = SIZE;
        const octx = off.getContext('2d')!;
        octx.fillStyle = 'rgba(14, 22, 38, 0.78)';
        octx.fillRect(0, 0, SIZE, SIZE);
        for (const t of world.tiles) {
          if (!t.unlocked || t.terrain === 'sky_void') continue;
          if (t.terrain === 'water') {
            octx.fillStyle = t.bridge ? '#d6be96' : '#3a7ca5';
          } else if (t.protectedPark) {
            octx.fillStyle = '#e59bb8';
          } else if (t.terrain === 'stone') {
            octx.fillStyle = '#8b95a0';
          } else if (t.zone === 'sky_isle') {
            octx.fillStyle = '#7ad6e8';
          } else {
            octx.fillStyle =
              world.season === 'winter' ? '#c8d8e6' : world.season === 'autumn' ? '#b89f52' : '#6fa458';
          }
          octx.fillRect(t.gx * scale, t.gy * scale, Math.ceil(scale), Math.ceil(scale));
        }
        terrainLayerRef.current = { canvas: off, key: tKey };
      }

      ctx.clearRect(0, 0, SIZE, SIZE);
      ctx.drawImage(terrainLayerRef.current.canvas, 0, 0);

      // Active tree fires
      for (const t of world.tiles) {
        if (t.unlocked && t.resource && t.resource.burning > 0) {
          ctx.fillStyle = '#ff5b36';
          ctx.fillRect(t.gx * scale - 1, t.gy * scale - 1, 4, 4);
        }
      }

      // Buildings
      for (const b of world.buildings) {
        ctx.fillStyle = b.progress < 1 ? '#ffe66d' : '#f0b865';
        ctx.fillRect(b.gx * scale - 1, b.gy * scale - 1, 3.2, 3.2);
      }

      // Pets
      for (const pet of world.pets) {
        ctx.fillStyle = pet.status === 'stray' ? '#ffc2d6' : '#ffe4a8';
        ctx.fillRect(pet.gx * scale - 1, pet.gy * scale - 1, 2.4, 2.4);
      }

      // Active ceremonies
      for (const cer of world.ceremonies) {
        const pulse = 3.5 + Math.sin(world.elapsed * 6) * 1.4;
        ctx.strokeStyle = cer.kind === 'wedding' ? '#ff85b3' : cer.kind === 'funeral' ? '#fff4d6' : '#8ee8ff';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(cer.gx * scale, cer.gy * scale, pulse, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Active community event
      if (world.activeEvent) {
        const pulse = 4 + Math.sin(world.elapsed * 5) * 1.6;
        ctx.strokeStyle = '#ffbf69';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(world.activeEvent.gx * scale, world.activeEvent.gy * scale, pulse, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Merchant ship
      if (world.merchantShip) {
        ctx.fillStyle = '#6ce5ff';
        ctx.beginPath();
        ctx.arc(world.merchantShip.gx * scale, world.merchantShip.gy * scale, 3, 0, Math.PI * 2);
        ctx.fill();
      }

      // Wild beasts
      for (const bst of world.beasts) {
        if (bst.state === 'flee') continue;
        ctx.fillStyle = '#ff595e';
        ctx.beginPath();
        ctx.arc(bst.gx * scale, bst.gy * scale, 3, 0, Math.PI * 2);
        ctx.fill();
      }

      // Followed villager
      if (followingVillagerId) {
        const fv = world.villagers.find((v) => v.id === followingVillagerId);
        if (fv) {
          ctx.fillStyle = '#7bf5a8';
          ctx.beginPath();
          ctx.arc(fv.gx * scale, fv.gy * scale, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Camera viewport box
      const cx = (world.gridW - 1) * 0.5;
      const cy = (world.gridH - 1) * 0.5;
      const a = -camera.panX / 27;
      const b = -camera.panY / 13.5;
      const camGx = Math.max(0, Math.min(world.gridW, (a + b) * 0.5 + cx));
      const camGy = Math.max(0, Math.min(world.gridH, (b - a) * 0.5 + cy));
      const boxR = Math.max(8, 22 / Math.max(0.5, camera.zoom));
      ctx.strokeStyle = 'rgba(255, 244, 214, 0.85)';
      ctx.lineWidth = 1.3;
      ctx.strokeRect(camGx * scale - boxR, camGy * scale - boxR, boxR * 2, boxR * 2);
    };
    draw();
    return () => window.clearTimeout(timer);
  }, [camera, followingVillagerId, world]);

  const jumpFromPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!world) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const gx = Math.max(0, Math.min(world.gridW - 1, ((e.clientX - rect.left) / rect.width) * world.gridW));
    const gy = Math.max(0, Math.min(world.gridH - 1, ((e.clientY - rect.top) / rect.height) * world.gridH));
    onJumpToGrid(gx, gy);
  };

  if (!world) return null;

  const curIdx = Math.max(0, realmTribes.findIndex((t) => t.id === activeTribeId));
  const stepTribe = (delta: number) => {
    if (realmTribes.length <= 1) return;
    const nextIdx = (curIdx + delta + realmTribes.length) % realmTribes.length;
    onSwitchTribe(realmTribes[nextIdx].id);
  };

  return (
    <div className="minimap-card">
      <div className="minimap-header">
        <span>{world.tribeEmblem} 领地雷达</span>
        <span className="minimap-legend">点图飞镜</span>
      </div>
      <canvas
        ref={canvasRef}
        width={SIZE}
        height={SIZE}
        className="minimap-canvas"
        onPointerDown={(e) => {
          draggingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          jumpFromPointer(e);
        }}
        onPointerMove={(e) => {
          if (draggingRef.current) jumpFromPointer(e);
        }}
        onPointerUp={() => {
          draggingRef.current = false;
        }}
      />

      {/* Seamless Tribe World Switcher Bar */}
      <div className="realm-nav-bar">
        <button
          type="button"
          className="realm-step-btn"
          onClick={() => stepTribe(-1)}
          title="切换到上一个独立部落"
        >
          <ChevronLeft size={13} />
        </button>
        <button
          type="button"
          className="realm-map-btn"
          onClick={onOpenWorldMap}
          title="打开大世界版图，查看并切换全部独立部落（每个部落独立演进！）"
        >
          <Globe2 size={12} />
          <span>大世界 ({realmTribes.length}部落)</span>
        </button>
        <button
          type="button"
          className="realm-step-btn"
          onClick={() => stepTribe(1)}
          title="切换到下一个独立部落"
        >
          <ChevronRight size={13} />
        </button>
      </div>
    </div>
  );
}
