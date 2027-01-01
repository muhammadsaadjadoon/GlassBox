import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react'
import { api, many, nice, push, say, type Explained, type FeatureInfo, type GlassId, type Report, type Value, type Values } from '../api'
import { useSession } from '../session'
import { Choice } from './bits'
import { Card, Layers } from './charts'
import Glass from './Glass'
import { blackPlates, plates } from './model'

function Ask({ f, v, onChange }: { f: FeatureInfo; v: Value; onChange: (v: Value) => void }) {
  const id = `ask-${f.at}`, whole = f.whole || (f.high! - f.low!) > 400
  if (f.kind === 'text') return <label className="field" htmlFor={id}>{nice(f.name)}<select id={id} value={v === null ? '' : f.levels!.includes(String(v)) ? String(v) : 'All others'} onChange={(e) => onChange(e.target.value || null)}>{(f.empty || v === null) && <option value="">Empty</option>}{f.levels!.map((l) => <option key={l}>{l}</option>)}{v !== null && !f.levels!.includes(String(v)) && !f.levels!.includes('All others') && <option>{String(v)}</option>}</select></label>
  if (f.only) return <label className="field" htmlFor={id}>{nice(f.name)}<select id={id} value={v === null ? '' : String(v)} onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}>{(f.empty || v === null) && <option value="">Empty</option>}{f.only.map((l) => <option key={l}>{l}</option>)}</select></label>
  return <div className="field slide"><label htmlFor={id}>{nice(f.name)}</label><input id={id} type="number" step="any" placeholder="Empty" value={v === null ? '' : Number(Number(v).toPrecision(5))} onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))} /><input type="range" aria-label={`${nice(f.name)}, slider`} min={f.low} max={f.high} step={whole ? 1 : (f.high! - f.low!) / 200} value={v === null ? f.low : Number(v)} onChange={(e) => onChange(Number(Number(e.target.value).toPrecision(4)))} /></div>
}

/** One answer, opened. Works for rows of the test data and for values the user types. */
export default function Decision({ id, r, card }: { id: string; r: Report; card: Report['recipes']['scorecard'] }) {
  const { theme, toast } = useSession(), [at, setAt] = useState(0), [e, setE] = useState<Explained>(r.example), [form, setForm] = useState<Values>(r.example.values), [edited, setEdited] = useState(false), [open, setOpen] = useState(1), [who, setWho] = useState<'black' | GlassId>('black'), [busy, setBusy] = useState(false)
  const first = useRef(true), here = r.cases[at]
  useEffect(() => {
    if (first.current) { first.current = false; return }
    if (edited) return
    const stop = new AbortController(); setBusy(true)
    api.explain(id, { row: here.row }, stop.signal).then((x) => { setE(x); setForm(x.values); setBusy(false) }, (x: Error) => { if (x.name !== 'AbortError') { setBusy(false); toast(x.message, true) } })
    return () => stop.abort()
  }, [id, here.row, edited, toast])
  useEffect(() => {
    if (!edited) return
    const stop = new AbortController(), t = setTimeout(() => { setBusy(true); api.explain(id, { values: form }, stop.signal).then((x) => { setE(x); setBusy(false) }, (x: Error) => { if (x.name !== 'AbortError') { setBusy(false); toast(x.message, true) } }) }, 220)
    return () => { clearTimeout(t); stop.abort() }
  }, [form, edited, id, toast])
  const seen = useMemo(() => who === 'black' ? blackPlates(e, r.task) : who === 'tree' || who === 'scorecard' ? null : plates(e.glass[who].parts!, e.values, e.glass[who].said, r.task), [e, who, r.task])
  const said = { black: e.black.said, curves: e.glass.curves.said, scorecard: e.glass.scorecard.said, tree: e.glass.tree.said, linear: e.glass.linear.said }, top = r.task === 'binary' ? 1 : Math.max(...Object.values(said).map(Math.abs), Math.abs(e.real ?? 0), 1e-9)
  const truth = e.real === null ? null : r.task === 'binary' ? (e.real === 1 ? (r.answer ?? 'Yes') : `Not ${r.answer}`) : say(e.real, r.task)
  const pickCase = (i: number) => { setEdited(false); setAt((i + r.cases.length) % r.cases.length) }
  const order = [...r.features].sort((a, b) => r.looks.findIndex((l) => l.name === a.name) - r.looks.findIndex((l) => l.name === b.name))
  const tall = r.task === 'binary' ? `${say(e.black.said, r.task)} chance of ${nice(r.target).toLowerCase()} = ${r.answer}` : `${nice(r.target)}: ${say(e.black.said, r.task)}`
  return (
    <div className="decision">
      <div className="decision-form sheet"><div className="case-pick"><button type="button" className="icon" onClick={() => pickCase(at - 1)} aria-label="Previous case"><ChevronLeft size={18} /></button><label><span className="hide">Case</span><select value={edited ? 'own' : at} onChange={(x) => pickCase(Number(x.target.value))}>{edited && <option value="own">Your own values</option>}{r.cases.map((c, i) => <option key={c.row} value={i}>{c.why} ({say(c.said, r.task)})</option>)}</select></label><button type="button" className="icon" onClick={() => pickCase(at + 1)} aria-label="Next case"><ChevronRight size={18} /></button></div>
        <p className="hint">{edited ? <>These are your own values. <button type="button" className="plain" onClick={() => pickCase(at)}><RotateCcw size={13} aria-hidden />Back to the case</button></> : 'A row from the test data. Change any value to ask “what if”.'}</p>
        <div className="asks">{order.map((f) => <Ask key={f.name} f={f} v={form[f.name] ?? null} onChange={(v) => { setForm({ ...form, [f.name]: v }); setEdited(true) }} />)}</div></div>
      <div className="decision-main">
        <div className={`decision-show ${busy ? 'busy' : ''}`}>
          <div className="decision-top"><p aria-live="polite"><strong>{say(said[who], r.task)}</strong><span>{r.task === 'binary' ? `chance of ${nice(r.target).toLowerCase()} = ${r.answer}` : nice(r.target)}{truth !== null && !edited && <><br />What really happened: <b>{truth}</b></>}</span></p><Choice label="Model to open" value={who} onChange={setWho} options={[{ value: 'black', label: 'Black box' }, { value: 'curves', label: 'Curves' }, { value: 'scorecard', label: 'Scorecard' }, { value: 'tree', label: 'Tree' }, { value: 'linear', label: 'Linear' }]} /></div>
          {seen ? <><Glass plates={seen} open={open} dark={theme === 'dark'} labels shift={[-0.2, 0]} label={`${tall}. ${seen.map((p) => `${p.name} ${p.note}`).join(', ')}`} /><div className="decision-foot"><label>Open the box<input type="range" min={0} max={1} step={0.01} value={open} onChange={(x) => setOpen(Number(x.target.value))} /></label><p className="key"><span><i className="sw up" />Raises</span><span><i className="sw down" />Lowers</span></p></div></>
            : who === 'scorecard' ? <div className="flat"><Card card={card} info={r.features} values={e.values} /></div> : <div className="flat"><Layers tree={r.recipes.tree} level={r.level} task={r.task} path={e.glass.tree.path!.map((p) => (p.left ? 'L' : 'R')).join('')} /></div>}
        </div>
        <div className="decision-more"><section className="sheet"><h3>What every model says</h3><ul className="says">{r.models.map((m) => <li key={m.id} className={m.id === who ? 'on' : ''}><button type="button" onClick={() => setWho(m.id)}><span>{m.name}</span><i><u style={{ width: `${(Math.abs(said[m.id]) / top) * 100}%` }} />{r.task === 'binary' && <em style={{ left: `${r.limit[m.id] * 100}%` }} />}</i><b>{say(said[m.id], r.task)}</b></button></li>)}</ul>{r.task === 'binary' && <small>The small line is where the model starts to say {r.answer}. It was chosen on the test rows.</small>}</section>
          <section className="sheet"><h3>What would change the answer?</h3><ul className="changes">{e.changes.slice(0, 5).map((c) => <li key={c.feature + c.to}><span><b>{nice(c.feature)}</b>{c.to}</span><strong className={c.said > e.black.said ? 'up' : 'down'}>{say(c.said, r.task)}</strong></li>)}</ul><small>One change at a time, as the black box sees it. {r.task === 'binary' ? `Now: ${say(e.black.said, r.task)}.` : `Now: ${say(e.black.said, r.task)}.`} It shows how the model reacts, not what would happen in real life.</small></section></div>
        {who === 'black' && <p className="hint">The number on a plate is how far the answer would move without that push. In all, {many(r.features.length, 'feature')} move the black box from its starting point {r.task === 'binary' ? `(${say(1 / (1 + Math.exp(-e.base)), r.task)})` : `(${say(e.base, r.task)})`} to {say(e.black.said, r.task)}. The sum of all pushes is {push(Object.values(e.black.parts).reduce((a, b) => a + b, 0))}{r.task === 'binary' ? ' in log-odds' : ''}.</p>}
      </div>
    </div>
  )
}
