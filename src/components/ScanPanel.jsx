import { useEffect, useRef, useState } from 'react'
import { useApp } from '../store.js'
import { health, submitScan, jobStatus, newJobId, getPasscode, setPasscode, inArtifact, STATE_TEXT, isPending } from '../lib/scan.js'
import { pickSharpFrames, estimatePeriod, phaseLockedFrames } from '../lib/video.js'
import { Panel, Prop, Btn, Check, TextField } from './ui.jsx'
import { I } from './icons.jsx'

export const METHODS = {
  'photo-frames': { kind: 'frame', method: 'photo', label: 'Photo Scan · sharp frames', note: 'Best for painted, textured machines. Any video size works.' },
  'photo-video': { kind: 'video', method: 'photo', label: 'Photo Scan · whole video', note: 'Sends the video itself (up to 1920 × 1080 and 3 minutes).' },
  featureless: { kind: 'video', method: 'featureless', label: 'Featureless Scan · shiny metal', note: 'For smooth or reflective parts. Video up to 1920 × 1080 and 3 minutes.' },
  '3dgs': { kind: 'video', method: '3dgs', label: 'Gaussian splat + mesh', note: 'Most realistic look; the mesh is made from the splat. Video up to 1920 × 1080 and 3 minutes.' },
}
const mb = (b) => (b / 1048576).toFixed(1) + ' MB'
const ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : new Date(t).toLocaleDateString() }

function ServerLine({ h, onPass }) {
  const [p, setP] = useState(getPasscode())
  if (!h) return <p className="ptext dim">Checking the scanning server…</p>
  if (h.reason === 'artifact') return <div className="fb-note"><I.info size={13} /><span>Automatic 3D runs in the hosted version of this app (Netlify). In this Claude preview, scan with KIRI Engine or Polycam yourself, then import the model.</span></div>
  if (!h.ok) return <div className="fb-note"><I.info size={13} /><span>Scanning server not found. Deploy this app to Netlify (see the README) or run <code>netlify dev</code>.</span></div>
  if (!h.configured) return <div className="fb-note"><I.warn size={13} /><span>The server is running, but <code>KIRI_API_KEY</code> isn’t set. Add it in Netlify under Environment variables, then redeploy.</span></div>
  if (h.needsPasscode && !h.authorized) return (
    <Prop label="Passcode"><div className="oprow"><input className="tf" type="password" value={p} onChange={(e) => setP(e.target.value)} placeholder="Scan passcode" aria-label="Scan passcode" /><Btn onClick={() => { setPasscode(p); onPass() }}>Unlock</Btn></div></Prop>
  )
  return <p className="ptext"><span className="okdot" /> Ready{h.balance !== null && h.balance !== undefined ? ` · ${h.balance} KIRI credits` : ''}{h.error ? ` · ${h.error}` : ''}</p>
}

/** Create a 3D model from the open video through the cloud scanning server. */
export default function ScanPanel({ v, res, file, busy, setBusy }) {
  const scans = useApp((s) => s.scans)
  const st = useApp.getState
  const [h, setH] = useState(null), [nonce, setNonce] = useState(0)
  const [method, setMethod] = useState('photo-frames'), [running, setRunning] = useState(false), [est, setEst] = useState(undefined)
  const [quality, setQuality] = useState(1), [tex, setTex] = useState(1), [mask, setMask] = useState(true), [name, setName] = useState('')
  const [stage, setStage] = useState(''), [prog, setProg] = useState(0)
  useEffect(() => { let on = true; health().then((x) => on && setH(x)); return () => { on = false } }, [nonce])
  useEffect(() => { setEst(undefined) }, [file])
  const opt = METHODS[method]
  const ready = h && h.ok && h.configured && (!h.needsPasscode || h.authorized)
  const videoOk = res && Math.max(res.W, res.H) <= 1920 && Math.min(res.W, res.H) <= 1080 && res.dur <= 180

  const findMotion = async () => {
    if (!res || busy) return
    setBusy(true); setStage('Looking for repeating motion…')
    try { const e = await estimatePeriod(v.current, res, setProg); setEst(e); setStage(e ? '' : 'No steady repeating motion found in the middle of the video.') }
    catch { setStage('Could not read the video') }
    setBusy(false); setProg(0)
  }

  const start = async () => {
    if (!res || busy || !ready) return
    const job = newJobId(), nm = name.trim() || file.name.replace(/\.[^.]+$/, '')
    setBusy(true)
    try {
      let frames = null
      if (opt.kind === 'frame') {
        if (running) {
          let e = est
          if (e === undefined) { setStage('Looking for repeating motion…'); e = await estimatePeriod(v.current, res, setProg); setEst(e) }
          if (!e) throw new Error('No steady repeating motion found. Untick “Machine is running”, or film it switched off.')
          setStage('Picking frames where the moving parts line up…')
          frames = (await phaseLockedFrames(v.current, res, e, 1600, (p, n) => { setProg(p); setStage(`Picking frames where the moving parts line up… ${n}`) })).map((f) => f.blob)
        } else {
          setStage('Picking the sharpest frames…')
          frames = (await pickSharpFrames(v.current, res, 120, 1600, (j, n) => { setProg(j / n); setStage(`Picking the sharpest frames… ${j} of ${n}`) })).map((f) => f.blob)
        }
        if (frames.length < 20) throw new Error(`Only ${frames.length} usable frames. A scan needs at least 20: film longer, slower or in better light.`)
      } else if (!videoOk) throw new Error('This method needs a video of at most 1920 × 1080 and 3 minutes. Use “Photo Scan · sharp frames” instead.')
      st().addJob({ job, name: nm, method: opt.method, label: opt.label, state: 'uploading', created: Date.now(), frames: frames ? frames.length : 0 })
      await submitScan({ job, kind: opt.kind, frames, video: file, method: opt.method, modelQuality: quality, textureQuality: tex, isMask: mask,
        onProgress: (p, d, t) => { setProg(p); setStage(`Uploading ${mb(d)} of ${mb(t)}`) } })
      st().updateJob(job, { state: 'starting' })
      setStage('Sent. KIRI Engine is building the model, usually in 10 to 60 minutes. It imports by itself when ready, even if you switch workspaces or come back later in this browser.')
      st().say('Scan sent: ' + nm)
    } catch (e) {
      setStage(e.message || 'Something went wrong')
      st().updateJob(job, { state: 'error', error: e.message })
    }
    setBusy(false); setProg(0)
  }

  return (
    <>
      <Panel title="Create 3D Model">
        <ServerLine h={h} onPass={() => setNonce(nonce + 1)} />
        <Prop label="Method">
          <select className="sel wide" value={method} onChange={(e) => setMethod(e.target.value)} aria-label="Scan method">
            {Object.entries(METHODS).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}
          </select>
        </Prop>
        <p className="ptext dim">{opt.note}{opt.kind === 'video' && res && !videoOk ? ' This video is too large or long for it.' : ''}</p>
        {opt.kind === 'frame' && (
          <>
            <Prop label=""><Check checked={running} onChange={(x) => setRunning(x)} label="Machine is running: freeze repeating motion" /></Prop>
            {running && (
              <div className="motion">
                <p className="ptext dim">Picks frames where rotating or reciprocating parts are in the same position, so they look still to the scanner. Works for steady, repeating motion only.</p>
                <div className="oprow"><Btn icon="rotate" disabled={!res || busy} onClick={findMotion}>Find the motion</Btn>
                  <span className="small">{est === undefined ? '' : est ? `Repeats every ${est.period.toFixed(2)} s (${Math.round(60 / est.period)} per min)` : 'None found'}</span></div>
              </div>
            )}
          </>
        )}
        {opt.method === 'photo' && <>
          <Prop label="Mesh"><select className="sel wide" value={quality} onChange={(e) => setQuality(+e.target.value)} aria-label="Mesh quality"><option value={2}>Low</option><option value={1}>Medium</option><option value={0}>High</option><option value={3}>Ultra</option></select></Prop>
          <Prop label="Texture"><select className="sel wide" value={tex} onChange={(e) => setTex(+e.target.value)} aria-label="Texture size"><option value={2}>1K</option><option value={1}>2K</option><option value={0}>4K</option></select></Prop>
        </>}
        {opt.method !== 'featureless' && <Prop label=""><Check checked={mask} onChange={setMask} label="Remove the background automatically" /></Prop>}
        <Prop label="Name"><TextField value={name} onCommit={setName} placeholder={file ? file.name.replace(/\.[^.]+$/, '') : 'Machine name'} maxLength={60} /></Prop>
        <Prop label=""><Btn primary icon="cube" disabled={!res || busy || !ready} onClick={start}>Create 3D model</Btn></Prop>
        {!res && <p className="ptext dim">Open and check a video first.</p>}
        {(stage || prog > 0) && <div className="stage" role="status">{prog > 0 && <div className="qbar"><i style={{ width: prog * 100 + '%' }} /></div>}<p className="ptext">{stage}</p></div>}
        {(quality === 0 || quality === 3 || tex === 0) && opt.method === 'photo' && <p className="ptext dim">High settings make bigger files. Models over 20 MB download as a ZIP for you to import by hand.</p>}
      </Panel>
      <Panel title={`Scans (${scans.length})`} open={scans.length > 0}>
        {!scans.length && <p className="ptext dim">Scans you send appear here with their progress.</p>}
        <ul className="scans">
          {scans.map((j) => (
            <li key={j.job}>
              <div className="scan-h"><b>{j.name}</b><span className={'pill ' + j.state}>{STATE_TEXT[j.state] || j.state}</span></div>
              <div className="small dim">{j.label || j.method} · {ago(j.created)}{j.frames ? ` · ${j.frames} frames` : ''}</div>
              {j.error && <div className="small err">{j.error}</div>}
              <div className="oprow">
                {j.state === 'ready' && !j.tooLarge && <Btn primary icon="download" onClick={() => st().importJob(j.job)}>Import</Btn>}
                {j.tooLarge && j.modelUrl && <a className="btn pri" href={j.modelUrl} target="_blank" rel="noreferrer"><I.download size={14} />Download ZIP</a>}
                {j.tooLarge && <Btn icon="folder" onClick={() => st().setWorkspace('import')}>Then import it</Btn>}
                {j.state === 'imported' && j.machineId && useApp.getState().machines[j.machineId] && <Btn icon="cube" onClick={() => { st().open(j.machineId); st().setWorkspace('layout') }}>Open</Btn>}
                {(isPending(j.state) || j.state === 'error') && <Btn icon="rotate" onClick={() => checkJob(j.job)}>Check now</Btn>}
                <Btn icon="x" onClick={() => st().removeJob(j.job)} title="Remove from this list">Remove</Btn>
              </div>
            </li>
          ))}
        </ul>
      </Panel>
    </>
  )
}

export async function checkJob(job) {
  const st = useApp.getState()
  try {
    const r = await jobStatus(job)
    if (!r || !r.state) return
    st.updateJob(job, { state: r.state === 'submitted' ? 'queued' : r.state, error: r.error || '' })
    if (r.state === 'ready') { const j = useApp.getState().scans.find((x) => x.job === job); if (j && !j.tooLarge) await useApp.getState().importJob(job) }
  } catch { /* offline; try again later */ }
}

/** Keeps checking unfinished scans every 20 s while the app is open, and imports them when ready. */
export function ScanWatcher() {
  const pending = useApp((s) => s.scans.filter((j) => isPending(j.state) && j.state !== 'uploading').map((j) => j.job).join(','))
  const busy = useRef(false)
  useEffect(() => {
    if (!pending || inArtifact()) return
    const tick = async () => { if (busy.current) return; busy.current = true; for (const job of pending.split(',')) await checkJob(job); busy.current = false }
    const t = setInterval(tick, 20000)
    const first = setTimeout(tick, 3000)
    return () => { clearInterval(t); clearTimeout(first) }
  }, [pending])
  return null
}
