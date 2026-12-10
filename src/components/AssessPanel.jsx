import { useApp } from '../store.js'
import { Area, EditorBtn, Panel, Btn, ClipVideo } from './ui.jsx'
import { I } from './icons.jsx'

export default function AssessPanel({ className = '' }) {
  const m = useApp((s) => s.cur()), quiz = useApp((s) => s.quiz), mode = useApp((s) => s.mode)
  const st = useApp.getState
  const nf = m.parts.filter((p) => p.ask !== false).length, nm = m.mcq.length, pass = m.pass || 80
  let body
  if (!quiz) {
    body = (
      <Panel title="Assessment">
        <h2 className="ah">{m.name}</h2>
        <p className="ptext">{nf} find-the-part {nf === 1 ? 'question' : 'questions'} and {nm} multiple-choice. For find questions, turn the model and click the part. Pass mark {pass}%.</p>
        {nf + nm ? <Btn primary icon="play" className="big" onClick={() => st().startQuiz()}>Start assessment</Btn> : <p className="ptext">No questions yet. Tag parts in the Layout workspace first.</p>}
        <p className="ptext dim">{m.sample ? 'Scores on the sample machine aren’t saved.' : mode === 'cloud' ? 'Your score is saved with your name, and the trainer can see it.' : 'Scores are saved in this browser.'}</p>
      </Panel>
    )
  } else if (quiz.done) {
    const n = quiz.qs.length, pc = Math.round((100 * quiz.score) / n)
    body = (
      <Panel title="Result">
        <div className="score">{quiz.score}<small>/{n}</small></div>
        <p className={pc >= pass ? 'pass' : 'fail'}>{pc}% · {pc >= pass ? 'Pass' : 'Needs another try'}</p>
        <ul className="review">{quiz.log.map((l, i) => <li key={i} className={l.ok ? 'ok' : 'x'}>{l.ok ? <I.check size={12} /> : <I.x size={12} />}<span>{l.txt}</span></li>)}</ul>
        {!m.sample && !quiz.saved && <p className="ptext dim">This score couldn’t be saved.</p>}
        <div className="row"><Btn primary icon="rotate" onClick={() => st().startQuiz()}>Try again</Btn><Btn icon="table" onClick={() => st().setWorkspace('results')}>Results</Btn></div>
      </Panel>
    )
  } else {
    const q = quiz.qs[quiz.i], a = quiz.ans, n = quiz.qs.length, last = quiz.i === n - 1
    const head = <><div className="qcount">Question {quiz.i + 1} of {n} · Score {quiz.score}</div><div className="qbar"><i style={{ width: (100 * quiz.i) / n + '%' }} /></div></>
    if (q.t === 'find') {
      const p = m.parts.find((x) => x.id === q.pid) || { name: 'part', desc: '' }
      const near = a && a.near ? m.parts.find((x) => x.id === a.near) : null
      body = (
        <Panel title="Find the Part">
          {head}
          <h2 className="qtext">Click the <em>{p.name}</em> on the machine.</h2>
          {!a && <p className="ptext dim">Drag to orbit, scroll or pinch to zoom, then click the part.</p>}
          {a && <div className={'fb ' + (a.ok ? 'ok' : 'bad')}><b>{a.ok ? 'Correct.' : 'Not quite.'}</b> {a.ok ? `That’s the ${p.name}.` : `${near ? 'You clicked the ' + near.name + '. ' : ''}The ${p.name} is now marked.`} {p.desc}</div>}
          {a && (p.clip || p.clipUrl) && <><div className="small dim">See it running</div><ClipVideo refId={p.clip} url={p.clipUrl} start={p.clipT} /></>}
          {a && <Btn primary onClick={() => st().nextQ()}>{last ? 'See my score' : 'Next question'}</Btn>}
        </Panel>
      )
    } else {
      const item = m.mcq.find((x) => x.id === q.qid) || { q: '', opts: [], ans: 0 }
      body = (
        <Panel title="Multiple Choice">
          {head}
          <h2 className="qtext">{item.q}</h2>
          <div className="opts">
            {q.o.filter((k) => item.opts[k] !== undefined).map((k) => (
              <button key={k} className={'opt ' + (a ? (k === item.ans ? 'right' : k === a.k ? 'wrong' : '') : '')} disabled={!!a} onClick={() => st().answerMcq(k)}>{item.opts[k]}</button>
            ))}
          </div>
          {a && <div className={'fb ' + (a.ok ? 'ok' : 'bad')}><b>{a.ok ? 'Correct.' : 'Not quite.'}</b> {a.ok ? '' : 'The answer is: ' + item.opts[item.ans] + '.'}</div>}
          {a && <Btn primary onClick={() => st().nextQ()}>{last ? 'See my score' : 'Next question'}</Btn>}
        </Panel>
      )
    }
  }
  return (
    <Area className={'a-assess ' + className} header={<><EditorBtn icon="question" title="Assessment" /><span className="htitle">Assessment</span><span className="grow" />{quiz && !quiz.done && <button className="hbtn" onClick={() => useApp.setState({ quiz: null })} title="Quit the assessment">Quit</button>}</>}>
      <div className="pscroll solo">{body}</div>
    </Area>
  )
}
