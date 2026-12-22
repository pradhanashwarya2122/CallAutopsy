import { useCallback, useEffect, useRef, useState } from 'react';
import { UploadIcon } from './icons';
import { formatClock } from './helpers';

const looksLikeAudio = (f) => f.type.startsWith('audio/') || /\.(wav|mp3|m4a|mp4|ogg|oga|webm|flac|aac)$/i.test(f.name);

export function DropZone({ disabled, maxBytes, onFile, onReject }) {
  const input = useRef(null);
  const [over, setOver] = useState(false);
  const [converting, setConverting] = useState(false); // converting an mp3/m4a/... takes a moment; no second file until it is done
  const take = (files) => {
    const f = files && files[0];
    if (!f) return;
    if (!looksLikeAudio(f)) { onReject('Choose an audio file: wav, mp3, m4a, ogg, webm or flac.'); return; }
    if (f.size > maxBytes) {
      onReject(`That file is ${(f.size / 1048576).toFixed(1)} MB. The limit is ${Math.round(maxBytes / 1048576)} MB.`);
      return;
    }
    // mp3, m4a, ogg, webm and flac cannot be decoded by the server, so they would get no noise/bandwidth/speaker analysis.
    // The browser can, so they are converted to 16 kHz WAV first (the original is sent if that fails or would exceed the limit).
    if (/wav/i.test(f.type) || /\.wav$/i.test(f.name)) { onFile(f); return; }
    setConverting(true);
    recordingToWav16k(f)
      .then((wav) => onFile(wav && wav.size <= maxBytes ? new File([wav], `${f.name.replace(/\.[^.]+$/, '')}.wav`, { type: 'audio/wav' }) : f))
      .finally(() => setConverting(false));
  };
  return (
    <>
      <button
        type="button"
        className={`ap-drop ${over ? 'over' : ''}`}
        disabled={disabled || converting}
        onClick={() => input.current && input.current.click()}
        onDragOver={(e) => { e.preventDefault(); if (!disabled && !converting) setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); if (!disabled && !converting) take(e.dataTransfer.files); }}
      >
        <UploadIcon size={22} />
        <b>{converting ? 'Preparing your file…' : 'Drop an audio file here'}</b>
        <small>or click to browse · wav, mp3, m4a, ogg, webm · up to {Math.round(maxBytes / 1048576)} MB</small>
      </button>
      <input
        ref={input}
        type="file"
        hidden
        accept="audio/*,.wav,.mp3,.m4a,.ogg,.webm,.flac"
        onChange={(e) => { take(e.target.files); e.target.value = ''; }}
      />
    </>
  );
}

const MAX_RECORD_SECONDS = 30;

function pickMime() {
  if (typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported) return '';
  return ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'].find((t) => MediaRecorder.isTypeSupported(t)) || '';
}

// Browser recordings arrive as webm/mp4. Convert to 16 kHz mono WAV so every recording gets the same signal-level
// analysis (noise, bandwidth) as the demo calls; fall back to the original if the browser cannot decode it.
async function recordingToWav16k(blob) {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ctx = new Ctx();
    const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
    if (ctx.close) ctx.close();
    const frames = Math.max(1, Math.round(decoded.duration * 16000));
    const off = new OfflineAudioContext(1, frames, 16000);
    const src = off.createBufferSource();
    src.buffer = decoded;
    src.connect(off.destination);
    src.start();
    const rendered = await off.startRendering();
    const pcm = rendered.getChannelData(0);
    const buf = new ArrayBuffer(44 + pcm.length * 2);
    const v = new DataView(buf);
    const w = (o, str) => { for (let i = 0; i < str.length; i += 1) v.setUint8(o + i, str.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + pcm.length * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    w(36, 'data'); v.setUint32(40, pcm.length * 2, true);
    for (let i = 0; i < pcm.length; i += 1) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 0x7fff, true);
    return new File([buf], 'recording.wav', { type: 'audio/wav' });
  } catch {
    return null;
  }
}

export function Recorder({ disabled, onRecorded, onError }) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const rec = useRef(null);
  const chunks = useRef([]);
  const stream = useRef(null);
  const supported = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined';

  useEffect(() => {
    if (!recording) return undefined;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [recording]);
  useEffect(() => () => { if (stream.current) stream.current.getTracks().forEach((t) => t.stop()); }, []);

  const stop = useCallback(() => {
    if (rec.current && rec.current.state !== 'inactive') rec.current.stop();
  }, []);
  useEffect(() => { if (recording && seconds >= MAX_RECORD_SECONDS) stop(); }, [recording, seconds, stop]);

  const start = async () => {
    let s = null;
    try {
      s = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.current = s;
      const mime = pickMime();
      const r = mime ? new MediaRecorder(s, { mimeType: mime }) : new MediaRecorder(s);
      chunks.current = [];
      r.ondataavailable = (e) => { if (e.data && e.data.size) chunks.current.push(e.data); };
      r.onstop = () => {
        s.getTracks().forEach((t) => t.stop());
        const type = (r.mimeType || 'audio/webm').split(';')[0];
        const ext = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm';
        const blob = new Blob(chunks.current, { type });
        setRecording(false);
        setSeconds(0);
        if (blob.size === 0) { onError('No audio was captured. Try again.'); return; }
        recordingToWav16k(blob).then((wav) => onRecorded(wav || new File([blob], `recording.${ext}`, { type })));
      };
      rec.current = r;
      setSeconds(0);
      r.start();
      setRecording(true);
    } catch (e) {
      if (s) { s.getTracks().forEach((t) => t.stop()); stream.current = null; } // never leave the microphone on after a failed start
      onError(s && e?.name !== 'NotAllowedError' ? 'This browser could not start recording. Upload a file instead.' : 'Microphone blocked or unavailable. Allow access in your browser, or upload a file instead.');
    }
  };

  if (!supported) return <p className="ap-sub" style={{ fontSize: 12, margin: 0 }}>Recording is not supported in this browser. Upload a file instead.</p>;
  return (
    <div className="ap-recrow">
      <button
        type="button"
        className={`ap-recbtn ${recording ? 'live' : ''}`}
        onClick={recording ? stop : start}
        disabled={disabled && !recording}
        aria-label={recording ? 'Stop recording and analyze' : 'Start recording'}
      >
        <span style={recording ? { width: 12, height: 12, borderRadius: 2 } : { width: 13, height: 13, borderRadius: '50%' }} />
      </button>
      <span className="st" role="status">
        {recording ? `Recording ${formatClock(seconds)} · click to stop and analyze` : 'Record your own call (up to 30 s)'}
      </span>
    </div>
  );
}
