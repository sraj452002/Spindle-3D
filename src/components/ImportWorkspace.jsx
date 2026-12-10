import { useState } from 'react'
import { useApp } from '../store.js'
import { Area, EditorBtn, Btn } from './ui.jsx'
import { I } from './icons.jsx'

const date = (t) => (t ? new Date(t).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' }) : '—')

export default function ImportWorkspace() {
  const machines = useApp((s) => s.machines), curId = useApp((s) => s.curId), listState = useApp((s) => s.listState), mode = useApp((s) => s.mode), canEdit = useApp((s) => s.canEdit)
  const [name, setName] = useState(''), [over, setOver] = useState(false), [sel, setSel] = useState(null)
  const st = useApp.getState
  const list = Object.values(machines).sort((a, b) => (a.sample ? 1 : b.sample ? -1 : (b.updated || 0) - (a.updated || 0)))
  const go = async (f) => { if (f && (await st().importModel(f, name.trim()))) setName('') }
  const can = mode !== 'cloud' || canEdit !== false
  return (
    <Area className="a-files" header={<><EditorBtn icon="folder" title="File Browser" /><span className="htitle">Import</span><div className="pathbar"><I.folder size={13} /><span>Machines</span><I.chevR size={11} /><span>3D Model</span></div></>}>
      <div className="fb-wrap">
        <aside className="fb-side">
          <div className="fb-sh">Steps</div>
          <ol className="fb-steps">
            <li><b>Film it switched off</b><span>Check the video in the Video workspace.</span></li>
            <li><b>Scan it in the cloud</b><span>Use Create 3D Model in the Video workspace, or a scanning app yourself. No GPU needed.</span></li>
            <li><b>Import the model</b><span>Automatic scans import by themselves. Otherwise drop the GLB, OBJ, STL, PLY or ZIP here.</span></li>
          </ol>
          <div className="fb-sh">Scanning services</div>
          <a className="fb-link" href="https://www.kiriengine.app/" target="_blank" rel="noreferrer"><I.link size={13} />KIRI Engine<span className="dim">Photo Scan · Featureless Scan for shiny metal</span></a>
          <a className="fb-link" href="https://poly.cam/" target="_blank" rel="noreferrer"><I.link size={13} />Polycam</a>
          <div className="fb-note"><I.info size={13} /><span>Videos of a running machine can’t become the model. Attach them to parts as clips.</span></div>
        </aside>
        <div className="fb-main">
          {can ? (
            <label className={'fb-drop ' + (over ? 'over' : '')} onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); go(e.dataTransfer.files[0]) }}>
              <input type="file" accept=".glb,.gltf,.obj,.stl,.ply,.zip" onChange={(e) => { go(e.target.files[0]); e.target.value = '' }} />
              <I.cube size={34} /><b>Drop a 3D model here, or click to choose</b><span className="dim">GLB, OBJ, STL, PLY, or the ZIP a scanning app gives you{mode === 'cloud' ? ' · up to about 23 MB to save it in the app' : ''}</span>
            </label>
          ) : <div className="fb-drop static"><I.info size={24} /><b>Only editors can import models</b></div>}
          <div className="fb-table" role="table" aria-label="Machines">
            <div className="fb-tr fb-th" role="row"><span>Name</span><span>Parts</span><span>Questions</span><span>Modified</span></div>
            {list.map((m) => (
              <div key={m.id} role="row" tabIndex={0} className={'fb-tr ' + (sel === m.id ? 'on ' : '') + (curId === m.id ? 'cur' : '')}
                onClick={() => setSel(m.id)} onDoubleClick={() => { st().open(m.id); st().setWorkspace('layout') }} onKeyDown={(e) => { if (e.key === 'Enter') { st().open(m.id); st().setWorkspace('layout') } }}>
                <span><I.cube size={14} /> {m.name}{m.sample ? <em> · sample</em> : m.unsaved ? <em> · not saved</em> : ''}</span><span>{m.parts.length}</span><span>{m.mcq.length}</span><span>{m.sample ? '—' : date(m.updated)}</span>
              </div>
            ))}
            {listState === 'loading' && <div className="fb-tr dim"><span>Loading saved machines…</span></div>}
            {listState === 'error' && <div className="fb-tr dim"><span>Saved machines didn’t load. Reload to try again.</span></div>}
          </div>
        </div>
      </div>
      <div className="fb-bottom">
        <input className="tf" placeholder="Machine name (optional)" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} aria-label="Machine name" disabled={!can} />
        {sel && <Btn onClick={() => { st().open(sel); st().setWorkspace('layout') }}>Open</Btn>}
        <label className={'btn pri filebtn ' + (can ? '' : 'disabled')}><I.upload size={14} />Import 3D Model<input type="file" accept=".glb,.gltf,.obj,.stl,.ply,.zip" disabled={!can} onChange={(e) => { go(e.target.files[0]); e.target.value = '' }} /></label>
        <Btn onClick={() => st().setWorkspace('layout')}>Cancel</Btn>
      </div>
    </Area>
  )
}
