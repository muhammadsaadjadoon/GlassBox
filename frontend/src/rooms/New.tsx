import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { api, many, nice, num, type Dataset, type Sample } from '../api'
import { Dropzone } from '../pieces/bits'
import { useSession } from '../session'
import { Samples } from './Home'

export default function New() {
  const { toast, refresh } = useSession(), navigate = useNavigate(), [query] = useSearchParams(), once = useRef(false)
  const [samples, setSamples] = useState<Sample[]>([]), [busy, setBusy] = useState(''), [error, setError] = useState('')
  const [d, setD] = useState<Dataset | null>(null), [name, setName] = useState(''), [target, setTarget] = useState(''), [positive, setPositive] = useState(''), [time, setTime] = useState(''), [use, setUse] = useState<Set<string>>(new Set())
  const take = useCallback(async (what: string, get: Promise<Dataset>) => {
    setBusy(what); setError('')
    try {
      const t = await get, goal = t.suggested.target ?? ''
      setD(t); setName(t.title ?? nice(t.name.replace(/\.[^.]+$/, ''))); setTarget(goal); setPositive(''); setTime(''); setUse(new Set(t.columns.filter((c) => c.use && c.name !== goal).map((c) => c.name)))
      window.scrollTo(0, 0)
    } catch (e) { setError((e as Error).message) }
    setBusy('')
  }, [])
  useEffect(() => {
    if (once.current) return
    once.current = true
    api.samples().then(setSamples, () => undefined)
    const s = query.get('sample'); if (s) void take(s, api.useSample(s))
  }, [query, take])
  const goal = d?.columns.find((c) => c.name === target), classes = goal?.values ?? [], many2 = classes.length > 2 && (goal!.kind === 'text' || goal!.unique <= 10), dates = d?.columns.filter((c) => c.kind === 'date') ?? []
  const choose = (v: string) => { setTarget(v); setPositive(''); setUse(new Set(d!.columns.filter((c) => c.use && c.name !== v).map((c) => c.name))) }
  const start = async () => {
    setBusy('start')
    try { const s = await api.newStudy({ dataset_id: d!.id, name: name.trim() || 'Model', target, features: [...use], positive: positive || null, time: time || null }); refresh(); navigate(`/app/models/${s.id}`) } catch (e) { toast((e as Error).message, true); setBusy('') }
  }
  if (!d) return (
    <div className="new"><h1>New model</h1><p className="lead">GlassBox trains a strong black box on your table, opens it, and builds four models people can read.</p>
      {error && <p className="alert" role="alert">{error}</p>}
      <Dropzone title="Drop your table here" text="CSV, Excel or Parquet, up to 100 MB. One row per case." button="Choose a file" busy={busy === 'file'} onFile={(f) => void take('file', api.upload(f))} />
      <h2>Or take a ready table</h2><Samples list={samples} busy={busy} onUse={(s) => void take(s, api.useSample(s))} />
      <div className="tips"><div><h3>What makes a good table</h3><p>At least 200 rows, and one column you want to predict. Empty cells are fine.</p></div><div><h3>Leave out the answer</h3><p>A column that is only filled in afterwards gives the answer away. Untick it in the next step.</p></div><div><h3>Have a date?</h3><p>Then test on the newest quarter of the rows. It shows how the models do on days to come.</p></div></div></div>
  )
  return (
    <div className="new"><div className="new-head"><div><h1>{name || 'Model'}</h1><p className="lead">{d.name}, {many(d.rows, 'row')} and {many(d.columns.length, 'column')}</p></div><button type="button" className="btn ghost" onClick={() => setD(null)}>Use another file</button></div>
      <div className="new-grid"><div>
        <section className="sheet"><h2>What should be predicted?</h2><div className="pair"><label className="field">Column<select value={target} onChange={(e) => choose(e.target.value)}><option value="" disabled>Choose a column</option>{d.columns.filter((c) => c.can_be_target).map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}</select></label>
          {many2 && <label className="field">Which answer is of interest?<select value={positive} onChange={(e) => setPositive(e.target.value)}><option value="">{goal!.kind === 'number' ? 'None, predict the number' : 'Choose one'}</option>{classes.map((c) => <option key={c}>{c}</option>)}</select></label>}
          <label className="field">Name of this model<input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} /></label></div></section>
        <section className="sheet"><div className="list-head"><h2>Which columns may it use?</h2><p>{use.size} of {d.columns.length - 1}</p></div><div className="table-box"><table className="columns"><thead><tr><th>Use</th><th>Column</th><th>Kind</th><th className="n">Different values</th><th className="n">Empty</th><th>First rows</th></tr></thead><tbody>{d.columns.map((c, i) => c.name === target ? null : <tr key={c.name} className={use.has(c.name) ? '' : 'off'}><td><input type="checkbox" aria-label={`Use ${c.name}`} checked={use.has(c.name)} disabled={c.kind === 'date' || c.unique < 2} onChange={() => setUse((s) => { const n = new Set(s); if (n.has(c.name)) n.delete(c.name); else n.add(c.name); return n })} /></td><td><b>{c.name}</b>{c.why && <small>{c.why}</small>}</td><td>{c.kind}</td><td className="n">{num(c.unique)}</td><td className="n">{c.missing_pct ? `${c.missing_pct}%` : ''}</td><td className="soft">{d.preview.slice(0, 3).map((r) => r[i] ?? 'empty').join(', ').slice(0, 70)}</td></tr>)}</tbody></table></div></section></div>
        <aside className="sheet start"><h2>How should it be tested?</h2>
          <div className="radios"><label><input type="radio" name="split" checked={!time} onChange={() => setTime('')} /><span><b>On a random quarter</b>The usual way.</span></label><label className={dates.length ? '' : 'off'}><input type="radio" name="split" checked={!!time} disabled={!dates.length} onChange={() => setTime(dates[0].name)} /><span><b>On the newest quarter</b>{dates.length ? 'Harder and more honest, when you predict the future.' : 'Needs a date column. This table has none.'}</span></label></div>
          {dates.length > 1 && time && <label className="field">Date<select value={time} onChange={(e) => setTime(e.target.value)}>{dates.map((c) => <option key={c.name}>{c.name}</option>)}</select></label>}
          <button type="button" className="btn big" disabled={!target || !use.size || !!busy || (many2 && goal!.kind === 'text' && !positive)} onClick={() => void start()}>{busy === 'start' ? 'Starting…' : 'Open the box'}</button>
          <small>{!target ? 'Choose the column to predict first.' : many2 && goal!.kind === 'text' && !positive ? 'Choose the answer of interest first.' : 'Takes about 10 to 30 seconds.'}</small></aside></div></div>
  )
}
