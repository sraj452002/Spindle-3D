import { useEffect, useRef, useState } from 'react'
import { useApp } from '../store.js'
import { analyzeVideo, checks, framesZip, fmtT, seek } from '../lib/video.js'
import { download, dlMsg } from '../lib/storage.js'
import { fname } from '../lib/models.js'
import { Area, EditorBtn, Panel, Btn } from './ui.jsx'
import { TimelineView } from './Timeline.jsx'
import { I } from './icons.jsx'
import ScanPanel from './ScanPanel.jsx'

const STEPS = [
  ['Switch the machine off', 'Moving parts smear in a 3D scan. Keep videos of it running for part clips.'],
  ['Walk two slow circles', 'One at waist height, one higher looking down. 1–2 minutes in total.'],
  ['Even light, steady hands', 'Avoid hard shadows and fast turns. Keep the whole machine in frame.'],
]

export default function VideoWorkspace() {
  const v = useRef(null)
  const [file, setFile] = useState(null), [res, setRes] = useState(null), [prog, setProg] = useState(0), [status, setStatus] = useState(''), [busy, setBusy] = useState(false)
  const [t, setT] = useState(0), [zipMsg, setZipMsg] = useState('')
  const [over, setOver] = useState(false)
  useEffect(() => () => { if (v.current && v.current.src) URL.revokeObjectURL(v.current.src) }, [])

  const open = async (f) => {
    if (!f || busy) return
    if (!f.type.startsWith('video/') && !/\.(mp4|mov|webm|m4v)$/i.test(f.name)) { setStatus('Choose a video file'); return }
    setFile(f); setRes(null); setProg(0); setBusy(true); setStatus('Opening the video…')
    const el = v.current
    if (el.src) URL.revokeObjectURL(el.src)
    el.src = URL.createObjectURL(f)
    try { await new Promise((ok, no) => { el.onloadedmetadata = ok; el.onerror = no }) } catch { setStatus('This browser can’t read that video. Try an MP4 (H.264).'); setBusy(false); return }
    try {
      const r = await analyzeVideo(el, (p, i, n) => { setProg(p); if (i % 6 === 0) setStatus(`Reading frame ${i} of ${n}…`) })
      setRes(r); setStatus(`Read ${r.scores.length} frames from ${f.name.length > 40 ? f.name.slice(0, 37) + '…' : f.name}`)
      useApp.getState().say('Video checked')
    } catch { setStatus('Could not read this video') }
    setBusy(false)
  }
  const zip = async () => {
    if (!res || busy) return
    setBusy(true)
    try {
      const r = await framesZip(v.current, res, (j, n) => setZipMsg(`Packing frame ${j} of ${n}…`))
      setZipMsg('Ready, confirm the download')
      await download(fname(file.name.replace(/\.[^.]+$/, '')) + ' sharp frames.zip', r.blob)
      setZipMsg(`Saved ${r.count} sharp frames. Upload them as a Photo Scan.`)
    } catch (e) { setZipMsg(e && e.code ? dlMsg(e) : 'Could not build the ZIP') }
    setBusy(false)
  }
  const mx = res ? Math.max(...res.scores) || 1 : 1
  const bars = res ? res.scores.map((s, i) => ({ h: Math.max(4, 100 * Math.sqrt(s / mx)), cls: res.blur[i] ? 'blur' : '', title: fmtT(res.times[i]) })) : null
  const dur = res ? res.dur : v.current && isFinite(v.current.duration) ? v.current.duration : 0
  const frames = Math.max(2, Math.round(dur * 24))
  return (
    <div className="vws">
      <Area className="a-clip" header={<><EditorBtn icon="film" title="Clip Editor" /><span className="htitle">Clip</span><label className="hbtn filehb"><I.upload size={14} /> Open<input type="file" accept="video/*" onChange={(e) => { open(e.target.files[0]); e.target.value = '' }} /></label><span className="grow" /><span className="dim small">{file ? file.name : 'No clip'}</span></>}>
        <div className={'clipbody ' + (over ? 'over' : '')} onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); open(e.dataTransfer.files[0]) }}>
          <video ref={v} playsInline muted controls={!!file && !busy} hidden={!file} onTimeUpdate={(e) => setT(e.currentTarget.currentTime)} />
          {!file && (
            <label className="dropzone">
              <input type="file" accept="video/*" onChange={(e) => { open(e.target.files[0]); e.target.value = '' }} />
              <I.film size={40} /><b>Open or drop a machinery video</b><span className="dim">MP4 or MOV, 1–3 minutes. It stays on your device.</span>
            </label>
          )}
          {busy && <div className="clipprog"><i style={{ width: prog * 100 + '%' }} /></div>}
        </div>
      </Area>
      <Area className="a-vprops" header={<><EditorBtn icon="wrench" title="Properties" /><span className="htitle">Video Check</span></>}>
        <div className="pscroll solo">
          <Panel title="Status"><p className="ptext" role="status">{status || 'Open a video to check it for a 3D scan.'}</p></Panel>
          <Panel title={res ? 'Checks' : 'Filming Checklist'}>
            <ul className="checks">
              {(res ? checks(res) : STEPS.map((s, i) => ['num', ...s, i + 1])).map(([k, b, s, n], i) => (
                <li key={i}><span className={'cki ' + k}>{k === 'ok' ? <I.check size={12} /> : k === 'info' ? <I.info size={12} /> : k === 'num' ? n : <I.warn size={12} />}</span><div><b>{b}</b><span>{s}</span></div></li>
              ))}
            </ul>
          </Panel>
          {res && <Panel title="Filming Checklist" open={false}><ul className="checks">{STEPS.map(([b, s], i) => <li key={i}><span className="cki num">{i + 1}</span><div><b>{b}</b><span>{s}</span></div></li>)}</ul></Panel>}
          <ScanPanel v={v} res={res} file={file} busy={busy} setBusy={setBusy} />
          <Panel title="Frames for Photo Scan" open={false}>
            <p className="ptext">Saves up to 100 of the sharpest frames, spread across the video, as JPGs in one ZIP.</p>
            <Btn primary icon="download" disabled={!res || busy} onClick={zip}>Download sharp frames</Btn>
            {zipMsg && <p className="ptext dim" role="status">{zipMsg}</p>}
          </Panel>
          <Panel title="Scan It Yourself" open={false}>
            <p className="ptext">Prefer the KIRI Engine or Polycam app? Upload the video or the frames ZIP there, then import the model (GLB, OBJ, STL, PLY or the ZIP they give you).</p>
            <Btn icon="folder" onClick={() => useApp.getState().setWorkspace('import')}>Go to Import</Btn>
          </Panel>
        </div>
      </Area>
      <TimelineView className="a-vtl" title="Sharpness" start={0} end={frames} frame={Math.round(t * 24)} bars={bars} label={fmtT(t)} playing={false} menus={false}
        onPlay={() => { const el = v.current; if (!file || busy) return; el.paused ? el.play() : el.pause() }}
        onJump={(f) => { if (file && !busy) seek(v.current, f / 24) }} onScrub={(f) => { if (file && !busy) v.current.currentTime = f / 24 }} />
    </div>
  )
}
