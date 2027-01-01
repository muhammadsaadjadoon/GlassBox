import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { BookOpen, FlaskConical, Landmark } from 'lucide-react'
import { ago, api, fix, many, nice, num, sign, unitOf, type Mini, type Sample, type StudyCard } from '../api'
import { Stack } from '../pieces/charts'
import { DEMO } from '../pieces/demo'
import { useSession } from '../session'

/** All models of one study on a small map: clarity to the right, accuracy up. */
function Spark({ models, pick }: { models: Mini[]; pick: string }) {
  const s = models.map((m) => m.score), lo = Math.min(...s), hi = Math.max(...s), y = (v: number) => 42 - ((v - lo) / (hi - lo || 1)) * 32
  return <svg className="spark" viewBox="0 0 130 52" width="130" height="52" role="img" aria-label="Accuracy against clarity"><line x1="4" x2="126" y1="50" y2="50" />{[...models].sort((a) => (a.name === pick ? 1 : -1)).map((m) => <path key={m.id} className={m.id === 'black' ? 'black' : m.name === pick ? 'on' : ''} d={`M${8 + m.clarity * 1.1} ${y(m.score) - 5}l9 5l-9 5l-9 -5z`} />)}</svg>
}

function Row({ s }: { s: StudyCard }) {
  const r = s.summary, pick = r?.models.find((m) => m.name === r.pick)
  return (
    <Link to={`/app/models/${s.id}`} className={`study ${s.status}`}>
      {r ? <Stack main={r.main} size={76} /> : <span className="blackbox" aria-hidden />}
      <div><h3>{s.name}</h3>{r ? <p>{r.title}</p> : <p>{s.step}</p>}<small>{s.file}{s.created && `, ${ago(s.created)}`}</small>{s.status === 'running' && <progress max={100} value={s.progress} aria-label="Progress" />}</div>
      {r && pick && <><Spark models={r.models} pick={r.pick} /><dl><div><dt>{unitOf(r.metric)}</dt><dd>{fix(pick.score)}</dd></div><div><dt>Against black box</dt><dd>{sign(pick.loss)}</dd></div><div><dt>Look-ups</dt><dd>{num(Math.round(pick.steps))}</dd></div></dl></>}
    </Link>
  )
}

const ICON = { loans: Landmark, complaints: Landmark, tumours: FlaskConical, bikes: FlaskConical } as const
export function Samples({ list, busy, onUse }: { list: Sample[]; busy: string; onUse: (id: string) => void }) {
  return <div className="samples">{list.map((s) => { const I = ICON[s.id as keyof typeof ICON] ?? BookOpen; return <button type="button" key={s.id} onClick={() => onUse(s.id)} disabled={!!busy}><I size={19} strokeWidth={1.7} aria-hidden /><b>{s.about}</b><span>{busy === s.id ? 'Opening…' : s.title}</span><small>{s.source}</small></button> })}</div>
}

export default function Home() {
  const { user, studies, refresh } = useSession(), navigate = useNavigate()
  const [ready, setReady] = useState(studies.length > 0), [samples, setSamples] = useState<Sample[]>([]), [find, setFind] = useState('')
  useEffect(() => { api.studies().then(() => { refresh(); setReady(true) }, () => setReady(true)); api.samples().then(setSamples, () => undefined) }, [refresh])
  const busy = studies.some((s) => s.status === 'running')
  useEffect(() => { if (!busy) return; const t = setInterval(refresh, 1500); return () => clearInterval(t) }, [busy, refresh])
  const done = studies.filter((s) => s.summary), swap = done.filter((s) => s.summary!.worth), fewer = done.map((s) => s.summary!.times).sort((a, b) => a - b), shown = studies.filter((s) => `${s.name} ${s.file} ${s.summary?.target ?? ''}`.toLowerCase().includes(find.toLowerCase()))
  const used = new Map<string, number>(); done.forEach((s) => used.set(s.summary!.pick, (used.get(s.summary!.pick) ?? 0) + 1))
  const bank = DEMO.bank, b = bank.models.find((m) => m.id === bank.advice.model)!
  return (
    <div className="home">
      <div className="home-top"><div><h1>{user?.guest ? 'Your models' : `Hello ${user?.name.split(' ')[0]}`}</h1><p>{done.length ? `${many(done.length, 'model')} opened. ${swap.length ? `${swap.length} of them can be replaced by a model people can read.` : 'None of them has a readable twin that is good enough yet.'}` : 'Open your first model. Bring a file, or take one of the tables below.'}</p></div></div>
      {done.length > 0 && <dl className="totals"><div><dt>Models opened</dt><dd>{done.length}</dd></div><div><dt>Rows read</dt><dd>{num(done.reduce((a, s) => a + s.summary!.rows, 0))}</dd></div><div><dt>Can be replaced</dt><dd>{swap.length} of {done.length}</dd></div><div><dt>Steps saved, middle value</dt><dd>{num(fewer[Math.floor(fewer.length / 2)])}×</dd></div><div><dt>Most often best</dt><dd>{[...used].sort((x, y) => y[1] - x[1])[0][0]}</dd></div></dl>}
      <div className="home-grid">
        <section aria-label="Your models">{studies.length > 0 ? <><div className="list-head"><h2>All models</h2>{studies.length > 3 && <input type="search" placeholder="Find a model" aria-label="Find a model" value={find} onChange={(e) => setFind(e.target.value)} />}</div><div className="studies">{shown.map((s) => <Row key={s.id} s={s} />)}{!shown.length && <p className="none">No model matches “{find}”.</p>}</div></>
          : ready && <div className="first"><div><h2>What you will get</h2><p>This is what GlassBox found in {num(bank.rows)} complaints to US banks. Your own result looks like this.</p></div><Row s={{ id: '', name: 'Bank complaints', file: 'complaints.parquet', status: 'done', progress: 100, step: '', created: '', summary: { target: 'got_money_back', answer: 'Yes', task: 'binary', metric: 'auc', rows: bank.rows, features: 11, title: bank.advice.title, worth: true, pick: b.name, times: bank.advice.times, models: bank.models, main: bank.looks.slice(0, 5).map((l) => [l.name, l.shap]) } }} /><Link to="/app/case-study" className="plain">Read the whole case</Link></div>}
          <div className="list-head"><h2>Ready tables</h2></div><Samples list={samples} busy="" onUse={(id) => navigate(`/app/new?sample=${id}`)} /></section>
        <aside>
          <div className="note dark"><h2>How to read a stack</h2><Stack main={bank.looks.slice(0, 6).map((l) => [l.name, l.shap])} size={120} /><ol>{bank.looks.slice(0, 4).map((l) => <li key={l.name}>{nice(l.name)}</li>)}</ol><p>Each plate is one feature. The thicker it is, the more it moves the answers.</p></div>
          <div className="note"><h2>Before you trust a model</h2><ul><li>Is the strongest feature known at the moment you predict?</li><li>Do SHAP and permutation importance agree?</li><li>Do two features tell the same story?</li><li>Does the readable model fail for one group?</li></ul><Link to="/app/guide" className="plain">Open the guide</Link></div>
        </aside>
      </div>
    </div>
  )
}
