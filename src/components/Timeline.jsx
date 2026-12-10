import { useEffect, useRef } from 'react'
import { useApp } from '../store.js'
import { Area, EditorBtn, Menu, NumField } from './ui.jsx'
import { I } from './icons.jsx'

/** Generic Blender-like timeline: header with transport, frame ruler, blue playhead, optional markers and bars. */
export function TimelineView({ className = '', start = 1, end = 250, frame, onScrub, playing, onPlay, onJump, markers = [], bars, title = 'Timeline', label, menus = true }) {
  const body = useRef(null)
  const span = Math.max(1, end - start)
  const pct = (f) => ((f - start) / span) * 100
  const step = span > 400 ? 50 : span > 120 ? 10 : span > 30 ? 5 : 1
  const ticks = []
  for (let f = Math.ceil(start / step) * step; f <= end; f += step) ticks.push(f)
  const scrub = (e) => {
    const r = body.current.getBoundingClientRect()
    const f = Math.round(start + Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * span)
    onScrub && onScrub(f)
  }
  return (
    <Area className={'a-tl ' + className} header={
      <>
        <EditorBtn icon="clock" title={title} />
        {menus && <div className="hmenus"><Menu id={'tl-pb-' + title} label="Playback" items={[{ label: playing ? 'Pause' : 'Play', kbd: 'Space', onClick: onPlay }, { label: 'Jump to Start', kbd: 'Shift ←', onClick: () => onJump && onJump(start) }, { label: 'Jump to End', kbd: 'Shift →', onClick: () => onJump && onJump(end) }]} /><Menu id={'tl-v-' + title} label="View" items={[{ label: 'Frame All', kbd: 'Home', onClick: () => {} }]} /><Menu id={'tl-m-' + title} label="Marker" items={markers.length ? markers.map((m) => ({ label: m.label, onClick: () => onJump && onJump(m.f) })) : [{ label: 'No markers', disabled: true }]} /></div>}
        <span className="grow" />
        <div className="transport">
          <button onClick={() => onJump && onJump(start)} title="Jump to start" aria-label="Jump to start"><I.jumpS size={14} /></button>
          <button onClick={() => onJump && onJump(Math.max(start, frame - 1))} title="Previous" aria-label="Previous"><I.prev size={14} /></button>
          <button className="playb" onClick={onPlay} title={playing ? 'Pause' : 'Play'} aria-label={playing ? 'Pause' : 'Play'}>{playing ? <I.pause size={14} /> : <I.play size={14} />}</button>
          <button onClick={() => onJump && onJump(Math.min(end, frame + 1))} title="Next" aria-label="Next"><I.next size={14} /></button>
          <button onClick={() => onJump && onJump(end)} title="Jump to end" aria-label="Jump to end"><I.jumpE size={14} /></button>
        </div>
        <span className="grow" />
        <div className="tlnums">
          <div className="tlcur"><NumField value={frame} digits={0} step={1} min={start} max={end} onCommit={(v) => onJump && onJump(Math.round(v))} /></div>
          <span className="tll">Start</span><span className="tlv">{start}</span><span className="tll">End</span><span className="tlv">{end}</span>
        </div>
      </>
    }>
      <div className="tlbody" ref={body} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); scrub(e) }} onPointerMove={(e) => { if (e.buttons) scrub(e) }}>
        <div className="ruler">{ticks.map((f) => <span key={f} style={{ left: pct(f) + '%' }}>{f}</span>)}</div>
        <div className="tlgrid">{ticks.map((f) => <i key={f} style={{ left: pct(f) + '%' }} />)}</div>
        {bars && <div className="tlbars">{bars.map((b, i) => <i key={i} className={b.cls} style={{ left: (i / bars.length) * 100 + '%', width: 100 / bars.length + '%', height: b.h + '%' }} title={b.title} />)}</div>}
        <div className="markers">{markers.map((m, i) => <span key={i} className={'mk ' + (m.cls || '')} style={{ left: pct(m.f) + '%' }} title={m.label}><i />{m.short !== undefined && <b>{m.short}</b>}</span>)}</div>
        <div className="playhead" style={{ left: pct(frame) + '%' }}><span>{label !== undefined ? label : frame}</span></div>
      </div>
    </Area>
  )
}

/** Timeline for the Layout and Assessment workspaces. */
export default function Timeline({ className = '' }) {
  const ws = useApp((s) => s.workspace), frame = useApp((s) => s.frame), playing = useApp((s) => s.playing), quiz = useApp((s) => s.quiz), m = useApp((s) => s.cur())
  const raf = useRef(0)
  useEffect(() => {
    if (!playing || ws !== 'layout') return
    let last = performance.now(), acc = 0
    const tick = (now) => {
      acc += (now - last) / 1000 * 24; last = now
      if (acc >= 1) { const n = Math.floor(acc); acc -= n; const f = useApp.getState().frame + n; useApp.setState({ frame: f > 250 ? 1 : f }) }
      raf.current = requestAnimationFrame(tick)
    }
    raf.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf.current)
  }, [playing, ws])
  if (ws === 'assess') {
    const n = quiz ? quiz.qs.length : Math.max(1, m.parts.filter((p) => p.ask !== false).length + m.mcq.length)
    const cur = quiz ? (quiz.done ? n : quiz.i + 1) : 1
    const markers = quiz ? quiz.qs.map((q, i) => { const l = quiz.log[i]; return { f: i + 1, label: 'Question ' + (i + 1), short: i + 1, cls: l ? (l.ok ? 'ok' : 'bad') : '' } }) : []
    return <TimelineView className={className} title="Progress" start={1} end={Math.max(2, n)} frame={cur} markers={markers} label={'Q' + cur} playing={false} menus={false}
      onPlay={() => { const s = useApp.getState(); if (!s.quiz || s.quiz.done) s.startQuiz() }} onJump={() => {}} onScrub={() => {}} />
  }
  const hasAnim = m.sample
  return <TimelineView className={className} start={1} end={250} frame={frame} playing={playing}
    onPlay={() => { useApp.setState({ playing: !playing }); if (!hasAnim && !playing) useApp.getState().say('Only the sample machine has moving parts. Attach running clips to parts instead') }}
    onJump={(f) => useApp.setState({ frame: f })} onScrub={(f) => useApp.setState({ frame: f })} />
}
