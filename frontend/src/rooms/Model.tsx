import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Download, FileText, Pencil, RefreshCw, Trash2 } from 'lucide-react'
import { ago, api, called, fix, list, many, nice, num, push, say, show, sign, unitOf, type Edited, type GlassId, type Points, type Report, type Study, type SumRecipe } from '../api'
import { Box, Choice } from '../pieces/bits'
import { Balance, Card, Curve, Effect, Honest, Layers, Ledger, Linear, Pairs, Ramp, Swarm, Wings } from '../pieces/charts'
import Decision from '../pieces/Decision'
import { DEMO } from '../pieces/demo'
import Glass from '../pieces/Glass'
import { blackPlates, choose } from '../pieces/model'
import { useSession } from '../session'

const PARTS = [['verdict', 'Verdict'], ['features', 'What it looks at'], ['effects', 'How each feature works'], ['decision', 'One decision'], ['models', 'Readable models'], ['trust', 'Can you trust it?'], ['take', 'Take it with you']] as const

/** The list of chapters knows where you are on the page. */
function useSpy(ready: boolean) {
  const [at, setAt] = useState<string>('verdict')
  useEffect(() => {
    if (!ready) return
    const look = () => { const line = 190, end = window.innerHeight + window.scrollY >= document.body.scrollHeight - 4; setAt(end ? 'take' : [...PARTS].reverse().find(([id]) => (document.getElementById(id)?.getBoundingClientRect().top ?? 1e9) < line)?.[0] ?? 'verdict') }
    look(); window.addEventListener('scroll', look, { passive: true })
    return () => window.removeEventListener('scroll', look)
  }, [ready])
  return at
}
const Part = ({ id, title, text, children }: { id: string; title: string; text: ReactNode; children: ReactNode }) => <section className="part" id={id} aria-label={title}><header><h2>{title}</h2><p>{text}</p></header>{children}</section>

export function agreement(r: Report): string {
  const top = r.looks.slice(0, 5), odd = top.filter((l) => l.lost_rank > l.shap_rank + 2)
  if (!odd.length) return 'Both methods name nearly the same features at the top. You can trust the order.'
  const why = odd.find((l) => l.with.length)
  return why ? `The two methods disagree about ${nice(why.name).toLowerCase()}. It moves together with ${list(why.with.map((w) => nice(w).toLowerCase()), 3)}, so shuffling it alone does little harm. The pale bar shows the loss when they are shuffled together.` : `The two methods disagree about ${list(odd.map((l) => nice(l.name).toLowerCase()), 3)}. The model uses it, but it does not improve the score much.`
}

function Verdict({ r }: { r: Report }) {
  const most = r.metric === 'auc' ? 0.05 : 0.1, [allowed, setAllowed] = useState(r.advice.allowed), pick = choose(r.models, allowed), b = r.models[0], unit = unitOf(r.metric), same = allowed === r.advice.allowed
  const title = same ? r.advice.title : pick ? `Use the ${pick.name.toLowerCase()}` : 'Keep the black box'
  const text = same ? r.advice.text : pick ? `${pick.loss < 0 ? `It costs ${fix(-pick.loss)} ${unit}${pick.loss_high >= 0 ? ', which could be chance' : ''}` : 'It costs nothing on the test rows'}, and you get ${many(Math.round(pick.steps), 'look-up')} instead of ${num(Math.round(b.steps))} questions.` : `No readable model stays within ${fix(allowed)} ${unit}.`
  const p = pick ?? r.models.find((m) => m.id === r.advice.model)!
  return (
    <Part id="verdict" title="Verdict" text={`${many(r.train_rows, 'row')} to learn from and ${num(r.test_rows)} to test on. ${r.split}`}>
      <div className="verdict"><div className="verdict-say"><h3 aria-live="polite">{title}</h3><p>{text}</p>
        <dl><div><dt>Performance loss</dt><dd>{sign(p.loss)}<small>{unit}, 95% range {sign(p.loss_low)} to {sign(p.loss_high)}</small></dd></div><div><dt>Clarity gain</dt><dd>{sign(p.clarity - b.clarity, 0)}<small>from {b.clarity} to {p.clarity} out of 100</small></dd></div><div><dt>Steps for one answer</dt><dd>{num(Math.round(b.steps))} to {num(Math.round(p.steps))}<small>{num(Math.round(b.steps / p.steps))} times fewer</small></dd></div></dl>
        <label className="dial"><span>Accuracy you would give up<b className="val">{fix(allowed)} {unit}</b></span><input type="range" min={0} max={most} step={most / 100} value={allowed} onChange={(e) => setAllowed(Number(e.target.value))} /></label></div>
        <div className="sheet"><Balance models={r.models} allowed={allowed} pick={pick?.id ?? 'black'} metric={r.metric} height={410} /></div></div>
      <div className="sheet"><Ledger models={r.models} pick={pick?.id ?? 'black'} metric={r.metric} /><p className="hint">Clarity is the average of three things: how few values you look up, how much of the answer the explanation covers, and how steady the order of the features is. The three small bars show them in this order. “Agrees” is how similarly a model ranks the test rows.</p></div>
      {r.notes.length > 0 && <div className="sheet notes"><h3>Good to know</h3><ul>{r.notes.map((n) => <li key={n}>{n}</li>)}</ul></div>}
    </Part>
  )
}

function Features({ r, chosen, choose: pick }: { r: Report; chosen: string; choose: (n: string) => void }) {
  const lead = r.looks.reduce((a, l) => a + l.shap, 0)
  return (
    <Part id="features" title="What it looks at" text={`${nice(r.looks[0].name)} does ${Math.round((r.looks[0].shap / lead) * 100)}% of all pushing. ${agreement(r)}`}>
      <div className="sheet"><Wings looks={r.looks} metric={r.metric} chosen={chosen} onChoose={(n) => { pick(n); document.getElementById('effects')?.scrollIntoView({ behavior: 'smooth' }) }} /></div>
      {r.family.length > 0 && <div className="sheet family"><h3>Features that tell the same story</h3><p>These columns rise and fall together. Either one could stand in for the others, so read their importance as one number.</p><ul>{r.family.map((f) => <li key={f.join()}>{f.slice(0, 12).map((n) => <span key={n}>{nice(n)}</span>)}{f.length > 12 && <span>{f.length - 12} more</span>}</li>)}</ul></div>}
      <div className="sheet"><div className="list-head"><h3>Every dot is one row</h3><Ramp /></div><Swarm rows={r.swarm} task={r.task} /></div>
    </Part>
  )
}

function Effects({ r, chosen, choose: pick }: { r: Report; chosen: string; choose: (n: string) => void }) {
  const d = r.depends.find((x) => x.name === chosen) ?? r.depends[0]
  const off = r.pairs.names.flatMap((a, i) => r.pairs.names.slice(0, i).map((b, j) => ({ a, b, v: r.pairs.force[i][j] }))).sort((x, y) => y.v - x.v)[0], exact = r.models[0].exact
  return (
    <Part id="effects" title="How each feature works" text="The dots are the black box. The line is the curve of the readable model. Where the dots spread away from the line, another feature has a say.">
      <div className="effects"><div className="picker" role="group" aria-label="Feature">{r.depends.map((x) => <button type="button" key={x.name} aria-pressed={x.name === d.name} onClick={() => pick(x.name)}>{nice(x.name)}</button>)}</div>
        <div className="sheet"><div className="list-head"><h3>{nice(d.name)}</h3>{d.mate && <span className="mate">Colour: {nice(d.mate)}<Ramp low="low" high="high" /></span>}</div><Effect d={d} task={r.task} /></div></div>
      {off && <div className="sheet two"><div><h3>Features that work in pairs</h3><p>{off.v > 0 ? `The strongest pair is ${nice(off.a).toLowerCase()} with ${nice(off.b).toLowerCase()}. ` : ''}Pairs explain {100 - exact}% of the differences between the answers. {100 - exact > 20 ? 'That is a lot: models that only add up features must lose something here. The tree can keep part of it.' : 'That is little, so a model that simply adds up its features can keep up.'}</p></div><Pairs pairs={r.pairs} /></div>}
    </Part>
  )
}

const KINDS: { value: GlassId; label: string; text: string }[] = [
  { value: 'scorecard', label: 'Scorecard', text: 'Find the group for each feature and add up the points. Change a number to see what your own rule would cost.' },
  { value: 'curves', label: 'Curves', text: 'Every feature has one curve, and the answer is their sum. Red raises the answer, blue lowers it.' },
  { value: 'tree', label: 'Decision tree', text: 'Start at the top. Yes goes left, no goes right. The width is the share of rows, the colour is the answer.' },
  { value: 'linear', label: 'Linear model', text: 'Every feature has one weight. Text features have one weight per group.' },
]
function Models({ id, r, edited, onEdited }: { id: string; r: Report; edited: Edited | null; onEdited: (e: Edited | null) => void }) {
  const { toast } = useSession(), [kind, setKind] = useState<GlassId>(r.advice.model), [card, setCard] = useState<SumRecipe>(edited?.recipe ?? r.recipes.scorecard), [now, setNow] = useState<Edited | null>(edited), [dirty, setDirty] = useState(false), m = r.models.find((x) => x.id === kind)!, base = r.recipes.scorecard
  const points = useMemo<Points>(() => Object.fromEntries(card.features.filter((f, i) => f.empty !== base.features[i].empty || f.values.some((v, k) => v !== base.features[i].values[k])).map((f) => [f.name, { values: f.values, empty: f.empty }])), [card, base])
  useEffect(() => {
    if (!dirty) return
    const stop = new AbortController(), t = setTimeout(() => api.points(id, points, false, stop.signal).then(setNow, (e: Error) => { if (e.name !== 'AbortError') toast(e.message, true) }), 300)
    return () => { clearTimeout(t); stop.abort() }
  }, [points, dirty, id, toast])
  const edit = (name: string, i: number, v: number) => { setDirty(true); setCard({ ...card, features: card.features.map((f) => (f.name !== name ? f : i < 0 ? { ...f, empty: v } : { ...f, values: f.values.map((x, k) => (k === i ? v : x)) })) }) }
  const save = async (p: Points, text: string) => { try { const e = await api.points(id, p, true), out = Object.keys(p).length ? e : null; setNow(out); onEdited(out); if (!out) setCard(base); setDirty(false); toast(text) } catch (e) { toast((e as Error).message, true) } }
  const changed = Object.keys(points).length > 0, loss = now && changed ? now.score - r.models[0].score : m.loss
  return (
    <Part id="models" title="Readable models" text="Trained on the same rows as the black box. What you see here is the whole model, not a summary of it.">
      <div className="sheet glassy-models"><div className="list-head"><Choice label="Readable model" value={kind} onChange={setKind} options={KINDS} /><a className="btn ghost" href={`/api/studies/${id}/${kind}.py`} download><Download size={15} aria-hidden />Python file</a></div>
        <div className="strip"><p>{KINDS.find((k) => k.value === kind)!.text}</p><dl><div><dt>{unitOf(r.metric)}</dt><dd>{fix(kind === 'scorecard' && now && changed ? now.score : m.score)}</dd></div><div><dt>Against black box</dt><dd>{sign(kind === 'scorecard' ? loss : m.loss)}</dd></div><div><dt>Look-ups</dt><dd>{num(Math.round(m.steps))}</dd></div></dl></div>
        {kind === 'scorecard' && <><Card card={card} info={r.features} onEdit={edit} /><ScoreTable card={now && changed ? now.recipe : base} r={r} />{(changed || dirty || edited) && <div className="edit-bar" aria-live="polite"><p>{now && changed ? <>Your points change the score by <b>{sign(now.change, 4)} {unitOf(r.metric)}</b>.</> : 'These are the original points.'}</p><button type="button" className="btn ghost" onClick={() => void save({}, 'Original points are back')}>Original points</button><button type="button" className="btn" disabled={!dirty || !changed} onClick={() => void save(points, 'Scorecard saved')}>Save my scorecard</button></div>}</>}
        {kind === 'curves' && <div className="curves">{r.recipes.curves.features.map((s) => { const f = r.features.find((k) => k.name === s.name)!; return <figure key={s.name}><figcaption>{nice(s.name)}<small>{push(Math.min(...s.values))} to {push(Math.max(...s.values))}</small></figcaption><Curve s={s} info={f} /><p><span>{f.kind === 'text' ? f.levels![0] : show(f.low!)}</span><span>{f.kind === 'text' ? f.levels!.at(-1) : show(f.high!)}</span></p></figure> })}</div>}
        {kind === 'tree' && <Layers tree={r.recipes.tree} level={r.level} task={r.task} />}
        {kind === 'linear' && <Linear r={r.recipes.linear} />}</div>
    </Part>
  )
}
/** What a total on the scorecard means. */
function ScoreTable({ card, r }: { card: SumRecipe; r: Report }) {
  const top = card.features.reduce((a, f) => a + Math.max(...f.values), 0), marks = Array.from({ length: 11 }, (_, i) => Math.round((top * i) / 10)), says = marks.map((t) => { const z = (card.shift ?? 0) + (card.scale ?? 1) * t; return r.task === 'binary' ? 1 / (1 + Math.exp(-z)) : z }), lo = Math.min(...says), hi = Math.max(...says)
  return <div className="totals-row"><p><b>Total</b><b>{r.task === 'binary' ? `Chance of ${r.answer}` : nice(r.target)}</b></p>{marks.map((t, i) => <p key={t} style={{ background: `color-mix(in oklab, var(--up) ${Math.round(((says[i] - lo) / (hi - lo || 1)) * 62)}%, var(--panel))` }}><span>{t}</span><strong>{say(says[i], r.task)}</strong></p>)}</div>
}

function Trust({ r }: { r: Report }) {
  const m = r.models.find((x) => x.id === r.advice.model)!, [who, setWho] = useState<GlassId>(r.advice.model), w = r.models.find((x) => x.id === who)!
  return (
    <Part id="trust" title="Can you trust it?" text={r.task === 'binary' ? 'If a model says 30%, it should happen in about 30 of 100 cases. Then the dots lie on the dashed line.' : 'The dots should lie on the dashed line: what the model says is what happens.'}>
      <div className="trust-grid"><div className="sheet"><div className="list-head"><h3>Does it mean what it says?</h3><Choice label="Compare with" value={who} onChange={setWho} options={[{ value: 'scorecard', label: 'Scorecard' }, { value: 'curves', label: 'Curves' }, { value: 'tree', label: 'Tree' }, { value: 'linear', label: 'Linear' }]} /></div><Honest honest={r.honest} pick={w} task={r.task} /></div>
        <div className="sheet"><h3>Where the {called(m)} is weaker</h3>{r.weak.length ? <><p>In these groups it misses more than the black box, and not by chance.</p><ul className="weak">{r.weak.slice(0, 5).map((g) => <li key={g.feature + g.group}><b>{nice(g.feature)}: {g.group}</b><span>{many(g.rows, 'test row')}. Real {say(g.real, r.task)}, black box {say(g.black, r.task)}, {called(m)} {say(g.glass, r.task)}</span></li>)}</ul></> : <p>We looked at every group with enough rows and found none where it is clearly worse than the black box.</p>}
          <h3>How steady are the explanations?</h3><p>Everything was trained again on five new samples of the rows. This is how well the order of the features held.</p><ul className="steady">{r.models.map((x) => <li key={x.id}><span>{x.name}</span><i><u style={{ width: `${x.steady}%` }} /></i><b>{x.steady}</b></li>)}</ul></div></div>
    </Part>
  )
}

function Take({ id, r }: { id: string; r: Report }) {
  const k = r.advice.model, usual = Object.fromEntries(r.features.filter((f) => r.recipes[k].features.some((x) => x.name === f.name)).slice(0, 3).map((f) => [f.name, f.usual]))
  return (
    <Part id="take" title="Take it with you" text="The Python files need no packages, not even NumPy. They give the same answers as this page.">
      <div className="take"><div className="sheet files">{KINDS.map((x) => <a key={x.value} href={`/api/studies/${id}/${x.value}.py`} download><Download size={17} aria-hidden /><b>{x.label}</b><small>{x.value}_model.py</small></a>)}<a href={`/api/studies/${id}/importance.csv`} download><Download size={17} aria-hidden /><b>Importance table</b><small>importance.csv</small></a><Link to={`/app/models/${id}/report`}><FileText size={17} aria-hidden /><b>Report to print</b><small>On paper or as PDF</small></Link></div>
        <pre aria-label="Example in Python"><code>{`from ${k}_model import predict, explain

row = {\n${Object.entries(usual).map(([a, b]) => `    ${JSON.stringify(a)}: ${JSON.stringify(b)},`).join('\n')}\n    # and the other features
}

predict(row)   # ${r.task === 'binary' ? `the chance of ${r.answer}` : `the expected ${r.target}`}
explain(row)   # every reason, nothing left out`}</code></pre></div>
    </Part>
  )
}

export default function Model() {
  const { id = '' } = useParams(), { toast, refresh, theme } = useSession(), navigate = useNavigate()
  const [s, setS] = useState<Study | null>(null), [error, setError] = useState(''), [box, setBox] = useState<'' | 'name' | 'delete'>(''), [name, setName] = useState(''), [chosen, setChosen] = useState(''), [tick, setTick] = useState(0), was = useRef('')
  useEffect(() => {
    const stop = new AbortController()
    if (was.current !== id) { setS(null); setError(''); was.current = id }
    api.study(id, stop.signal).then((x) => { setS(x); document.title = `${x.name} | GlassBox`; if (x.status !== 'running') refresh() }, (e: Error) => { if (e.name !== 'AbortError') setError(e.message) })
    return () => stop.abort()
  }, [id, tick, refresh])
  const running = s?.status === 'running'
  useEffect(() => { if (!running) return; const t = setTimeout(() => setTick((n) => n + 1), 700); return () => clearTimeout(t) }, [running, s])
  const at = useSpy(!!s?.result), demo = useMemo(() => blackPlates(DEMO.example, 'binary'), [])
  if (error) return <div className="blank"><h1>This model cannot be opened</h1><p>{error}</p><Link className="btn" to="/app">Back to your models</Link></div>
  if (!s) return <p className="wait" role="status">Opening the model…</p>
  const rerun = async () => { try { await api.rerun(id); setTick((n) => n + 1); refresh() } catch (e) { toast((e as Error).message, true) } }
  const remove = async () => { try { await api.deleteStudy(id); refresh(); navigate('/app'); toast('Model deleted') } catch (e) { toast((e as Error).message, true) } }
  const boxes = <>{box === 'delete' && <Box title="Delete this model?" onClose={() => setBox('')}><p>“{s.name}” and its results are removed. If no other model uses the file, the file goes too. This cannot be undone.</p><button className="btn danger" onClick={() => void remove()}>Delete model</button></Box>}
    {box === 'name' && <Box title="Rename" onClose={() => setBox('')}><form onSubmit={(e) => { e.preventDefault(); void api.rename(id, name).then((x) => { setS({ ...s, name: x.name }); refresh(); setBox('') }, (x: Error) => toast(x.message, true)) }}><label className="field">Name<input value={name} maxLength={120} required onChange={(e) => setName(e.target.value)} /></label><button className="btn">Save name</button></form></Box>}</>
  if (s.status === 'failed') return <div className="blank"><h1>{s.name} did not finish</h1><p>{s.step}</p><div className="row"><button className="btn" onClick={() => void rerun()}>Run again</button><button className="btn ghost" onClick={() => setBox('delete')}>Delete</button></div>{boxes}</div>
  const r = s.result
  if (running || !r) return <div className="opening-box"><Glass plates={demo} dark={theme === 'dark'} open={s.progress / 100} label={`Progress ${s.progress}%`} /><div role="status"><h1>Opening {s.name}</h1><p>{s.step}</p><progress max={100} value={s.progress} aria-label="Progress" /><small>You can leave this page. The work goes on.</small></div></div>
  const f = chosen || r.depends[0].name
  return (
    <div className="dossier">
      <header className="dossier-head"><div><h1>{s.name}</h1><p>{r.task === 'binary' ? <>Predicts if <b>{nice(r.target)}</b> is {r.answer}</> : <>Predicts <b>{nice(r.target)}</b></>} from {many(r.features.length, 'feature')}. {s.file}, {many(r.rows, 'row')}, {ago(s.created)}.</p></div><div className="row"><button className="icon" onClick={() => { setName(s.name); setBox('name') }} aria-label="Rename"><Pencil size={17} /></button><button className="icon" onClick={() => void rerun()} aria-label="Run again"><RefreshCw size={17} /></button><button className="icon" onClick={() => setBox('delete')} aria-label="Delete"><Trash2 size={17} /></button><Link className="btn ghost" to={`/app/models/${id}/report`}><FileText size={15} aria-hidden />Report</Link></div></header>
      <nav className="chapters" aria-label="Chapters">{PARTS.map(([k, t]) => <a key={k} href={`#${k}`} className={at === k ? 'on' : ''} aria-current={at === k ? 'true' : undefined}>{t}</a>)}</nav>
      <div className="chapters-body">
        <Verdict r={r} /><Features r={r} chosen={f} choose={setChosen} /><Effects r={r} chosen={f} choose={setChosen} />
        <Part id="decision" title="One decision" text="Open a single answer. Each plate is a feature, and its thickness is how hard it pushed."><Decision id={id} r={r} card={s.edited?.recipe ?? r.recipes.scorecard} /></Part>
        <Models id={id} r={r} edited={s.edited} onEdited={(edited) => setS({ ...s, edited })} /><Trust r={r} /><Take id={id} r={r} />
      </div>{boxes}
    </div>
  )
}
