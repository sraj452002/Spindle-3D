import { useEffect, useRef, useState } from 'react'
import { useApp } from '../store.js'
import { I } from './icons.jsx'
import { blobUrl } from '../lib/storage.js'

/** An editor area: rounded box with a header row, like an editor in Blender's screen layout. */
export function Area({ className = '', header, children, ...rest }) {
  return (
    <section className={'area ' + className} {...rest}>
      <header className="ahead">{header}</header>
      <div className="abody">{children}</div>
    </section>
  )
}

export function EditorBtn({ icon, title }) {
  const Icon = I[icon]
  return <span className="edtype" title={title} aria-label={title}><Icon /><I.chevD size={10} /></span>
}

/** Pull-down menu. Only one is open at a time; hovering another title while one is open switches to it. */
export function Menu({ id, label, items, icon, className = '' }) {
  const open = useApp((s) => s.menu === id)
  const setMenu = (v) => useApp.setState({ menu: v })
  return (
    <div className={'menu ' + className}>
      <button
        className={'menubtn ' + (open ? 'on' : '')}
        onClick={() => setMenu(open ? null : id)}
        onMouseEnter={() => { const m = useApp.getState().menu; if (m && m !== id) setMenu(id) }}
        aria-haspopup="menu" aria-expanded={open}
      >
        {icon}{label}
      </button>
      {open && (
        <div className="menupop" role="menu">
          {items.filter(Boolean).map((it, i) =>
            it.sep ? <div key={i} className="msep" /> : it.head ? <div key={i} className="mhead">{it.head}</div> : (
              <button key={i} role="menuitem" className="mitem" disabled={it.disabled} onClick={() => { setMenu(null); it.onClick && it.onClick() }}>
                <span className="mi">{it.check !== undefined ? (it.check ? <I.check size={13} /> : null) : it.icon ? (() => { const Ic = I[it.icon]; return <Ic size={14} /> })() : null}</span>
                <span className="ml">{it.label}</span>
                {it.kbd && <span className="mk">{it.kbd}</span>}
              </button>
            ))}
        </div>
      )}
    </div>
  )
}

export function Panel({ title, children, open: o = true, extra }) {
  const [open, setOpen] = useState(o)
  return (
    <div className="panel">
      <button className="ph" onClick={() => setOpen(!open)} aria-expanded={open}>
        {open ? <I.chevD size={12} /> : <I.chevR size={12} />}<span>{title}</span>{extra}
      </button>
      {open && <div className="pb">{children}</div>}
    </div>
  )
}

/** Label on the left, widget on the right, as in Blender's property layout. */
export function Prop({ label, children, full }) {
  return (
    <div className={'prop ' + (full ? 'full' : '')}>
      {label !== undefined && <label className="pl">{label}</label>}
      <div className="pw">{children}</div>
    </div>
  )
}

/** Text field that commits on Enter or blur. */
export function TextField({ value, onCommit, placeholder, multiline, disabled, maxLength = 200, autoFocus }) {
  const [v, setV] = useState(value ?? '')
  useEffect(() => setV(value ?? ''), [value])
  const commit = () => { if ((v ?? '') !== (value ?? '')) onCommit(v) }
  const props = {
    className: 'tf', value: v, placeholder, disabled, maxLength, autoFocus,
    onChange: (e) => setV(e.target.value), onBlur: commit,
    onKeyDown: (e) => { if (e.key === 'Enter' && !(multiline && e.shiftKey)) { e.preventDefault(); e.currentTarget.blur() } if (e.key === 'Escape') { setV(value ?? ''); e.currentTarget.blur() } },
  }
  return multiline ? <textarea rows={3} {...props} /> : <input {...props} />
}

/** Blender-style number field: drag sideways to change, click to type, arrows to step. */
export function NumField({ label, value, onCommit, step = 1, min = -Infinity, max = Infinity, unit = '', digits = 2, disabled }) {
  const [edit, setEdit] = useState(false)
  const [txt, setTxt] = useState('')
  const [live, setLive] = useState(null)
  const drag = useRef(null)
  const clamp = (x) => Math.min(max, Math.max(min, x))
  const v = live !== null ? live : value
  const show = v === null || v === undefined || Number.isNaN(+v) ? '—' : String(+(+v).toFixed(digits))
  const startEdit = () => { setTxt(value === null || value === undefined ? '' : String(+(+value).toFixed(6))); setEdit(true) }
  if (edit)
    return (
      <input className="nf editing" autoFocus value={txt} inputMode="decimal" aria-label={label}
        onFocus={(e) => e.target.select()}
        onChange={(e) => setTxt(e.target.value)}
        onBlur={() => { setEdit(false); const n = parseFloat(txt); if (!Number.isNaN(n)) onCommit(clamp(n)) }}
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setTxt(String(value ?? '')); setEdit(false) } }} />
    )
  return (
    <div className={'nf ' + (disabled ? 'dis' : '')}
      onPointerDown={(e) => { if (disabled || e.target.closest('.nfa')) return; drag.current = { x: e.clientX, v: +value || 0, moved: false }; e.currentTarget.setPointerCapture(e.pointerId) }}
      onPointerMove={(e) => { const d = drag.current; if (!d) return; const dx = e.clientX - d.x; if (Math.abs(dx) > 4) d.moved = true; if (d.moved) setLive(clamp(d.v + Math.round(dx / 5) * step)) }}
      onPointerUp={() => { const d = drag.current; drag.current = null; if (!d) return; if (d.moved && live !== null) onCommit(live); else startEdit(); setLive(null) }}
      onPointerCancel={() => { drag.current = null; setLive(null) }}
      role="spinbutton" aria-valuenow={value ?? undefined} aria-label={label} tabIndex={disabled ? -1 : 0}
      onKeyDown={(e) => { if (disabled) return; if (e.key === 'ArrowUp' || e.key === 'ArrowRight') onCommit(clamp((+value || 0) + step)); if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') onCommit(clamp((+value || 0) - step)); if (e.key === 'Enter') startEdit() }}
    >
      {!disabled && <button className="nfa l" tabIndex={-1} onClick={() => onCommit(clamp((+value || 0) - step))} aria-label="Decrease">‹</button>}
      {label && <span className="nfl">{label}</span>}
      <span className="nfv">{show}{unit && show !== '—' ? ' ' + unit : ''}</span>
      {!disabled && <button className="nfa r" tabIndex={-1} onClick={() => onCommit(clamp((+value || 0) + step))} aria-label="Increase">›</button>}
    </div>
  )
}

export function Check({ checked, onChange, label, disabled }) {
  return (
    <label className={'ck ' + (disabled ? 'dis' : '')}>
      <input type="checkbox" checked={!!checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="box">{checked && <I.check size={11} />}</span>
      {label && <span>{label}</span>}
    </label>
  )
}

export function Btn({ children, onClick, primary, icon, disabled, title, className = '', danger }) {
  const Icon = icon && I[icon]
  return (
    <button className={'btn ' + (primary ? 'pri ' : '') + (danger ? 'danger ' : '') + className} onClick={onClick} disabled={disabled} title={title}>
      {Icon && <Icon size={14} />}{children}
    </button>
  )
}

export function Seg({ value, options, onChange }) {
  return (
    <div className="seg" role="group">
      {options.map((o) => {
        const Icon = o.icon && I[o.icon]
        return (
          <button key={o.v} className={value === o.v ? 'on' : ''} onClick={() => onChange(o.v)} title={o.title || o.label} aria-pressed={value === o.v}>
            {Icon && <Icon />}{o.label && <span>{o.label}</span>}
          </button>
        )
      })}
    </div>
  )
}

/** A video whose source is a stored clip reference (resolved async for IndexedDB). */
export function ClipVideo({ refId, url, start = 0, className = '' }) {
  const [src, setSrc] = useState(url || '')
  useEffect(() => { let on = true; if (url) setSrc(url); else blobUrl(refId).then((u) => on && setSrc(u)); return () => { on = false } }, [refId, url])
  if (!src) return null
  return <video className={'clip ' + className} src={src} controls playsInline preload="metadata" onLoadedMetadata={(e) => { e.currentTarget.currentTime = +start || 0 }} />
}
