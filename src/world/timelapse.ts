import type { EraId, SeasonType } from './types';

export interface TimelapseFrame {
  id: string;
  day: number;
  era: EraId;
  season: SeasonType;
  label: string;
  dataUrl: string;
  capturedAt: number;
}

const TIMELAPSE_KEY = 'tiny_terrarium_timelapse_v1';
const MAX_FRAMES = 36;

export function loadTimelapseFrames(): TimelapseFrame[] {
  try {
    const raw = localStorage.getItem(TIMELAPSE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as TimelapseFrame[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveTimelapseFrames(frames: TimelapseFrame[]): void {
  try {
    localStorage.setItem(TIMELAPSE_KEY, JSON.stringify(frames.slice(-MAX_FRAMES)));
  } catch {
    // Trim older frames if quota is tight
    try {
      localStorage.setItem(TIMELAPSE_KEY, JSON.stringify(frames.slice(-14)));
    } catch {
      // Ignore
    }
  }
}

export function clearTimelapseFrames(): void {
  try {
    localStorage.removeItem(TIMELAPSE_KEY);
  } catch {
    // Ignore
  }
}

export function captureCanvasFrame(
  sourceCanvas: HTMLCanvasElement,
  meta: { day: number; era: EraId; season: SeasonType; label: string },
): TimelapseFrame | null {
  try {
    const thumb = document.createElement('canvas');
    thumb.width = 512;
    thumb.height = 288;
    const tctx = thumb.getContext('2d');
    if (!tctx) return null;
    tctx.drawImage(sourceCanvas, 0, 0, thumb.width, thumb.height);
    const dataUrl = thumb.toDataURL('image/jpeg', 0.72);
    return {
      id: `tl_${Date.now().toString(36)}`,
      day: meta.day,
      era: meta.era,
      season: meta.season,
      label: meta.label,
      dataUrl,
      capturedAt: Date.now(),
    };
  } catch {
    return null;
  }
}

// Export timelapse frames as a downloadable .webm movie via MediaRecorder
export async function exportTimelapseVideo(
  frames: TimelapseFrame[],
  fps = 3,
): Promise<Blob | null> {
  if (frames.length === 0 || typeof MediaRecorder === 'undefined') return null;

  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 360;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const stream = canvas.captureStream(fps);
  const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
    ? 'video/webm;codecs=vp9'
    : 'video/webm';
  const recorder = new MediaRecorder(stream, { mimeType: mime });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  const done = new Promise<Blob>((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mime }));
  });

  recorder.start();

  for (const frame of frames) {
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

  recorder.stop();
  return done;
}
