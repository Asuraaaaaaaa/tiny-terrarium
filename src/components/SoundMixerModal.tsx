import { Volume2, VolumeX, X } from 'lucide-react';
import type { SoundscapeLevels } from '../engine/sound';

interface SoundMixerModalProps {
  muted: boolean;
  levels: SoundscapeLevels;
  onChangeLevel: (key: keyof SoundscapeLevels, value: number) => void;
  onApplyPreset: (preset: 'silent' | 'focus_rain' | 'meadow_sleep') => void;
  onClose: () => void;
}

const TRACKS: Array<{ key: keyof SoundscapeLevels; label: string; desc: string }> = [
  { key: 'master', label: '主音量', desc: '全局总响度' },
  { key: 'rain', label: '屋檐细雨', desc: '下雨/专注白噪音' },
  { key: 'stream', label: '清澈溪流', desc: '穿城河水潺潺声' },
  { key: 'fire', label: '篝火噼啪', desc: '暖炉与广场柴火' },
  { key: 'nature', label: '鸟鸣与虫吟', desc: '白天鸟语 / 夜晚夏虫' },
  { key: 'chime', label: '钟楼与提示', desc: '整点报时与完工铃声' },
];

export function SoundMixerModal({
  muted,
  levels,
  onChangeLevel,
  onApplyPreset,
  onClose,
}: SoundMixerModalProps) {
  return (
    <div className="panel-card sound-mixer-card">
      <div className="panel-header">
        <div className="panel-title">
          {muted ? <VolumeX size={14} color="#e5b567" /> : <Volume2 size={14} color="#8fc96e" />}
          自然环境声景混音台
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭混音台">
          <X size={13} />
        </button>
      </div>

      <div className="preset-row">
        <button type="button" className={`icon-btn ${muted ? 'active' : ''}`} onClick={() => onApplyPreset('silent')}>
          全静音
        </button>
        <button type="button" className="icon-btn active" onClick={() => onApplyPreset('focus_rain')}>
          🌧️ 专注雨声
        </button>
        <button type="button" className="icon-btn active" onClick={() => onApplyPreset('meadow_sleep')}>
          🌿 溪水助眠
        </button>
      </div>

      <div className="mixer-tracks">
        {TRACKS.map((t) => (
          <div key={t.key} className="mixer-row">
            <div className="mixer-label">
              <span>{t.label}</span>
              <span className="mixer-sub">{t.desc}</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={muted && t.key === 'master' ? 0 : Math.round(levels[t.key] * 100)}
              onChange={(e) => onChangeLevel(t.key, Number(e.target.value) / 100)}
              className="timelapse-slider"
              style={{ width: 112 }}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
