// Bound the lifetime of the stream even if the native window goes away.
export function recordScene(canvas: HTMLCanvasElement, fps=30) {
  if (!canvas.captureStream || typeof MediaRecorder === 'undefined') throw Error('无法录制');
  const mimeType = ['video/mp4','video/webm;codecs=vp9','video/webm'].find(m => MediaRecorder.isTypeSupported(m));
  if (!mimeType) throw Error('无法录制');
  const stream = canvas.captureStream(fps);
  const release = () => stream.getTracks().forEach(t => t.stop());
  try {
    const recorder = new MediaRecorder(stream,{mimeType,videoBitsPerSecond:10_000_000});
    const chunks: Blob[] = [];
    const done = new Promise<Blob>((resolve,reject) => {
      recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      recorder.onerror = () => { release(); reject(Error('录制中断')); };
      recorder.onstop = () => {
        release();
        if (!chunks.length || chunks.reduce((n,c)=>n+c.size,0)<1024) reject(Error('没有录到画面'));
        else resolve(new Blob(chunks,{type:mimeType}));
      };
    });
    recorder.start();
    return { done, stop: () => { if (recorder.state !== 'inactive') recorder.stop(); } };
  } catch (err) {
    release();
    throw err;
  }
}
