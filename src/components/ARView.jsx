import { useEffect, useState } from 'react'
import { useApp } from '../store.js'
import { cache, exportGLB } from '../lib/models.js'
import { inArtifact } from '../lib/scan.js'
import { Btn } from './ui.jsx'
import { I } from './icons.jsx'

// <model-viewer> 4.4.0 (Apache-2.0) is shipped in public/vendor; the CDN copy is only a fallback.
const LOCAL = () => new URL('vendor/model-viewer.min.js', document.baseURI).href
const CDN = 'https://cdn.jsdelivr.net/npm/@google/model-viewer@4.4.0/dist/model-viewer.min.js'
let mvLoad = null
const loadModelViewer = () => {
  if (typeof customElements !== 'undefined' && customElements.get('model-viewer')) return Promise.resolve()
  return mvLoad || (mvLoad = import(/* @vite-ignore */ LOCAL()).catch(() => import(/* @vite-ignore */ CDN)).catch(() => { mvLoad = null; throw new Error('Couldn’t load the 3D viewer. Check your connection and try again.') }))
}

/** Web 3D viewer with "View in your space" AR on phones (WebXR / Scene Viewer on Android, Quick Look on iPhone). */
export default function ARView() {
  const open = useApp((s) => s.arOpen), m = useApp((s) => s.cur())
  const [url, setUrl] = useState(''), [err, setErr] = useState('')
  useEffect(() => {
    if (!open) return
    let u = '', alive = true
    setErr(''); setUrl('')
    ;(async () => {
      try {
        const obj = cache.get(m.id)
        if (!obj) throw new Error('The model is still loading')
        await loadModelViewer()
        const blob = await exportGLB(m, obj)
        u = URL.createObjectURL(blob)
        if (alive) setUrl(u)
      } catch (e) { if (alive) setErr(e.message || 'Could not open the viewer') }
    })()
    return () => { alive = false; if (u) URL.revokeObjectURL(u) }
  }, [open, m.id])
  if (!open) return null
  const close = () => useApp.setState({ arOpen: false })
  return (
    <div className="popwrap" onClick={(e) => { if (e.target === e.currentTarget) close() }}>
      <div className="arbox" role="dialog" aria-modal="true" aria-label="View in AR">
        <div className="arhead"><I.cube size={14} /><span>{m.name} · Web viewer and AR</span><span className="grow" /><button className="hbtn" onClick={close} aria-label="Close"><I.x /></button></div>
        {url ? (
          <model-viewer src={url} alt={m.name} ar="" ar-modes="webxr scene-viewer quick-look" ar-scale="fixed" camera-controls="" touch-action="pan-y" shadow-intensity="1" exposure="1.05" style={{ width: '100%', height: 'min(62vh, 560px)', background: '#3a3a3a', display: 'block' }}>
            <button slot="ar-button" className="btn pri arbtn"><I.camera size={14} />View in your space</button>
          </model-viewer>
        ) : <div className="arwait">{err || 'Preparing the model…'}</div>}
        <p className="ptext dim arnote">
          On a phone or tablet with AR (Android with Google Play Services for AR, or iPhone/iPad), tap “View in your space”.
          {m.mm ? ' The machine appears at its real size.' : ' Set the scale first so it appears at its real size.'}
          {inArtifact() ? ' The camera is blocked inside the Claude app: open the hosted version of this app on your phone for AR.' : ''}
        </p>
        <div className="row arrow"><Btn onClick={close}>Close</Btn></div>
      </div>
    </div>
  )
}
