import { useEffect, useState } from 'react'
import { useApp } from '../store.js'
import { listAttempts } from '../lib/storage.js'
import { Area, EditorBtn, Btn } from './ui.jsx'
import { I } from './icons.jsx'

export default function ResultsWorkspace() {
  const canEdit = useApp((s) => s.canEdit), mode = useApp((s) => s.mode), ready = useApp((s) => s.ready)
  const [rows, setRows] = useState(null), [filter, setFilter] = useState('all'), [n, setN] = useState(0)
  useEffect(() => {
    if (!ready) return
    let on = true
    setRows(null)
    listAttempts(canEdit).then((r) => on && setRows(r.sort((a, b) => b.at - a.at))).catch(() => on && setRows([]))
    return () => { on = false }
  }, [ready, canEdit, n])
  const machines = rows ? [...new Map(rows.map((r) => [r.mid, r.mname])).entries()] : []
  const shown = rows ? rows.filter((r) => filter === 'all' || r.mid === filter) : []
  const passed = shown.filter((r) => (100 * r.s) / (r.n || 1) >= (r.pass || 80)).length
  return (
    <Area className="a-sheet" header={<><EditorBtn icon="table" title="Spreadsheet" /><span className="htitle">Results</span><span className="grow" /><button className="hbtn" onClick={() => setN(n + 1)} title="Refresh"><I.rotate /> Refresh</button></>}>
      <div className="sheet">
        <aside className="sh-side">
          <div className="fb-sh">Machines</div>
          <button className={'sh-ds ' + (filter === 'all' ? 'on' : '')} onClick={() => setFilter('all')}><I.collection size={13} />All machines<span>{rows ? rows.length : ''}</span></button>
          {machines.map(([id, name]) => <button key={id} className={'sh-ds ' + (filter === id ? 'on' : '')} onClick={() => setFilter(id)}><I.cube size={13} />{name}<span>{rows.filter((r) => r.mid === id).length}</span></button>)}
          <div className="fb-note"><I.info size={13} /><span>{mode === 'cloud' ? (canEdit === false ? 'You see your own scores.' : 'Scores from everyone you share this app with. For a trainee’s score to save, share it with them with a role that can interact, not view only.') : 'Scores taken in this browser.'}</span></div>
        </aside>
        <div className="sh-main">
          {rows === null ? <p className="dim pad">Loading results…</p> : !shown.length ? (
            <div className="empty-tab"><I.table /><p>No attempts yet.</p><p className="dim">Scores appear here after someone finishes an assessment.</p><Btn icon="question" onClick={() => useApp.getState().setWorkspace('assess')}>Open Assessment</Btn></div>
          ) : (
            <>
              <div className="sh-sum"><span><b>{shown.length}</b> attempts</span><span><b>{passed}</b> passed</span><span><b>{shown.length - passed}</b> to retry</span></div>
              <div className="sh-scroll">
                <table className="sh-table">
                  <thead><tr><th className="rn"></th><th>Person</th><th>Machine</th><th className="n">Score</th><th className="n">%</th><th>Result</th><th className="n">Date</th></tr></thead>
                  <tbody>{shown.map((r, i) => { const pc = Math.round((100 * r.s) / (r.n || 1)), ok = pc >= (r.pass || 80); return (
                    <tr key={i}><td className="rn">{i}</td><td>{r.who}</td><td>{r.mname}</td><td className="n">{r.s}/{r.n}</td><td className="n">{pc}</td><td className={ok ? 'pass' : 'fail'}>{ok ? 'Pass' : 'Retry'}</td><td className="n">{new Date(r.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</td></tr>
                  ) })}</tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    </Area>
  )
}
