import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Printer } from 'lucide-react'
import { api, called, fix, many, nice, num, say, sign, unitOf, type Study } from '../api'
import { Balance, Card, Layers, Ledger, Linear, Wings, Curve } from '../pieces/charts'
import { useSession } from '../session'
import { agreement } from './Model'

export default function Paper() {
  const { id = '' } = useParams(), { user } = useSession(), [s, setS] = useState<Study | null>(null), [error, setError] = useState('')
  useEffect(() => { api.study(id).then(setS, (e: Error) => setError(e.message)) }, [id])
  const r = s?.result
  if (error || (s && !r)) return <div className="blank"><h1>No report yet</h1><p>{error || 'This model is not finished.'}</p><Link className="btn" to="/app">Back to your models</Link></div>
  if (!s || !r) return <p className="wait" role="status">Writing the report…</p>
  const m = r.models.find((x) => x.id === r.advice.model)!, b = r.models[0], card = s.edited?.recipe ?? r.recipes.scorecard
  return (
    <div className="paper"><div className="paper-bar"><Link to={`/app/models/${id}`} className="plain">Back to the model</Link><button className="btn" onClick={() => window.print()}><Printer size={16} aria-hidden />Print or save as PDF</button></div>
      <article><header><div><h1>{s.name}</h1><p>Model explanation report. {user?.name}{user?.role ? `, ${user.role}` : ''}, {new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</p></div><span className="name"><img src="/logo.svg" alt="" width="26" height="26" />GlassBox</span></header>
        <section><h2>{r.advice.title}</h2><p>{r.advice.text}</p><p>The models predict {nice(r.target).toLowerCase()}{r.answer ? ` = ${r.answer}` : ''} from {many(r.features.length, 'feature')} in {s.file}. They learned from {num(r.train_rows)} rows and were tested on {num(r.test_rows)} others. {r.split}</p><Ledger models={r.models} pick={r.advice.worth ? m.id : 'black'} metric={r.metric} /></section>
        <section><h2>Accuracy and clarity</h2><Balance models={r.models} allowed={r.advice.allowed} pick={r.advice.worth ? m.id : 'black'} metric={r.metric} height={290} /><p>Performance loss: {sign(m.loss)} {unitOf(r.metric)} (95% range {sign(m.loss_low)} to {sign(m.loss_high)}). Clarity gain: {sign(m.clarity - b.clarity, 0)} points, from {b.clarity} to {m.clarity}.</p></section>
        <section><h2>What the black box looks at</h2><Wings looks={r.looks} metric={r.metric} most={10} /><p>{agreement(r)}</p></section>
        <section><h2>The {m.name.toLowerCase()}</h2>{m.id === 'scorecard' ? <><Card card={card} info={r.features} />{s.edited && <p>The points were changed by hand. This scorecard scores {fix(s.edited.score)} {unitOf(r.metric)}.</p>}</> : m.id === 'tree' ? <Layers tree={r.recipes.tree} level={r.level} task={r.task} /> : m.id === 'linear' ? <Linear r={r.recipes.linear} /> : <div className="curves">{r.recipes.curves.features.slice(0, 9).map((x) => <figure key={x.name}><figcaption>{nice(x.name)}</figcaption><Curve s={x} info={r.features.find((f) => f.name === x.name)!} /></figure>)}</div>}</section>
        <section><h2>Limits</h2><ul>{r.weak.slice(0, 3).map((g) => <li key={g.feature + g.group}>{nice(g.feature)}, {g.group}: the {called(m)} says {say(g.glass, r.task)}, real is {say(g.real, r.task)} ({many(g.rows, 'row')}).</li>)}{r.notes.map((n) => <li key={n}>{n}</li>)}<li>The explanations show how the model works. They do not prove causes.</li><li>The advice was chosen with the same test rows that the scores come from.</li></ul></section></article></div>
  )
}
