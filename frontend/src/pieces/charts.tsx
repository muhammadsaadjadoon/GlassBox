import { memo, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import type { Depend, FeatureInfo, Look, ModelId, ModelRow, Report, Shape, SumRecipe, Task, TreeNode, TreeRecipe, Value } from '../api'
import { fix, many, nice, num, say, short, sign, unitOf } from '../api'
import { useWidth } from './bits'
import { code, isLeaf, spot, ticks } from './model'

const amber = (t: number) => (t < 0 ? 'var(--line-2)' : `color-mix(in oklab, var(--amber-hi) ${Math.round(t * 100)}%, var(--amber-lo))`)
const cut = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t)

/** A small note that follows the pointer inside a chart. */
function useTip() {
  const [tip, setTip] = useState<{ x: number; y: number; text: ReactNode } | null>(null)
  const on = (text: ReactNode) => ({
    onPointerMove: (e: React.PointerEvent) => { const b = (e.currentTarget.closest('.chart') as HTMLElement).getBoundingClientRect(); setTip({ x: Math.max(90, Math.min(b.width - 90, e.clientX - b.left)), y: e.clientY - b.top, text }) },
    onPointerLeave: () => setTip(null),
  })
  return { on, tip: tip && <div className={`tip ${tip.y < 76 ? 'under' : ''}`} style={{ left: tip.x, top: tip.y }}>{tip.text}</div> }
}

/** Accuracy against clarity. Everything inside the band costs no more than you allow. */
export function Balance({ models, allowed, pick, metric, height = 360, onPick }: { models: ModelRow[]; allowed: number; pick: ModelId | null; metric: 'auc' | 'r2'; height?: number; onPick?: (id: ModelId) => void }) {
  const [ref, w] = useWidth<HTMLDivElement>(), { on, tip } = useTip()
  const top = models[0].score, lo = Math.min(...models.map((m) => m.low), top - allowed), hi = Math.max(...models.map((m) => m.high)), pad = (hi - lo) * 0.1
  const L = 52, R = 18, T = 20, B = 46, from = Math.max(0, Math.floor((Math.min(...models.map((m) => m.clarity)) - 12) / 10) * 10), x = (v: number) => L + ((v - from) / (100 - from)) * (w - L - R), y = (v: number) => T + ((hi + pad - v) / (hi - lo + 2 * pad)) * (height - T - B)
  const small = w < 480
  // Each name takes the first place where it covers no mark, no range and no other name.
  const placed: [number, number, number][] = []
  const names = [...models].sort((a, b) => a.clarity - b.clarity).map((m) => {
    const wide = m.name.length * 7.3, mx = x(m.clarity), my = y(m.score) + 5, side = wide / 2 + 20
    const free = ([px, py]: [number, number]) => px - wide / 2 > L && px + wide / 2 < w - 2 && py > T - 4 && py < height - B - 4 && placed.every(([a, b, c]) => Math.abs(a - px) > (c + wide) / 2 + 4 || Math.abs(b - py) > 16) && models.every((o) => (Math.abs(x(o.clarity) - px) > wide / 2 + 3 || py < y(o.high) - 2 || py - 11 > y(o.low)) && (Math.abs(x(o.clarity) - px) > wide / 2 + 15 || Math.abs(y(o.score) + 5 - py) > 15))
    const places: [number, number][] = [[mx - side, my], [mx + side, my], [mx, y(m.high) - 7], [mx, y(m.low) + 16], [mx - side - 22, my + 12], [mx - side - 22, my - 12], [mx - side - 30, my + 24], [mx - side - 30, my - 24], [mx - side - 40, my + 38]]
    const [px, py] = places.find(free) ?? places[3]
    placed.push([px, py, wide])
    return { m, px, py }
  })
  return (
    <div className="chart" ref={ref}>
      <svg width={w} height={height} role="img" aria-label={`Accuracy and clarity of five models. ${models.map((m) => `${m.name}: ${fix(m.score)} ${unitOf(metric)}, clarity ${m.clarity}`).join('. ')}`}>
        <rect x={L} y={y(hi + pad)} width={w - L - R} height={Math.max(0, y(top - allowed) - y(hi + pad))} className="band" />
        <line x1={L} x2={w - R} y1={y(top - allowed)} y2={y(top - allowed)} className="limit" />
        {ticks(lo - pad, hi + pad, 5).map((v) => <g key={v}><line x1={L} x2={w - R} y1={y(v)} y2={y(v)} className="grid" /><text x={L - 8} y={y(v) + 4} textAnchor="end">{fix(v, hi - lo < 0.02 ? 3 : 2)}</text></g>)}
        {ticks(from, 100, w < 480 ? 4 : 7).map((v) => <text key={v} x={x(v)} y={height - B + 20} textAnchor={v === 100 ? 'end' : 'middle'}>{v}</text>)}
        <text x={(L + w - R) / 2} y={height - 6} textAnchor="middle" className="axis">Clarity, out of 100</text>
        <text x={4} y={12} className="axis">{unitOf(metric)}</text>
        {models.map((m) => <g key={m.id} className={`mark ${m.id === 'black' ? 'black' : ''} ${pick === m.id ? 'on' : ''}`} onClick={() => onPick?.(m.id)}>
          <line x1={x(m.clarity)} x2={x(m.clarity)} y1={y(m.low)} y2={y(m.high)} />
          <path d={`M${x(m.clarity)} ${y(m.score) - 8}l15 8l-15 8l-15 -8z`} />
          <rect x={x(m.clarity) - 20} y={Math.min(y(m.high), y(m.score) - 16)} width={40} height={Math.max(32, y(m.low) - y(m.high))} fill="transparent" {...on(<><b>{m.name}</b>{fix(m.score)} {unitOf(metric)}, {fix(m.low)} to {fix(m.high)}<br />Clarity {m.clarity}, {many(Math.round(m.steps), 'look-up')}</>)} />
        </g>)}
        {names.map(({ m, px, py }) => <text key={m.id} x={px} y={py} textAnchor="middle" className={`who ${pick === m.id ? 'on' : ''}`}>{small ? m.name.replace('Decision tree', 'Tree').replace('Linear model', 'Linear') : m.name}</text>)}
      </svg>{tip}
    </div>
  )
}

/** SHAP on the left, permutation importance on the right, the feature between them. */
export function Wings({ looks, metric, chosen, onChoose, most = 12 }: { looks: Look[]; metric: 'auc' | 'r2'; chosen?: string; onChoose?: (name: string) => void; most?: number }) {
  const shown = looks.slice(0, most), a = Math.max(...shown.map((l) => l.shap), 1e-9), b = Math.max(...shown.map((l) => Math.max(l.lost, l.lost_with ?? 0)), 1e-9)
  return (
    <div className="wings" role="table" aria-label="Importance of each feature">
      <div className="wing head" role="row"><span role="columnheader">SHAP, average push</span><b role="columnheader">Feature</b><span role="columnheader">Permutation, {unitOf(metric)} lost</span></div>
      {shown.map((l) => <button type="button" role="row" key={l.name} className={`wing ${chosen === l.name ? 'on' : ''}`} onClick={() => onChoose?.(l.name)} title={l.with.length ? `Moves together with ${l.with.map(nice).join(', ')}` : undefined}>
        <span role="cell" className="left"><em>{l.shap >= 100 ? num(Math.round(l.shap)) : fix(l.shap, 2)}</em><i style={{ width: `${(l.shap / a) * 74}%` }} /></span>
        <b role="cell">{nice(l.name)}</b>
        <span role="cell" className="right"><i style={{ width: `${(Math.max(0, l.lost) / b) * 74}%` }} />{l.lost_with !== null && <u style={{ width: `${(Math.max(0, l.lost_with) / b) * 74}%` }} />}<em style={l.lost_with === null ? undefined : { position: 'absolute', left: `calc(${(Math.max(0, l.lost_with, l.lost) / b) * 74}% + 9px)` }}>{fix(Math.abs(l.lost) < 0.00005 ? 0 : l.lost, l.lost < 0.0095 ? 4 : 3)}</em></span>
      </button>)}
    </div>
  )
}

export const Swarm = memo(function Swarm({ rows, task }: { rows: Report['swarm']; task: Task }) {
  const [ref, w] = useWidth<HTMLDivElement>(), step = 38, L = w < 560 ? 104 : 190, R = 14, H = rows.length * step + 44
  const all = rows.flatMap((r) => r.points.map((p) => p[0])), lo = Math.min(...all, 0), hi = Math.max(...all, 0), x = (v: number) => L + ((v - lo) / (hi - lo || 1)) * (w - L - R)
  const dots = useMemo(() => rows.map((r) => {
    const bins = new Map<number, number>()
    return [...r.points].map(([v, t]) => { const k = Math.round(((v - lo) / (hi - lo || 1)) * 110), n = bins.get(k) ?? 0; bins.set(k, n + 1); return { v, t, y: (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 2.1 } }).map((d) => ({ ...d, y: Math.max(-15, Math.min(15, d.y)) }))
  }), [rows, lo, hi])
  return (
    <div className="chart" ref={ref}>
      <svg width={w} height={H} role="img" aria-label="How each feature pushed 260 single rows">
        {ticks(lo, hi, w < 560 ? 3 : 6).map((v) => <g key={v}><line x1={x(v)} x2={x(v)} y1={6} y2={H - 40} className={v === 0 ? 'zero' : 'grid'} /><text x={x(v)} y={H - 22} textAnchor="middle">{sign(v, hi - lo > 20 ? 0 : 1)}</text></g>)}
        <text x={x(0) - 10} y={H - 4} textAnchor="end" className="axis">Lowers the answer</text><text x={x(0) + 10} y={H - 4} className="axis">Raises it{task === 'binary' && w > 700 ? ' (log-odds)' : ''}</text>
        {rows.map((r, i) => <g key={r.name} transform={`translate(0 ${i * step + 26})`}><text x={L - 14} y={4} textAnchor="end" className="name">{cut(nice(r.name), L < 150 ? 14 : 26)}</text>{dots[i].map((d, k) => <circle key={k} cx={x(d.v)} cy={d.y} r={2.5} style={{ fill: amber(d.t) }} />)}</g>)}
      </svg>
    </div>
  )
})
export const Ramp = ({ low = 'Low value', high = 'High value' }: { low?: string; high?: string }) => <span className="ramp"><small>{low}</small><i /><small>{high}</small></span>

/** One feature: what the black box does with it (dots) and the curve of the readable model (line). */
export function Effect({ d, task }: { d: Depend; task: Task }) {
  const [ref, w] = useWidth<HTMLDivElement>(), { on, tip } = useTip(), H = 330, L = 50, R = 16, T = 14, B = d.levels ? 84 : 44
  const pts = d.points.filter((p) => p[0] !== null) as [number, number, number][], xs = pts.map((p) => p[0]).sort((a, b) => a - b), q = (k: number) => xs[Math.floor(k * (xs.length - 1))] ?? 0
  const n = d.levels?.length ?? 0, wide = !d.levels && q(0) >= 0 && q(0.99) > 8 * Math.max(q(0.5), 0.02), f = (v: number) => (wide ? Math.log10(1 + v) : v)
  const a = d.levels ? -0.5 : f(q(0.005)), b = d.levels ? n - 0.5 : f(Math.max(q(0.995), q(0.005) + 1e-9)), x = (v: number) => L + Math.max(0, Math.min(1, (f(v) - a) / (b - a || 1))) * (w - L - R)
  const line = d.curve ? d.curve.values : [], ys = [...pts.map((p) => p[1]), ...line, 0], lo = Math.min(...ys), hi = Math.max(...ys), y = (v: number) => T + ((hi - v) / (hi - lo || 1)) * (H - T - B)
  const marks = d.levels ? [] : wide ? [0, 1, 3, 10, 30, 100, 300, 1000, 3000, 10000, 30000, 100000, 1e6].filter((v) => f(v) >= a && f(v) <= b) : ticks(a, b, w < 480 ? 4 : 7)
  const steps = d.curve && !d.levels ? line.map((v, i) => [i ? d.curve!.edges[i - 1] : -Infinity, i < d.curve!.edges.length ? d.curve!.edges[i] : Infinity, v] as const).filter(([s, e]) => f(Math.max(e, 0)) >= a || e === Infinity ? f(s === -Infinity ? 0 : s) <= b || s === -Infinity : false) : []
  const path = steps.map(([s, e, v], i) => `${i ? 'L' : 'M'}${s === -Infinity ? L : x(s)} ${y(v)}L${e === Infinity ? w - R : x(e)} ${y(v)}`).join('')
  return (
    <div className="chart" ref={ref}>
      <svg width={w} height={H} role="img" aria-label={`How ${nice(d.name)} changes the answer`}>
        {ticks(lo, hi, 5).map((v) => <g key={v}><line x1={L} x2={w - R} y1={y(v)} y2={y(v)} className={v === 0 ? 'zero' : 'grid'} /><text x={L - 8} y={y(v) + 4} textAnchor="end">{sign(v, hi - lo > 20 ? 0 : 1)}</text></g>)}
        {marks.map((v) => <text key={v} x={x(v)} y={H - B + 20} textAnchor="middle">{short(v)}</text>)}
        {d.levels?.map((l, i) => n <= 14 && <text key={l} transform={`translate(${x(i) + 3} ${H - B + 14}) rotate(-32)`} textAnchor="end">{cut(l, 15)}</text>)}
        {n > 14 && <text x={(L + w) / 2} y={H - B + 20} textAnchor="middle">{n} groups, from the lowest average result to the highest</text>}
        {!d.levels && <text x={(L + w) / 2} y={H - 4} textAnchor="middle" className="axis">{nice(d.name)}</text>}
        {pts.map((p, i) => <circle key={i} cx={x(p[0] + (d.levels ? ((i * 0.618) % 1 - 0.5) * 0.55 : 0))} cy={y(p[1])} r={3.4} className="dot" style={{ fill: amber(p[2]) }} {...on(<><b>{d.levels ? d.levels[p[0]] : short(p[0])}</b>{sign(p[1], 2)}{task === 'binary' ? ' log-odds' : ''}</>)} />)}
        {path && <><path d={path} className="glassline under" /><path d={path} className="glassline" /></>}
        {d.levels && d.curve && d.levels.map((_, i) => { const v = line[d.curve!.edges.filter((e) => e < i).length], half = ((w - L - R) / n) * 0.4; return <line key={i} x1={x(i) - half} x2={x(i) + half} y1={y(v)} y2={y(v)} className="glassline" /> })}
      </svg>{tip}
    </div>
  )
}

export function Pairs({ pairs }: { pairs: Report['pairs'] }) {
  const n = pairs.names.length, off = pairs.force.flatMap((r, i) => r.filter((_, j) => j < i)), top = Math.max(...off, 1e-9)
  return (
    <div className="pairs" style={{ '--n': n - 1 } as CSSProperties} role="table" aria-label="How strongly pairs of features work together">
      {pairs.names.slice(1).map((a, k) => <div role="row" key={a}><span role="rowheader">{nice(a)}</span>{pairs.names.slice(0, n - 1).map((b, j) => j <= k ? <i role="cell" key={b} style={{ '--k': `${Math.round((pairs.force[k + 1][j] / top) * 100)}%` } as CSSProperties} className={pairs.force[k + 1][j] / top > 0.55 ? 'deep' : ''} title={`${nice(a)} with ${nice(b)}: ${fix(pairs.force[k + 1][j])}`}>{top >= 20 ? num(Math.round(pairs.force[k + 1][j])) : fix(pairs.force[k + 1][j], 2)}</i> : <i key={b} className="none" aria-hidden />)}</div>)}
      <div role="row" className="names"><span />{pairs.names.slice(0, n - 1).map((b) => <em key={b} title={nice(b)}>{nice(b)}</em>)}</div>
    </div>
  )
}

/** What a model says against what really happened. */
export function Honest({ honest, pick, task }: { honest: Report['honest']; pick: { id: ModelId; name: string }; task: Task }) {
  const [ref, w] = useWidth<HTMLDivElement>(), { on, tip } = useTip(), H = 330, L = 54, R = 16, T = 14, B = 46, sets = [{ id: 'black' as ModelId, name: 'Black box' }, pick]
  const v = sets.flatMap((s) => honest[s.id].flatMap((p) => [p[0], p[1]])), lo = task === 'binary' ? 0 : Math.min(...v), hi = Math.max(...v) * (task === 'binary' ? 1.06 : 1.02), x = (k: number) => L + ((k - lo) / (hi - lo)) * (w - L - R), y = (k: number) => T + ((hi - k) / (hi - lo)) * (H - T - B), t = ticks(lo, hi, w < 480 ? 4 : 5)
  const text = (k: number) => (task === 'binary' ? `${Math.round(k * 100)}%` : short(k))
  return (
    <div className="chart" ref={ref}>
      <svg width={w} height={H} role="img" aria-label="Predicted against real results">
        {t.map((k) => <g key={k}><line x1={L} x2={w - R} y1={y(k)} y2={y(k)} className="grid" /><text x={L - 8} y={y(k) + 4} textAnchor="end">{text(k)}</text><text x={x(k)} y={H - B + 20} textAnchor="middle">{text(k)}</text></g>)}
        <line x1={x(lo)} y1={y(lo)} x2={x(hi)} y2={y(hi)} className="ideal" /><text x={(L + w) / 2} y={H - 4} textAnchor="middle" className="axis">What the model says</text><text x={L + 6} y={T + 8} className="axis">What happened</text>
        {sets.map((s) => <g key={s.id} className={`trust ${s.id === 'black' ? 'black' : 'glassy'}`}><path d={honest[s.id].map((p, i) => `${i ? 'L' : 'M'}${x(p[0])} ${y(p[1])}`).join('')} />{honest[s.id].map((p, i) => <circle key={i} cx={x(p[0])} cy={y(p[1])} r={5} {...on(<><b>{s.name}</b>said {say(p[0], task)}, was {say(p[1], task)}<br />{many(p[2], 'row')}</>)} />)}</g>)}
      </svg>{tip}<p className="legend"><span><i className="sw black" />Black box</span><span><i className="sw amber" />{pick.name}</span><span><i className="sw dash" />Perfect</span></p>
    </div>
  )
}

/** The effect of one feature in the curves model. Red raises the answer, blue lowers it. */
export function Curve({ s, info, value, height = 92 }: { s: Shape; info: FeatureInfo; value?: Value; height?: number }) {
  const W = 260, n = s.values.length, lo = Math.min(...s.values, 0), hi = Math.max(...s.values, 0), y = (v: number) => 4 + ((hi - v) / (hi - lo || 1)) * (height - 8), id = `c-${s.at}-${s.name.replace(/\W/g, '')}`
  const text = info.kind === 'text', levels = info.levels ?? [], a = text ? 0 : info.low!, b = text ? levels.length : info.high!, x = (v: number) => Math.max(0, Math.min(W, ((v - a) / (b - a || 1)) * W))
  const from = (i: number) => (i ? (text ? s.edges[i - 1] + 0.5 : s.edges[i - 1]) : -Infinity), to = (i: number) => (i < n - 1 ? (text ? s.edges[i] + 0.5 : s.edges[i]) : Infinity)
  const d = s.values.map((v, i) => `L${i ? x(from(i)) : 0} ${y(v)}L${i < n - 1 ? x(to(i)) : W} ${y(v)}`).join(''), area = `M0 ${y(0)}${d}L${W} ${y(0)}Z`, c = value === undefined ? null : code(info, value), at = c === null ? null : text ? c + 0.5 : c
  return (
    <svg className="curve" viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" aria-hidden>
      <clipPath id={`${id}-u`}><rect width={W} height={y(0)} /></clipPath><clipPath id={`${id}-d`}><rect y={y(0)} width={W} height={height} /></clipPath>
      <path d={area} className="up" clipPath={`url(#${id}-u)`} /><path d={area} className="down" clipPath={`url(#${id}-d)`} /><line x1={0} x2={W} y1={y(0)} y2={y(0)} className="zero" /><path d={`M${d.slice(1)}`} className="edge" />
      {at !== null && <line x1={x(at)} x2={x(at)} y1={0} y2={height} className="here" />}
    </svg>
  )
}

/** The scorecard as a table. With `onEdit` the points can be changed, with `values` the groups of one row are marked. */
export function Card({ card, info, values, onEdit, most }: { card: SumRecipe; info: FeatureInfo[]; values?: Record<string, Value>; onEdit?: (name: string, i: number, v: number) => void; most?: number }) {
  const top = Math.max(...card.features.flatMap((f) => f.values), 1)
  const shown = most ? card.features.slice(0, most) : card.features
  return (
    <div className="scorecard">{shown.map((s) => {
      const f = info.find((k) => k.name === s.name)!, here = values ? spot(s, code(f, values[s.name] ?? null)) : null
      const cells = s.labels.map((l, i) => ({ l, v: s.values[i], i })).concat(s.asks_empty ? [{ l: 'empty', v: s.empty, i: -1 }] : [])
      return <div key={s.name} className="ask"><b>{nice(s.name)}</b><div>{cells.map((c) => <span key={c.i} className={here === c.i ? 'here' : ''} title={c.l} style={{ '--k': `${Math.round((c.v / top) * 40)}%` } as CSSProperties}><small>{cut(c.l, 58)}</small>{onEdit ? <input type="number" min={0} max={200} step={1} value={c.v} aria-label={`Points for ${nice(s.name)}, ${c.l}`} onChange={(e) => onEdit(s.name, c.i, Math.max(0, Math.min(200, Math.round(Number(e.target.value) || 0))))} /> : <strong>{c.v}</strong>}<i style={{ width: `${(c.v / top) * 100}%` }} /></span>)}</div></div>
    })}</div>
  )
}

/** A decision tree as layers of glass. The width of a piece is its share of the rows, the colour is the answer. */
export function Layers({ tree, level, task, path }: { tree: TreeRecipe; level: number; task: Task; path?: string }) {
  const [chosen, setChosen] = useState<string | null>(null)
  const { leaves, list, span } = useMemo(() => {
    const leaves: { value: number; rows: number; share: number; path: string; says: string[] }[] = [], list: { n: TreeNode; path: string; says: string[]; depth: number; from: number; to: number }[] = []
    const go = (n: TreeNode, p: string, says: string[], depth: number): void => {
      const at = list.length, from = leaves.length
      list.push({ n, path: p, says, depth, from, to: from })
      if (isLeaf(n)) leaves.push({ value: n.value, rows: n.rows, share: n.share, path: p, says })
      else { go(n.left, `${p}L`, [...says, `${nice(n.name)}: ${n.yes}`], depth + 1); go(n.right, `${p}R`, [...says, `${nice(n.name)}: ${n.no}`], depth + 1) }
      list[at].to = leaves.length
    }
    go(tree.root, '', [], 0)
    const min = 0.034, w = leaves.map((l) => min + l.share * (1 - min * leaves.length)), edge = [0]; w.forEach((v) => edge.push(edge.at(-1)! + v))
    return { leaves, list, span: edge }
  }, [tree])
  const top = Math.max(...leaves.map((l) => Math.abs(l.value - level)), 1e-9), on = path ?? chosen ?? leaves.reduce((a, b) => (b.value > a.value ? b : a)).path, leaf = leaves.find((l) => l.path === on)
  const tone = (v: number) => `color-mix(in oklab, var(${v >= level ? '--up' : '--down'}) ${Math.round(12 + 78 * Math.min(1, Math.abs(v - level) / top))}%, var(--panel))`
  return (
    <div className="layers"><div className="table-box"><div className="layer-box">{list.map((k) => { const lit = on.startsWith(k.path), wide = span[k.to] - span[k.from]; return (
      <button type="button" key={k.path} className={`${lit ? 'lit' : ''} ${isLeaf(k.n) ? 'leaf' : ''}`} style={{ left: `${span[k.from] * 100}%`, width: `${wide * 100}%`, top: k.depth * 62, background: isLeaf(k.n) ? tone(k.n.value) : undefined }} onClick={() => setChosen(leaves.find((l) => l.path.startsWith(k.path))!.path)} title={isLeaf(k.n) ? `${say(k.n.value, task)}, ${many(k.n.rows, 'row')}` : `${nice(k.n.name)}: ${k.n.yes}?`}>
        {isLeaf(k.n) ? <b>{wide > 0.032 ? say(k.n.value, task) : ''}</b> : wide > 0.09 && <><b>{nice(k.n.name)}</b><small>{k.n.yes}?</small></>}</button>) })}</div></div>
      {leaf && <p className="rule" aria-live="polite"><span>{leaf.says.map((s, i) => <em key={i}>{cut(s, 90)}</em>)}</span><b>{task === 'binary' ? `${say(leaf.value, task)} chance` : say(leaf.value, task)}</b><small>{many(leaf.rows, 'training row')}, {Math.max(1, Math.round(leaf.share * 100))}% of all</small></p>}
    </div>
  )
}

export function Linear({ r }: { r: SumRecipe }) {
  const top = Math.max(...r.features.map((f) => f.weight), 1e-9), rows = [...r.features].sort((a, b) => b.weight - a.weight)
  return (
    <div className="table-box"><table className="linear"><thead><tr><th>Feature</th><th>Typical push</th><th className="n">For each extra 1</th></tr></thead><tbody>{rows.map((f) => <tr key={f.name}><td>{nice(f.name)}</td><td><span className="beam"><i className={f.slope === undefined ? '' : f.slope > 0 ? 'up' : 'down'} style={{ width: `${(f.weight / top) * 100}%` }} /></span></td><td className="n">{f.slope === undefined ? `${f.values.length} groups, ${sign(Math.min(...f.values), 2)} to ${sign(Math.max(...f.values), 2)}` : sign(f.slope, Math.abs(f.slope) < 0.01 ? 5 : 3)}</td></tr>)}</tbody></table></div>
  )
}

/** Small drawing of a stack. Thicker amber plates are features that matter more. */
export function Stack({ main, size = 92 }: { main: [string, number][]; size?: number }) {
  const top = Math.max(...main.map((m) => m[1]), 1e-9), high = main.map((m) => 2 + 13 * (m[1] / top))
  const list = main.map(([name, v], i) => ({ name, h: high[i], k: v / top, y: 88 - high.slice(i).reduce((a, h) => a + h + 5, 0) })).reverse()
  return <svg className="stack" viewBox="0 0 100 106" width={size} height={size} aria-hidden>{list.map((p) => <g key={p.name} style={{ color: amber(0.15 + 0.75 * p.k) }}><path d={`M6 ${p.y}l44 15v${p.h}l-44 -15z`} fillOpacity=".95" /><path d={`M94 ${p.y}l-44 15v${p.h}l44 -15z`} fillOpacity=".78" /><path d={`M50 ${p.y - 15}l44 15l-44 15l-44 -15z`} fillOpacity=".5" /><path d={`M6 ${p.y}l44 15l44 -15`} className="rim" /></g>)}</svg>
}

/** The three parts of clarity. */
export const Clarity = ({ m }: { m: ModelRow }) => <span className="clarity" title={`Short ${m.short}, exact ${m.exact}, steady ${m.steady}`}><b>{m.clarity}</b><i>{(['short', 'exact', 'steady'] as const).map((k) => <u key={k} style={{ height: `${Math.max(6, m[k])}%` }} />)}</i></span>

export function Ledger({ models, pick, metric }: { models: ModelRow[]; pick: ModelId | null; metric: 'auc' | 'r2' }) {
  return (
    <div className="table-box"><table className="ledger"><thead><tr><th>Model</th><th className="n">{unitOf(metric)}</th><th className="n">Change</th><th className="n">95% range</th><th className="n">Look-ups</th><th className="n">Agrees</th><th className="n">Clarity</th></tr></thead>
      <tbody>{models.map((m) => <tr key={m.id} className={pick === m.id ? 'on' : ''}><th scope="row"><i className={`sw ${m.id === 'black' ? 'black' : pick === m.id ? 'amber' : 'clear'}`} />{m.name}</th><td className="n">{fix(m.score)}</td><td className="n">{m.id === 'black' ? '' : sign(m.loss)}</td><td className="n soft">{m.id === 'black' ? `${fix(m.low)} to ${fix(m.high)}` : `${sign(m.loss_low)} to ${sign(m.loss_high)}`}</td><td className="n">{num(Math.round(m.steps))}</td><td className="n">{m.id === 'black' ? '' : `${Math.round(m.agree * 100)}%`}</td><td className="n"><Clarity m={m} /></td></tr>)}</tbody></table></div>
  )
}
