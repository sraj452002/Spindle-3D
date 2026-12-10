import { useState } from 'react'
import { useApp } from '../store.js'
import { Area, EditorBtn } from './ui.jsx'
import { I } from './icons.jsx'

function Row({ depth, icon, name, open, onToggle, active, onClick, onRename, right, dim }) {
  const [edit, setEdit] = useState(false)
  const Ic = I[icon]
  return (
    <div className={'orow ' + (active ? 'act ' : '') + (dim ? 'dimrow' : '')} style={{ paddingLeft: 6 + depth * 16 }} onClick={onClick} onDoubleClick={() => onRename && setEdit(true)}>
      {onToggle ? <button className="otog" onClick={(e) => { e.stopPropagation(); onToggle() }} aria-label={open ? 'Collapse' : 'Expand'}>{open ? <I.chevD size={11} /> : <I.chevR size={11} />}</button> : <span className="otog" />}
      <Ic size={14} />
      {edit ? (
        <input className="tf oedit" autoFocus defaultValue={name} onClick={(e) => e.stopPropagation()}
          onBlur={(e) => { setEdit(false); const v = e.target.value.trim(); if (v && v !== name) onRename(v) }}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setEdit(false) }} />
      ) : <span className="oname">{name}</span>}
      <span className="oright">{right}</span>
    </div>
  )
}

export default function Outliner({ className = '' }) {
  const m = useApp((s) => s.machines[s.curId]), sel = useApp((s) => s.selected)
  const st = useApp.getState
  const [q, setQ] = useState('')
  const [open, setOpen] = useState({ machine: true, parts: true, qs: true })
  const tog = (k) => setOpen({ ...open, [k]: !open[k] })
  const can = st().canEditCur()
  const match = (s) => !q || s.toLowerCase().includes(q.toLowerCase())
  const isSel = (type, id) => sel && sel.type === type && (id === undefined || sel.id === id)
  const flag = (p, key, on, Ic, IcOff, title) => (
    <button className={'oflag ' + (on ? '' : 'off')} title={title} aria-label={title} aria-pressed={on} disabled={!can}
      onClick={(e) => { e.stopPropagation(); st().edit((d) => { const x = d.parts.find((y) => y.id === p.id); x[key] = key === 'hide' ? !x.hide : x.ask === false }, (key === 'hide' ? 'Toggle visibility ' : 'Toggle assessment ') + p.name) }}>
      {on ? <Ic size={14} /> : <IcOff size={14} />}
    </button>
  )
  return (
    <Area className={'a-out ' + className} header={
      <>
        <EditorBtn icon="list" title="Outliner" />
        <label className="osearch"><I.search size={12} /><input placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search the outliner" /></label>
        <span className="hbtn" title="Filter"><I.filter /></span>
      </>
    }>
      <div className="outliner">
        <Row depth={0} icon="scene" name="Scene Collection" />
        <Row depth={1} icon="collection" name={m.name} open={open.machine} onToggle={() => tog('machine')}
          onRename={can ? (v) => st().edit((d) => { d.name = v }, 'Rename machine') : null} />
        {open.machine && (
          <>
            {match(m.name + ' model') && <Row depth={2} icon="mesh" name={m.sample ? 'Sample mesh' : `${m.name} (${(m.fmt || '').toUpperCase()})`} active={isSel('model')} onClick={() => st().select({ type: 'model' })} right={<span className="oflag"><I.eye size={14} /></span>} />}
            <Row depth={2} icon="collection" name={`Parts (${m.parts.length})`} open={open.parts} onToggle={() => tog('parts')} />
            {open.parts && m.parts.filter((p) => match(p.name)).map((p) => (
              <Row key={p.id} depth={3} icon="empty" name={p.name} dim={p.hide} active={isSel('part', p.id)}
                onClick={() => { st().select({ type: 'part', id: p.id }); useApp.setState({ fly: { pos: p.pos, t: Date.now() } }) }}
                onRename={can ? (v) => st().edit((d) => { d.parts.find((x) => x.id === p.id).name = v }, 'Rename part') : null}
                right={<>{flag(p, 'hide', !p.hide, I.eye, I.eyeOff, p.hide ? 'Show in viewport' : 'Hide in viewport')}{flag(p, 'ask', p.ask !== false, I.camera, I.cameraOff, p.ask !== false ? 'In the assessment: click to leave out' : 'Left out of the assessment: click to include')}</>} />
            ))}
            <Row depth={2} icon="collection" name={`Questions (${m.mcq.length})`} open={open.qs} onToggle={() => tog('qs')} />
            {open.qs && m.mcq.filter((x) => match(x.q)).map((x) => (
              <Row key={x.id} depth={3} icon="text" name={x.q} active={isSel('mcq', x.id)} onClick={() => st().select({ type: 'mcq', id: x.id })} />
            ))}
          </>
        )}
      </div>
    </Area>
  )
}
