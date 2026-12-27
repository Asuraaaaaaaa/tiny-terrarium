import { useEffect, useState } from 'react';
import { Camera, Download, Film, Pause, Play, Trash2, X } from 'lucide-react';
import { exportTimelapseVideo, type TimelapseFrame } from '../world/timelapse';
import { SEASON_LABEL } from '../world/types';

interface TimelapseModalProps {
  frames: TimelapseFrame[];
  onCaptureNow: () => void;
  onClearAll: () => void;
  onClose: () => void;
}

export function TimelapseModal({
  frames,
  onCaptureNow,
  onClearAll,
  onClose,
}: TimelapseModalProps) {
  const [index, setIndex] = useState(() => Math.max(0, frames.length - 1));
  const [playing, setPlaying] = useState(false);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (index >= frames.length) {
      setIndex(Math.max(0, frames.length - 1));
    }
  }, [frames.length, index]);

  useEffect(() => {
    if (!playing || frames.length <= 1) return;
    const timer = window.setInterval(() => {
      setIndex((prev) => (prev + 1) % frames.length);
    }, 550);
    return () => window.clearInterval(timer);
  }, [playing, frames.length]);

  const current = frames[index] ?? null;

  const handleDownloadFrame = () => {
    if (!current) return;
    const a = document.createElement('a');
    a.href = current.dataUrl;
    a.download = `tiny-terrarium-day-${current.day}.jpg`;
    a.click();
  };

  const handleExportVideo = async () => {
    if (frames.length === 0 || exporting) return;
    setExporting(true);
    try {
      const blob = await exportTimelapseVideo(frames, 3);
      if (blob) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `tiny-terrarium-timelapse-${Date.now()}.webm`;
        a.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      }
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="timelapse-modal" onClick={(e) => e.stopPropagation()}>
        <div className="panel-header">
          <div className="panel-title">
            <Film size={15} color="#e5b567" />
            文明延时摄影馆（{frames.length} 帧记忆）
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭延时影集">
            <X size={14} />
          </button>
        </div>

        <div className="timelapse-stage">
          {current ? (
            <>
              <img src={current.dataUrl} alt={current.label} className="timelapse-img" />
              <div className="timelapse-caption">
                第 {current.day} 天 · {SEASON_LABEL[current.season]} · 时代 {current.era} · {current.label}
              </div>
            </>
          ) : (
            <div className="timelapse-empty">
              还没有历史快照。小镇会在时代跃迁、新岛开拓时自动留影，也可以现在手动拍一张！
            </div>
          )}
        </div>

        {frames.length > 1 && (
          <input
            type="range"
            min={0}
            max={frames.length - 1}
            value={index}
            onChange={(e) => {
              setPlaying(false);
              setIndex(Number(e.target.value));
            }}
            className="timelapse-slider"
          />
        )}

        <div className="timelapse-actions">
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="icon-btn primary"
              disabled={frames.length <= 1}
              onClick={() => setPlaying((p) => !p)}
            >
              {playing ? <Pause size={13} /> : <Play size={13} />}
              {playing ? '暂停回放' : '播放延时电影'}
            </button>

            <button type="button" className="icon-btn active" onClick={onCaptureNow}>
              <Camera size={13} />
              立刻留影一帧
            </button>
          </div>

          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="icon-btn" disabled={!current} onClick={handleDownloadFrame}>
              <Download size={13} />
              保存海报
            </button>
            <button
              type="button"
              className="icon-btn"
              disabled={frames.length === 0 || exporting}
              onClick={() => void handleExportVideo()}
            >
              <Film size={13} />
              {exporting ? '合成中…' : '导出视频'}
            </button>
            <button type="button" className="icon-btn" disabled={frames.length === 0} onClick={onClearAll} title="清空快照">
              <Trash2 size={13} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
