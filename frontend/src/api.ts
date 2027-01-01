export type Task = 'binary' | 'regression'
export type GlassId = 'curves' | 'scorecard' | 'tree' | 'linear'
export type ModelId = 'black' | GlassId
export interface User { id: number; name: string; email: string | null; role: string; avatar: string | null; guest: boolean; since: string }
export type Value = string | number | null
export type Values = Record<string, Value>
export interface FeatureInfo { name: string; at: number; empty: boolean; kind: 'number' | 'text'; usual: string | number; levels?: string[]; low?: number; high?: number; whole?: boolean; only?: number[] | null }
export interface ModelRow {
  id: ModelId; name: string; score: number; low: number; high: number; loss: number; loss_low: number; loss_high: number; error: number; steps: number
  size: number | null; features: number | null; short: number; exact: number; steady: number; clarity: number; agree: number
}
export interface Shape { at: number; name: string; edges: number[]; values: number[]; empty: number; labels: string[]; asks_empty?: boolean; weight: number; slope?: number; middle?: number }
export interface SumRecipe { kind: 'sum'; style: 'curves' | 'scorecard' | 'linear'; task: Task; base: number; features: Shape[]; scale?: number; shift?: number }
export interface Leaf { rows: number; share: number; mean: number; value: number }
export interface Fork { rows: number; share: number; mean: number; at: number; name: string; cut: number; yes: string; no: string; text: boolean; empty_left: boolean; left: TreeNode; right: TreeNode }
export type TreeNode = Leaf | Fork
export interface TreeRecipe { kind: 'tree'; style: 'tree'; task: Task; root: TreeNode; features: { at: number; name: string; weight: number }[] }
export interface Look { name: string; shap: number; shap_rank: number; lost: number; lost_sd: number; lost_rank: number; curve: number; with: string[]; lost_with: number | null }
export interface Depend { name: string; levels: string[] | null; mate: string | null; mate_force: number; points: [number | null, number, number][]; curve: { edges: number[]; values: number[] } | null }
export interface Answer { said: number; parts?: Record<string, number>; path?: { name: string; answer: string; left: boolean; before: number; after: number }[] }
export interface Explained {
  row: number | null; values: Values; real: number | null; base: number; black: { said: number; parts: Record<string, number> }; glass: Record<GlassId, Answer>; changes: { feature: string; to: string; said: number }[]
}
export interface Advice { model: GlassId; worth: boolean; allowed: number; title: string; text: string; times: number; main: string[] }
export interface Recipes { curves: SumRecipe; scorecard: SumRecipe; tree: TreeRecipe; linear: SumRecipe }
export interface Report {
  target: string; answer: string | null; task: Task; metric: 'auc' | 'r2'; rows: number; train_rows: number; test_rows: number; split: string; notes: string[]; level: number; features: FeatureInfo[]
  models: ModelRow[]; recipes: Recipes; looks: Look[]; base: number; swarm: { name: string; points: [number, number][] }[]; depends: Depend[]; pairs: { names: string[]; force: number[][] }; family: string[][]
  weak: { feature: string; group: string; rows: number; gap: number; real: number; black: number; glass: number }[]; honest: Record<ModelId, [number, number, number][]>; advice: Advice
  cases: { row: number; why: string; real: number; said: number }[]; example: Explained; limit: Record<ModelId, number>
}
export type Mini = Pick<ModelRow, 'id' | 'name' | 'score' | 'loss' | 'clarity' | 'steps'>
export interface Summary { target: string; answer: string | null; task: Task; metric: 'auc' | 'r2'; rows: number; features: number; title: string; worth: boolean; pick: string; times: number; models: Mini[]; main: [string, number][] }
export interface StudyCard { id: string; name: string; file: string; status: 'running' | 'done' | 'failed'; progress: number; step: string; summary: Summary | null; created: string }
export interface Edited { recipe: SumRecipe; score: number; change: number; error: number }
export type Points = Record<string, { values: number[]; empty: number }>
export interface Setup { target: string; features: string[]; positive: string | null; time: string | null }
export interface Study extends StudyCard { setup: Setup; result: Report | null; edited: Edited | null }
export interface Column { name: string; kind: 'date' | 'number' | 'text'; unique: number; missing_pct: number; can_be_target: boolean; values: string[]; use: boolean; why: string }
export interface Dataset { id: string; name: string; title?: string; rows: number; columns: Column[]; preview: (string | null)[][]; suggested: { target: string | null; time: string | null } }
export interface Sample { id: string; title: string; about: string; source: string }
type Other = { name: string; metric: 'auc' | 'r2'; rows: number; advice: Advice; models: ModelRow[] }
export interface CaseStudy { result: Report; later: Other & { split: string }; others: Other[]; planted: { rows: number; tables: number; shap: number; permutation: number; order: number }[] }

export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) { super(message); this.status = status }
}

async function send(path: string, init: RequestInit = {}): Promise<Response> {
  let res: Response
  try {
    res = await fetch(`/api${path}`, { ...init, headers: { 'X-GlassBox': '1', ...init.headers } })
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e
    throw new ApiError('The GlassBox server is not answering. Start it with "python run.py" and try again.', 0)
  }
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    let text = `The server could not finish this request (code ${res.status}).`
    if (typeof body?.detail === 'string') text = body.detail
    else if (Array.isArray(body?.detail)) text = explain(body.detail[0])
    if (res.status === 401 && path !== '/auth/login') window.dispatchEvent(new Event('glassbox-signed-out'))
    throw new ApiError(text, res.status)
  }
  return res
}

function explain(d: { loc?: string[]; msg?: string }): string {
  const field = d.loc?.at(-1) ?? ''
  if (field === 'email') return 'Enter a valid email address.'
  if (field === 'password' || field === 'new') return 'The password needs at least 8 characters.'
  if (field === 'name') return 'Enter a name with 1 to 80 characters.'
  return d.msg ?? 'Check the form and try again.'
}

const json = async <T,>(path: string, method = 'GET', body?: unknown, signal?: AbortSignal): Promise<T> => {
  const res = await send(path, { method, signal, ...(body === undefined ? {} : { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }) })
  return (res.status === 204 ? undefined : await res.json()) as T
}
const files = async <T,>(path: string, parts: Record<string, File>): Promise<T> => {
  const f = new FormData()
  for (const [k, v] of Object.entries(parts)) f.append(k, v)
  return (await send(path, { method: 'POST', body: f })).json() as Promise<T>
}

export const api = {
  me: () => json<{ user: User | null }>('/me'),
  register: (name: string, email: string, password: string) => json<{ user: User }>('/auth/register', 'POST', { name, email, password }),
  login: (email: string, password: string) => json<{ user: User }>('/auth/login', 'POST', { email, password }),
  guest: () => json<{ user: User }>('/auth/guest', 'POST'),
  logout: () => json<void>('/auth/logout', 'POST'),
  profile: (body: { name?: string; role?: string; avatar?: string }) => json<{ user: User }>('/me', 'PATCH', body),
  password: (current: string, next: string) => json<void>('/me/password', 'POST', { current, new: next }),
  deleteAccount: (password: string) => json<void>('/me/delete', 'POST', { password }),
  samples: () => json<Sample[]>('/samples'),
  useSample: (id: string) => json<Dataset>(`/datasets/sample/${id}`, 'POST'),
  upload: (file: File) => files<Dataset>('/datasets', { file }),
  studies: () => json<StudyCard[]>('/studies'),
  study: (id: string, signal?: AbortSignal) => json<Study>(`/studies/${id}`, 'GET', undefined, signal),
  newStudy: (body: Setup & { dataset_id: string; name: string }) => json<StudyCard>('/studies', 'POST', body),
  rename: (id: string, name: string) => json<{ name: string }>(`/studies/${id}`, 'PATCH', { name }),
  rerun: (id: string) => json<StudyCard>(`/studies/${id}/rerun`, 'POST'),
  deleteStudy: (id: string) => json<void>(`/studies/${id}`, 'DELETE'),
  explain: (id: string, body: { row: number } | { values: Values }, signal?: AbortSignal) => json<Explained>(`/studies/${id}/explain`, 'POST', body, signal),
  points: (id: string, points: Points, save = false, signal?: AbortSignal) => json<Edited>(`/studies/${id}/points`, 'POST', { points, save }, signal),
  caseStudy: () => json<CaseStudy>('/case-study'),
}

export const num = (n: number) => n.toLocaleString('en-US')
export const many = (n: number, one: string, more = `${one}s`) => `${num(n)} ${n === 1 ? one : more}`
export const pct = (v: number, digits = 0) => (v > 0 && v < 0.005 && !digits ? 'under 1%' : `${(v * 100).toFixed(digits)}%`)
export const unitOf = (m: 'auc' | 'r2') => (m === 'auc' ? 'AUC' : 'R²')
export const sign = (v: number, digits = 3) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(digits)}`
export const fix = (v: number, digits = 3) => `${v < 0 ? '−' : ''}${Math.abs(v).toFixed(digits)}`
export const short = (v: number) => (Math.abs(v) >= 1000 ? num(Math.round(v)) : Number(v.toPrecision(3)).toString().replace('-', '−'))
export const day = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
export const list = (v: string[], most = 4) => (v.length > most ? `${v.slice(0, most).join(', ')} and ${v.length - most} more` : v.length < 2 ? v.join('') : `${v.slice(0, -1).join(', ')} and ${v.at(-1)}`)
export function ago(iso: string): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

/** Column names as people write them: debt_ratio becomes "Debt ratio". */
export const nice = (name: string) => { const t = name.replace(/[_]+/g, ' ').trim(); return t ? t[0].toUpperCase() + t.slice(1) : name }
/** A readable model in a sentence. "Curves" alone would need a plural. */
export const called = (m: { name: string }) => (m.name === 'Curves' ? 'curves model' : m.name.toLowerCase())
export const push = (v: number) => sign(v, Math.abs(v) >= 100 ? 0 : 2)
/** What a model says: a chance, or a number. */
export const say = (v: number, task: Task) => (task === 'binary' ? pct(v, v > 0 && (v < 0.01 || v > 0.99) ? 1 : 0) : short(v))
export const show = (v: Value) => (v === null || v === '' ? 'empty' : typeof v === 'number' ? (Math.abs(v) >= 10000 ? num(Math.round(v)) : String(Number(v.toPrecision(4)))) : v)
