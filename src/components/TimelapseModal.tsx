import { useEffect, useRef, useState } from 'react';
import { Camera, Download, Film, Pause, Play, Trash2, X } from 'lucide-react';
import { exportBlobFile, exportDataUrlFile } from '../world/persistence';
import { comparison, photoIndex, legacyFrames, exportTimelapseVideo, type TimelapseFrame } from '../world/timelapse';
import { SEASON_LABEL } from '../world/types';

interface TimelapseModalProps {
  frames: TimelapseFrame[];
  tribeName: string;
  warning: string;
  ready: boolean;
  onCaptureNow: () => void;
  onClearAll: () => void;
  onClose: () => void;
}

export function TimelapseModal({
  frames: photos,
  tribeName,
  warning,
  ready,
  onCaptureNow,
  onClearAll,
  onClose,
}: TimelapseModalProps) {
  const [archive] = useState(() => (ready ? legacyFrames() : []));
  const [legacy, setLegacy] = useState(false);
  const [compare, setCompare] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const frames = legacy ? archive : photos;
  const [selected, setSelected] = useState<string>();
  const index = photoIndex(frames, selected);
  const [playing, setPlaying] = useState(false);
  const closed = useRef(false);
  const [exportError, setExportError] = useState('');
  useEffect(() => {
    closed.current = false;
    return () => {
      closed.current = true;
    };
  }, []);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (!frames.length) {
      setPlaying(false);
      setCompare(false);
      setSelected(undefined);
    } else if (selected && selected !== frames[index]?.id) setSelected(frames[index].id);
  }, [frames, index, selected]);

  useEffect(() => {
    if (!playing || frames.length <= 1) return;
    const timer = window.setInterval(() => {
      setSelected(prev => frames[(photoIndex(frames, prev) + 1) % frames.length].id);
    }, 550);
    return () => window.clearInterval(timer);
  }, [playing, frames]);

  const current = frames[index] ?? null;
  const together = comparison(frames, current ?? undefined);
  const comparing = compare && together.length === 2;
  useEffect(() => {
    setConfirmClear(false);
  }, [frames]);
  useEffect(() => {
    if (!confirmClear) return;
    const id = window.setTimeout(() => setConfirmClear(false), 3500);
    return () => window.clearTimeout(id);
  }, [confirmClear]);

  const handleDownloadFrame = () => {
    if (!current) return;
    exportDataUrlFile(current.dataUrl, `tiny-terrarium-day-${current.day}.jpg`);
  };

  const handleExportVideo = async () => {
    if (frames.length === 0 || exporting) return;
    setExporting(true);
    setExportError('');
    try {
      const blob = await exportTimelapseVideo(frames, 3, () => closed.current);
      if (closed.current) return;
      if (!blob) throw Error('无可用视频');
      const ext = blob.type.includes('mp4') ? 'mp4' : 'webm';
      await exportBlobFile(blob, `tiny-terrarium-timelapse-${Date.now()}.${ext}`);
    } catch {
      setExportError('视频导出失败，可以改用单帧照片。');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className={'timelapse-modal' + (comparing ? ' comparing' : '')} onClick={(e) => e.stopPropagation()}>
        {exportError && <div role="alert">{exportError}</div>}
        <div className="panel-header">
          <div className="panel-title">
            <Film size={15} color="#e5b567" />
            {legacy ? '旧版影集' : tribeName + ' · 历史相册'}　{frames.length} 帧
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭延时影集">
            <X size={14} />
          </button>
        </div>

        {warning && <div role="alert">{warning}</div>}
        <div className="album-switch">
          {!legacy && together.length === 2 && (
            <button
              type="button"
              aria-pressed={comparing}
              className="icon-btn"
              onClick={() => {
                setCompare(!compare);
                setPlaying(false);
                if (!compare) setSelected(together[1].id);
              }}
            >
              {comparing ? '单帧浏览' : '时代对比'}
            </button>
          )}
          {archive.length > 0 && (
            <button
              type="button"
              className="icon-btn"
              onClick={() => {
                setSelected(undefined);
                setLegacy(!legacy);
                setPlaying(false);
                setCompare(false);
              }}
            >
              {legacy ? '返回本部落' : '旧版影集'}
            </button>
          )}
          {legacy && <small>旧照片没有部落标记，保留在这里供回看和导出。</small>}
        </div>
        {comparing ? (
          <div className="album-pair">
            {together.map((f) => (
              <figure key={f.id}>
                <img src={f.dataUrl} alt={f.label} />
                <figcaption>
                  {f.label} · 第 {f.day} 天
                </figcaption>
              </figure>
            ))}
          </div>
        ) : (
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
        )}

        {frames.length > 1 && (
          <input
            type="range"
            aria-label="选择历史照片"
            min={0}
            max={frames.length - 1}
            value={index}
            onChange={(e) => {
              setPlaying(false);
              setSelected(frames[Number(e.target.value)]?.id);
              setCompare(false);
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
              onClick={() => {
                setCompare(false);
                setPlaying((p) => !p);
              }}
            >
              {playing ? <Pause size={13} /> : <Play size={13} />}
              {playing ? '暂停回放' : '播放延时电影'}
            </button>

            <button
              type="button"
              className="icon-btn active"
              disabled={legacy || !ready}
              onClick={() => {
                setCompare(false);
                setPlaying(false);
                setSelected(undefined);
                onCaptureNow();
              }}
            >
              <Camera size={13} />
              立刻留影一帧
            </button>
          </div>

          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="icon-btn"
              disabled={!current || comparing}
              onClick={handleDownloadFrame}
            >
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
            <button
              type="button"
              className="icon-btn"
              disabled={!ready || legacy || exporting || frames.length === 0}
              onClick={() => {
                if (!confirmClear) return setConfirmClear(true);
                setPlaying(false);
                setCompare(false);
                onClearAll();
              }}
              aria-label="清空本部落相册"
              title="只清空本部落相册"
            >
              <Trash2 size={13} />
              {confirmClear ? '确认清空本部落？' : ''}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
