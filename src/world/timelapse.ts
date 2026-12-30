import { recordScene } from '../engine/capture';
import type { EraId, SeasonType } from './types';

export interface TimelapseFrame {
  id: string;
  day: number;
  era: EraId;
  season: SeasonType;
  label: string;
  dataUrl: string;
  capturedAt: number;
  pair?: string;
  renovated?: boolean;
}

const LEGACY_KEY = 'tiny_terrarium_timelapse_v1';
const MAX_FRAMES = 36;
export function albumKey(w: { tribeId: string; seed: number }) {
  return 'album/' + encodeURIComponent(w.tribeId) + '/' + w.seed;
}

function validFrames(raw: unknown): TimelapseFrame[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (f) =>
        typeof f?.dataUrl === 'string' &&
        f.dataUrl.startsWith('data:image/jpeg') &&
        typeof f.label === 'string' &&
        typeof f.id === 'string',
    )
    .slice(-MAX_FRAMES);
}
export function legacyFrames() {
  try {
    return validFrames(JSON.parse(localStorage.getItem(LEGACY_KEY) ?? '[]'));
  } catch {
    return [];
  }
}

// Never evict one half of a milestone. Protect pairs from routine three-day photos.
export function appendPhotos(existing: TimelapseFrame[], add: TimelapseFrame[]) {
  const list = existing.concat(add);
  while (list.length > MAX_FRAMES) {
    const i = list.findIndex((f, i) => !f.pair && i < list.length - add.length);
    if (i >= 0) list.splice(i, 1);
    else {
      const pair = list.shift()?.pair;
      if (pair) {
        for (let j = list.length - 1; j >= 0; j--) if (list[j].pair === pair) list.splice(j, 1);
      }
    }
  }
  return list;
}

export function comparison(frames: TimelapseFrame[], current?: TimelapseFrame) {
  const pair =
    current?.pair ??
    frames
      .slice()
      .reverse()
      .find((f) => f.pair)?.pair;
  if (!pair) return [];
  const versions = frames.filter((f) => f.pair === pair);
  return versions.length > 1 ? [versions[0], versions[versions.length - 1]] : [];
}

let database: Promise<IDBDatabase | null> | undefined;
function openAlbums() {
  return (database ??= new Promise<IDBDatabase | null>((resolve) => {
    try {
      const request = indexedDB.open('tiny_terrarium_photos', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('albums');
      request.onsuccess = () => resolve(request.result);
      request.onblocked = request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  }));
}

// Serialize switches and writes, including A -> B -> A while a save is in flight.
let queue = Promise.resolve();
function access<T>(operation: () => Promise<T>) {
  const result = queue.then(operation);
  queue = result.then(
    () => {},
    () => {},
  );
  return result;
}
// The original array is read in place. The next edit migrates it atomically
// to a short ordered index and immutable per-photo records in the same store.
// An empty index distinguishes "cleared" from "never opened".
function storage(key: string, write?: TimelapseFrame[]) {
  return access(async () => {
    const db = await openAlbums();
    const fallback = 'tiny_terrarium_' + key;
    function readLegacy() {
      const raw = localStorage.getItem(fallback);
      return raw == null ? undefined : validFrames(JSON.parse(raw));
    }
    if (!db) {
      if (!write) return readLegacy();
      localStorage.setItem(fallback, JSON.stringify(write));
      return write;
    }
    return new Promise<TimelapseFrame[] | undefined>((resolve, reject) => {
      const tx = db.transaction('albums', write ? 'readwrite' : 'readonly');
      const store = tx.objectStore('albums');
      const request = store.get(key);
      let frames: TimelapseFrame[] | undefined;
      request.onsuccess = () => {
        const record = request.result;
        const ids: string[] | undefined = record?.ids;
        if (ids !== undefined && (!Array.isArray(ids) || ids.length > MAX_FRAMES ||
            !ids.every(id => typeof id === 'string'))) {
          tx.abort();
          return;
        }
        if (write) {
          const next = write.map(f => f.id);
          for (const id of ids ?? []) if (!next.includes(id)) store.delete([key, id]);
          for (const frame of write) if (!ids?.includes(frame.id)) store.put(frame, [key, frame.id]);
          store.put({ ids: next }, key);
        } else if (ids) {
          const photos: TimelapseFrame[] = [];
          frames = photos;
          ids.forEach((id, index) => {
            const photo = store.get([key, id]);
            photo.onsuccess = () => {
              const [valid] = validFrames([photo.result]);
              if (valid?.id !== id) tx.abort();
              else photos[index] = valid;
            };
          });
        } else if (record !== undefined) frames = validFrames(record);
        else {
          try { frames = readLegacy(); } catch { frames = []; }
        }
      };
      tx.onabort = () => reject(tx.error);
      tx.oncomplete = () => resolve(write ?? frames);
    });
  });
}

// A rolling album can evict a photo before the one the user is reading.
export function photoIndex(frames: TimelapseFrame[], id?: string) {
  if (!id) return Math.max(0, frames.length - 1);
  return Math.max(0, frames.findIndex(f => f.id === id));
}

export class TribeAlbum {
  frames: TimelapseFrame[] = [];
  ready = false;
  firstVisit = false;
  warning = '';
  private readonly key: string;
  constructor(
    public readonly world: { tribeId: string; seed: number },
    private change: (album: TribeAlbum) => void,
    private transient = false,
  ) {
    this.key = albumKey(world);
    if (transient) {
      this.ready = true;
      return;
    }
    void storage(this.key).then(
      (previous) => {
        const pending = this.frames;
        this.firstVisit = previous === undefined && !pending.length;
        this.frames = appendPhotos(previous ?? [], pending);
        this.ready = true;
        if (pending.length) this.save();
        this.change(this);
      },
      () => {
        this.warning = '相册读取失败，暂时只在本次查看期间保留新照片。';
        this.ready = true;
        this.transient = true;
        this.change(this);
      },
    );
  }
  add(...photos: TimelapseFrame[]) {
    this.firstVisit = false;
    this.frames = appendPhotos(this.frames, photos);
    this.save();
    this.change(this);
  }
  renovated(photo: TimelapseFrame) {
    const milestone = this.frames
      .slice()
      .reverse()
      .find((f) => f.pair && f.era === photo.era && f.id !== f.pair);
    if (!milestone?.renovated) this.add({ ...photo, pair: milestone?.pair, renovated: true });
  }
  clear() {
    if (!this.ready) return;
    this.firstVisit = false;
    this.frames = [];
    this.save();
    this.change(this);
  }
  private save() {
    if (!this.ready || this.transient) return;
    const frames = this.frames;
    void storage(this.key, frames).then(
      () => {
        if (this.frames === frames && this.warning) {
          this.warning = '';
          this.change(this);
        }
      },
      () => {
        if (this.frames !== frames) return;
        this.warning = '相册写入失败，请导出要保留的照片。';
        this.change(this);
      },
    );
  }
}

let sequence = 0;
export function captureCanvasFrame(
  sourceCanvas: HTMLCanvasElement,
  meta: { day: number; era: EraId; season: SeasonType; label: string },
): TimelapseFrame | null {
  if (!sourceCanvas.width || !sourceCanvas.height) return null;
  let thumb: HTMLCanvasElement | undefined;
  try {
    thumb = document.createElement('canvas');
    thumb.width = 512;
    thumb.height = 288;
    const tctx = thumb.getContext('2d');
    if (!tctx) return null;
    const scale = Math.min(thumb.width / sourceCanvas.width, thumb.height / sourceCanvas.height);
    const w = sourceCanvas.width * scale,
      h = sourceCanvas.height * scale;
    tctx.fillStyle = '#151f24';
    tctx.fillRect(0, 0, thumb.width, thumb.height);
    tctx.drawImage(sourceCanvas, (thumb.width - w) / 2, (thumb.height - h) / 2, w, h);
    const dataUrl = thumb.toDataURL('image/jpeg', 0.72);
    return {
      id: `tl_${Date.now().toString(36)}_${++sequence}`,
      day: meta.day,
      era: meta.era,
      season: meta.season,
      label: meta.label,
      dataUrl,
      capturedAt: Date.now(),
    };
  } catch {
    return null;
  } finally {
    if (thumb) thumb.width = thumb.height = 0;
  }
}

// Export timelapse frames as a downloadable movie via MediaRecorder
export async function exportTimelapseVideo(
  frames: TimelapseFrame[],
  fps = 3,
  cancelled = () => false,
): Promise<Blob | null> {
  if (frames.length === 0 || typeof MediaRecorder === 'undefined') return null;

  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 360;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const recording = recordScene(canvas, fps);
  const result = recording.done.catch(() => null);
  try {
    for (const frame of frames) {
      if (cancelled()) break;
      const img = await new Promise<HTMLImageElement | null>((resolve) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => resolve(null);
        el.src = frame.dataUrl;
      });
      if (img) {
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        ctx.fillStyle = 'rgba(18, 17, 15, 0.72)';
        ctx.fillRect(14, canvas.height - 38, 220, 26);
        ctx.fillStyle = '#f6efe2';
        ctx.font = '600 13px -apple-system, "PingFang SC", sans-serif';
        ctx.fillText(`第 ${frame.day} 天 · 时代 ${frame.era} · ${frame.label}`, 24, canvas.height - 21);
      }
      await new Promise((r) => window.setTimeout(r, Math.round(1000 / fps)));
    }
  } finally {
    recording.stop();
  }
  return cancelled() ? null : result;
}
