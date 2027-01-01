import type { Explained, FeatureInfo, ModelRow, Shape, SumRecipe, Task, TreeNode, TreeRecipe, Value, Values } from '../api'
import { nice, show, sign } from '../api'
import type { Plate } from './Glass'

/** The same arithmetic as in the Python engine, so a readable model can answer right in the browser. */
export function code(f: FeatureInfo, v: Value): number | null {
  if (v === null || v === undefined || v === '') return null
  if (f.kind === 'number') return Number.isFinite(Number(v)) ? Number(v) : null
  const at = f.levels!.indexOf(String(v)), other = f.levels!.indexOf('All others')
  return at >= 0 ? at : other >= 0 ? other : null
}
/** Which group of a feature does a value fall in? -1 means empty. */
export const spot = (s: Shape, c: number | null) => (c === null ? -1 : s.edges.filter((e) => e < c).length)
export function partOf(s: Shape, c: number | null): number {
  if (c === null) return s.empty
  return s.slope !== undefined ? s.slope * (c - (s.middle ?? 0)) : s.values[spot(s, c)]
}
export function parts(r: SumRecipe, info: FeatureInfo[], values: Values): Record<string, number> {
  const by = new Map(info.map((f) => [f.name, f]))
  return Object.fromEntries(r.features.map((s) => [s.name, partOf(s, code(by.get(s.name)!, values[s.name] ?? null))]))
}
export const chance = (z: number) => 1 / (1 + Math.exp(-z))
export function total(r: SumRecipe, p: Record<string, number>): number {
  const t = r.base + Object.values(p).reduce((a, b) => a + b, 0), z = r.scale === undefined ? t : (r.shift ?? 0) + r.scale * t
  return r.task === 'binary' ? chance(z) : z
}
export const isLeaf = (n: TreeNode): n is Extract<TreeNode, { value: number }> => 'value' in n
export function walk(r: TreeRecipe, info: FeatureInfo[], values: Values): { value: number; path: string } {
  let n = r.root, path = ''
  while (!isLeaf(n)) {
    const name = n.name, c = code(info.find((f) => f.name === name)!, values[name] ?? null), left = c === null ? n.empty_left : c <= n.cut
    path += left ? 'L' : 'R'
    n = left ? n.left : n.right
  }
  return { value: n.value, path }
}

/** How far the answer would move if this feature pushed nothing. In percentage points for a chance. */
export function effect(said: number, part: number, task: Task): number {
  if (task !== 'binary') return part
  const p = Math.min(1 - 1e-9, Math.max(1e-9, said))
  return (p - chance(Math.log(p / (1 - p)) - part)) * 100
}
export const effectText = (said: number, part: number, task: Task) => {
  const v = effect(said, part, task), a = Math.abs(v)
  return task === 'binary' ? (a < 0.5 ? 'almost nothing' : `${sign(v, 0)} ${Math.round(a) === 1 ? 'point' : 'points'}`) : sign(v, a >= 100 ? 0 : a >= 1 ? 1 : 3)
}
/** The strongest features become plates. The rest shares one plate. */
export function plates(p: Record<string, number>, values: Values, said: number, task: Task, most = 6): Plate[] {
  const all = Object.entries(p).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])), rest = all.slice(most - (all.length > most ? 1 : 0))
  const out = all.slice(0, all.length - rest.length).map(([name, push]) => ({ name: nice(name), value: show(values[name] ?? null), push, note: effectText(said, push, task) }))
  if (rest.length) { const push = rest.reduce((a, x) => a + x[1], 0); out.push({ name: `${rest.length} others`, value: 'together', push, note: effectText(said, push, task) }) }
  return out
}
export const blackPlates = (e: Explained, task: Task, most = 6) => plates(e.black.parts, e.values, e.black.said, task, most)

/** The clearest model within the allowed loss. Same rule as in the engine. */
export function choose(models: ModelRow[], allowed: number): ModelRow | null {
  const fine = models.filter((m) => m.id !== 'black' && -m.loss <= allowed + 1e-9)
  return fine.sort((a, b) => b.clarity - a.clarity || b.score - a.score)[0] ?? null
}
/** Round numbers for an axis. */
export function ticks(low: number, high: number, want = 5): number[] {
  const raw = (high - low) / want || 1, ten = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map((k) => k * ten).find((k) => k >= raw) ?? raw
  const out: number[] = []
  for (let v = Math.ceil(low / step - 1e-9) * step; v <= high + step * 1e-6; v += step) out.push(Number(v.toPrecision(10)))
  return out
}
