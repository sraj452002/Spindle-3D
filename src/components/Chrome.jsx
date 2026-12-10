import { useEffect } from 'react'
import { useApp } from '../store.js'
import { Menu, Btn } from './ui.jsx'
import { I } from './icons.jsx'
import { addQuestion } from './Viewport.jsx'

export const WORKSPACES = [
  { id: 'video', label: 'Video' },
  { id: 'import', label: 'Import' },
  { id: 'layout', label: 'Layout' },
  { id: 'assess', label: 'Assessment' },
  { id: 'results', label: 'Results' },
]
const view = (type) => useApp.setState({ viewCmd: { type, t: Date.now() } })
const ext = (url) => { const a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer'; document.body.appendChild(a); a.click(); a.remove() }

function fileItems(st) {
  return [
    { label: 'Check Video…', icon: 'film', onClick: () => st().setWorkspace('video') },
    { label: 'Import 3D Model…', icon: 'upload', kbd: 'Ctrl I', onClick: () => st().setWorkspace('import') },
    { sep: true },
    { label: 'Export STL + GLB…', icon: 'download', onClick: () => { st().setWorkspace('layout'); useApp.setState({ propTab: 'export', mobilePane: 'props' }) } },
    { sep: true },
    { head: 'Open Machine' },
    ...Object.values(st().machines).slice(0, 12).map((m) => ({ label: m.name, icon: 'cube', onClick: () => { st().open(m.id); if (!['layout', 'assess'].includes(st().workspace)) st().setWorkspace('layout') } })),
  ]
}

export function TopBar() {
  const ws = useApp((s) => s.workspace), m = useApp((s) => s.cur()), machines = useApp((s) => s.machines), past = useApp((s) => s.past.length), future = useApp((s) => s.future.length)
  const st = useApp.getState
  const can = st().canEditCur()
  return (
    <header className="topbar">
      <Menu id="app" className="appmenu" icon={<I.app size={17} />} label="" items={[
        { head: 'Machine to 3D 1.0' },
        ...fileItems(st),
        { sep: true },
        { label: 'Undo', icon: 'rotate', kbd: 'Ctrl Z', disabled: !past, onClick: () => st().undo() },
        { label: 'Redo', kbd: 'Ctrl Shift Z', disabled: !future, onClick: () => st().redo() },
      ]} />
      <nav className="menubar">
        <Menu id="file" label="File" items={fileItems(st)} />
        <Menu id="edit" label="Edit" items={[
          { label: 'Undo', kbd: 'Ctrl Z', disabled: !past, onClick: () => st().undo() },
          { label: 'Redo', kbd: 'Ctrl Shift Z', disabled: !future, onClick: () => st().redo() },
          { sep: true },
          { label: 'Delete Selected', kbd: 'X', disabled: !can || !st().selected, onClick: () => st().deleteSelected() },
        ]} />
        <Menu id="add" label="Add" items={[
          { label: 'Part Tag', icon: 'pin', kbd: 'Shift A', disabled: !can, onClick: () => { st().setWorkspace('layout'); st().setTool('part') } },
          { label: 'Question', icon: 'question', disabled: !can, onClick: () => { st().setWorkspace('layout'); addQuestion(); useApp.setState({ mobilePane: 'props' }) } },
        ]} />
        <Menu id="view" label="View" items={[
          { label: 'Frame All', kbd: 'Home', onClick: () => view('frame') },
          { label: 'Front', kbd: 'Numpad 1', onClick: () => view('front') },
          { label: 'Right', kbd: 'Numpad 3', onClick: () => view('right') },
          { label: 'Top', kbd: 'Numpad 7', onClick: () => view('top') },
        ]} />
        <Menu id="help" label="Help" items={[
          { label: 'KIRI Engine (3D scanning)', icon: 'link', onClick: () => ext('https://www.kiriengine.app/') },
          { label: 'Polycam (3D scanning)', icon: 'link', onClick: () => ext('https://poly.cam/') },
          { sep: true },
          { label: 'Keyboard Shortcuts', icon: 'info', onClick: () => { st().setWorkspace('layout'); useApp.setState({ propTab: 'tool', mobilePane: 'props' }) } },
        ]} />
      </nav>
      <nav className="wstabs" aria-label="Workspaces">
        {WORKSPACES.map((w) => <button key={w.id} className={ws === w.id ? 'on' : ''} onClick={() => st().setWorkspace(w.id)} aria-pressed={ws === w.id}>{w.label}</button>)}
      </nav>
      <span className="grow" />
      <label className="scenesel" title="Machine">
        <I.scene size={14} />
        <select value={m.id} onChange={(e) => st().open(e.target.value)} aria-label="Machine">
          {Object.values(machines).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
      </label>
    </header>
  )
}

export function StatusBar() {
  const report = useApp((s) => s.report), m = useApp((s) => s.cur()), save = useApp((s) => s.saveState), ws = useApp((s) => s.workspace), tool = useApp((s) => s.tool)
  useEffect(() => {
    if (!report) return
    const t = setTimeout(() => { if (useApp.getState().report === report) useApp.setState({ report: null }) }, 5000)
    return () => clearTimeout(t)
  }, [report])
  const hints = ws === 'layout' || ws === 'assess'
    ? [[I.mouseL, ws === 'assess' ? 'Answer' : tool === 'select' ? 'Select' : 'Place'], [I.mouseL, 'Drag: Rotate View'], [I.mouseR, 'Drag: Pan View'], [I.mouseM, 'Zoom']]
    : [[I.mouseL, 'Select']]
  return (
    <footer className="statusbar">
      <div className="sb-hints">{hints.map(([Ic, t], i) => <span key={i}><Ic size={13} />{t}</span>)}</div>
      <div className={'sb-report ' + (report ? report.kind : '')} role="status" aria-live="polite">{report && <>{report.kind === 'error' ? <I.warn size={13} /> : <I.info size={13} />}{report.text}</>}</div>
      <div className="sb-stats">
        <span>{m.name}</span><span>Parts {m.parts.length}</span><span>Questions {m.mcq.length}</span>{m.mm ? <span>1 u = {+m.mm.toFixed(2)} mm</span> : null}{save && <span>{save}</span>}<span className="dim">1.0.0</span>
      </div>
    </footer>
  )
}

export function Popup() {
  const d = useApp((s) => s.dialog)
  if (!d) return null
  const close = () => useApp.setState({ dialog: null })
  return (
    <div className="popwrap" onClick={(e) => { if (e.target === e.currentTarget) close() }}>
      <div className="popup" role="dialog" aria-modal="true" aria-label={d.title}>
        <div className="poph"><I.warn size={14} />{d.title}</div>
        <p>{d.text}</p>
        <div className="row"><Btn danger onClick={() => { close(); d.onOk() }}>{d.ok || 'OK'}</Btn><Btn onClick={close}>Cancel</Btn></div>
      </div>
    </div>
  )
}

export function MobileTabs() {
  const pane = useApp((s) => s.mobilePane), ws = useApp((s) => s.workspace)
  if (ws !== 'layout') return null
  return (
    <nav className="mtabs" aria-label="Panels">
      {[['props', 'Properties', 'wrench'], ['out', 'Outliner', 'list'], ['tl', 'Timeline', 'clock']].map(([id, l, ic]) => { const Ic = I[ic]; return <button key={id} className={pane === id ? 'on' : ''} onClick={() => useApp.setState({ mobilePane: id })} aria-pressed={pane === id}><Ic size={14} />{l}</button> })}
    </nav>
  )
}

export function useShortcuts() {
  useEffect(() => {
    const down = (e) => {
      const tag = (e.target.tagName || '').toLowerCase()
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable) return
      const s = useApp.getState(), k = e.key, mod = e.ctrlKey || e.metaKey
      if (k === 'Escape') { if (s.menu) useApp.setState({ menu: null }); else if (s.dialog) useApp.setState({ dialog: null }); else s.setTool('select'); return }
      if (mod && k.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? s.redo() : s.undo(); return }
      if (mod && k.toLowerCase() === 'y') { e.preventDefault(); s.redo(); return }
      if (mod && k.toLowerCase() === 'i') { e.preventDefault(); s.setWorkspace('import'); return }
      if (mod || e.altKey && k.toLowerCase() !== 'a') return
      const inVp = s.workspace === 'layout' || s.workspace === 'assess'
      if (!inVp) return
      if (k === 'Home') { e.preventDefault(); view('frame') }
      else if (e.code === 'Numpad1' || k === '1') view('front')
      else if (e.code === 'Numpad3' || k === '3') view('right')
      else if (e.code === 'Numpad7' || k === '7') view('top')
      else if (s.workspace !== 'layout') return
      else if (k === ' ') { e.preventDefault(); useApp.setState({ playing: !s.playing }) }
      else if (k === 'x' || k === 'X' || k === 'Delete') s.deleteSelected()
      else if (k === 't' || k === 'T') useApp.setState({ showToolbar: !s.showToolbar })
      else if (e.altKey && k.toLowerCase() === 'a') { e.preventDefault(); s.select(null) }
      else if (k === 'w' || k === 'W') s.setTool('select')
      else if (k === 'A' && e.shiftKey) { if (s.canEditCur()) s.setTool('part') }
      else if (k === 'm' || k === 'M') s.setTool('measure')
      else if (k === 's' || k === 'S') { if (s.canEditCur()) s.setTool('scale') }
    }
    const outside = (e) => { if (useApp.getState().menu && !e.target.closest('.menu')) useApp.setState({ menu: null }) }
    window.addEventListener('keydown', down)
    window.addEventListener('pointerdown', outside)
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('pointerdown', outside) }
  }, [])
}
