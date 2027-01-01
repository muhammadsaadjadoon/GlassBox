import { readFileSync } from 'node:fs'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, test, vi } from 'vitest'
import App from '../App'
import type { CaseStudy, GlassId, Study, SumRecipe } from '../api'
import { DEMO } from '../pieces/demo'
import { choose, effect, parts, total, walk } from '../pieces/model'

const bank = JSON.parse(readFileSync('../backend/glassbox/case_study/results.json', 'utf8')) as CaseStudy
const r = bank.result
const study: Study = {
  id: 'x1', name: 'My model', file: 'a.csv', status: 'done', progress: 100, step: 'Finished', created: '2027-01-01T00:00:00Z', result: r, edited: null,
  setup: { target: r.target, features: r.features.map((f) => f.name), positive: null, time: null },
  summary: { target: r.target, answer: 'Yes', task: 'binary', metric: 'auc', rows: r.rows, features: 11, title: r.advice.title, worth: true, pick: 'Scorecard', times: 150, models: r.models, main: [['issue', 1], ['state', 0.5]] },
}
const user = { id: 1, name: 'Saad Jadoon', email: 's@example.com', role: 'AI Engineer', avatar: null, guest: false, since: '2027-01-01T00:00:00Z' }
const dataset = {
  id: 'd1', name: 'my_file.csv', rows: 600, preview: [['2024-01-01', null, 'B']], suggested: { target: null, time: 'day' },
  columns: [
    { name: 'day', kind: 'date', unique: 300, missing_pct: 0, can_be_target: false, values: [], use: false, why: 'A date' },
    { name: 'x', kind: 'number', unique: 400, missing_pct: 2, can_be_target: true, values: [], use: true, why: '' },
    { name: 'kind', kind: 'text', unique: 3, missing_pct: 0, can_be_target: true, values: ['A', 'B', 'C'], use: true, why: '' },
  ],
}
let me: typeof user | null
let current: Study
const calls: { url: string; method: string; body: string }[] = []
const reply = (body: unknown, status = 200) => Promise.resolve(new Response(status === 204 ? null : JSON.stringify(body), { status }))

beforeEach(() => {
  me = user; current = study; calls.length = 0
  Element.prototype.scrollIntoView = () => undefined
  vi.stubGlobal('scrollTo', () => undefined)
  vi.stubGlobal('fetch', vi.fn((url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET'
    calls.push({ url, method, body: typeof init.body === 'string' ? init.body : '' })
    if (url === '/api/me') return reply({ user: me })
    if (url === '/api/auth/login') return reply({ detail: 'Email or password is not correct.' }, 401)
    if (url === '/api/samples') return reply([{ id: 'bikes', title: 'Bike rentals', about: 'How many?', source: 'Real' }])
    if (url === '/api/datasets') return reply(dataset, 201)
    if (url === '/api/studies' && method === 'POST') return reply({ ...study, result: null }, 201)
    if (url === '/api/studies') return reply([study])
    if (url.endsWith('/explain')) return reply({ ...r.example, black: { ...r.example.black, said: 0.07 } })
    if (url.endsWith('/points')) return reply({ recipe: r.recipes.scorecard, score: 0.8, change: -0.0129, error: 0.1 })
    if (url.startsWith('/api/studies/x1')) return method === 'DELETE' ? reply(null, 204) : reply(current)
    if (url === '/api/case-study') return reply(bank)
    return reply({ detail: 'Not found' }, 404)
  }))
})
const open = (path: string) => render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>)

test.each(['curves', 'scorecard', 'linear'] as GlassId[])('the browser and Python give the same answer: %s', (k) => {
  for (const [info, recipes, e] of [[r.features, r.recipes, r.example], [DEMO.loans.features, DEMO.loans.recipes, DEMO.example]] as const) {
    const p = parts(recipes[k] as SumRecipe, info, e.values)
    for (const [name, v] of Object.entries(e.glass[k].parts!)) expect(p[name]).toBeCloseTo(v, 6)
    expect(total(recipes[k] as SumRecipe, p)).toBeCloseTo(e.glass[k].said, 6)
  }
})

test('the browser and Python walk the same way through the tree', () => {
  for (const [info, recipes, e] of [[r.features, r.recipes, r.example], [DEMO.loans.features, DEMO.loans.recipes, DEMO.example]] as const) {
    const w = walk(recipes.tree, info, e.values)
    expect(w.value).toBeCloseTo(e.glass.tree.said, 9)
    expect(w.path).toBe(e.glass.tree.path!.map((p) => (p.left ? 'L' : 'R')).join(''))
  }
})

test('the front page shows the saved study, and the advice rule is the same as in Python', () => {
  expect(DEMO.bank.models).toEqual(r.models)
  expect(DEMO.card).toEqual(r.recipes.scorecard)
  for (const s of [r, bank.later, ...bank.others]) if (s.advice.worth) expect(choose(s.models, s.advice.allowed)?.id).toBe(s.advice.model)
  expect(choose(r.models, 0)).toBeNull()
  expect(effect(0.5, 0, 'binary')).toBeCloseTo(0)
})

test('sliders on the front page change the answer at once', async () => {
  me = null
  open('/')
  const says = () => document.querySelector('.try-says strong')!.textContent
  await screen.findByText('Move a slider and watch the glass')
  const before = says()
  fireEvent.change(screen.getByRole('slider', { name: /^Savings/ }), { target: { value: '30000' } })
  expect(says()).not.toBe(before)
  const dial = screen.getAllByRole('slider', { name: /Accuracy you would give up/ })[0]
  fireEvent.change(dial, { target: { value: '0' } })
  expect(screen.getByText('Keep the black box')).toBeTruthy()
  await userEvent.click(screen.getByRole('button', { name: 'Decision tree' }))
  expect(document.querySelector('.layers')).toBeTruthy()
})

test('private pages ask for a sign-in and show the error', async () => {
  me = null
  open('/app/models/x1')
  await userEvent.type(await screen.findByLabelText('Email'), 'a@example.com')
  await userEvent.type(screen.getByLabelText('Password'), 'wrong-password')
  await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
  expect((await screen.findByRole('alert')).textContent).toBe('Email or password is not correct.')
})

test('upload, choose, start', async () => {
  open('/app/new')
  fireEvent.change(await screen.findByTestId('file'), { target: { files: [new File(['x'], 'my_file.csv')] } })
  const go = await screen.findByRole('button', { name: 'Open the box' }) as HTMLButtonElement
  expect(go.disabled).toBe(true)
  await userEvent.selectOptions(screen.getByLabelText('Column'), 'kind')
  expect(go.disabled).toBe(true)
  await userEvent.selectOptions(screen.getByLabelText('Which answer is of interest?'), 'B')
  await userEvent.click(screen.getByRole('radio', { name: /newest quarter/ }))
  await userEvent.click(go)
  await waitFor(() => expect(calls.some((c) => c.method === 'POST' && c.url === '/api/studies')).toBe(true))
  const sent = JSON.parse(calls.find((c) => c.method === 'POST' && c.url === '/api/studies')!.body)
  expect(sent).toEqual({ dataset_id: 'd1', name: 'My file', target: 'kind', features: ['x'], positive: 'B', time: 'day' })
})

test('the verdict follows the slider', async () => {
  open('/app/models/x1')
  expect(await screen.findByRole('heading', { name: 'Use the scorecard' })).toBeTruthy()
  fireEvent.change(screen.getByRole('slider', { name: /Accuracy you would give up/ }), { target: { value: '0.001' } })
  expect(screen.getByRole('heading', { name: 'Use the curves' })).toBeTruthy()
  fireEvent.change(screen.getByRole('slider', { name: /Accuracy you would give up/ }), { target: { value: '0' } })
  expect(screen.getByRole('heading', { name: 'Keep the black box' })).toBeTruthy()
})

test('ask what if', async () => {
  open('/app/models/x1')
  const form = (await screen.findByText(/Change any value to ask/)).closest('.decision') as HTMLElement
  await userEvent.selectOptions(within(form).getByLabelText('Product'), 'Mortgage')
  await waitFor(() => expect(calls.some((c) => c.url.endsWith('/explain'))).toBe(true))
  expect(JSON.parse(calls.find((c) => c.url.endsWith('/explain'))!.body).values.product).toBe('Mortgage')
  await waitFor(() => expect(form.querySelector('.decision-top strong')!.textContent).toBe('7%'))
  await userEvent.click(within(form).getAllByRole('button', { name: 'Scorecard' })[0])
  expect(form.querySelectorAll('.scorecard .here').length).toBe(r.recipes.scorecard.features.length)
})

test('change the scorecard and save it', async () => {
  open('/app/models/x1')
  const f = r.recipes.scorecard.features[0]
  const box = (await screen.findAllByRole('spinbutton', { name: /^Points for/ }))[1]
  fireEvent.change(box, { target: { value: '3' } })
  expect(await screen.findByText('−0.0129 AUC')).toBeTruthy()
  await userEvent.click(screen.getByRole('button', { name: 'Save my scorecard' }))
  await waitFor(() => expect(calls.some((c) => c.body.includes('"save":true'))).toBe(true))
  const sent = JSON.parse(calls.find((c) => c.body.includes('"save":true'))!.body).points
  expect(sent).toEqual({ [f.name]: { values: f.values.map((v, i) => (i === 1 ? 3 : v)), empty: f.empty } })
})

test('a failed study says why, and can be deleted', async () => {
  current = { ...study, status: 'failed', step: 'The answer has too few rows.', result: null }
  open('/app/models/x1')
  expect(await screen.findByText('The answer has too few rows.')).toBeTruthy()
  await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
  await userEvent.click(screen.getByRole('button', { name: 'Delete model' }))
  await waitFor(() => expect(calls.some((c) => c.method === 'DELETE')).toBe(true))
})

test.each([['/app', 'Hello Saad'], ['/app/case-study', 'Who gets money back from the bank?'], ['/app/guide', 'Guide'], ['/app/settings', 'Settings'], ['/app/models/x1/report', 'My model'], ['/register', 'Create your account']])('page %s opens', async (path, title) => {
  if (path === '/register') me = null
  open(path)
  expect(await screen.findByRole('heading', { level: 1, name: title })).toBeTruthy()
})
