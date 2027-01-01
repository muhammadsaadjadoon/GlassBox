import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Moon, Sun } from 'lucide-react'
import { api, fix, many, nice, num, say, unitOf, type Values } from '../api'
import { Balance, Card, Curve, Layers, Linear, Wings } from '../pieces/charts'
import { DEMO } from '../pieces/demo'
import Glass from '../pieces/Glass'
import { blackPlates, choose, parts, plates, total, walk } from '../pieces/model'
import { useSession } from '../session'

/** Start without an account. */
export function useGuest() {
  const { user, setUser, toast } = useSession(), navigate = useNavigate(), [busy, setBusy] = useState(false)
  const start = async (to = '/app/new') => {
    if (!user) { setBusy(true); try { setUser((await api.guest()).user) } catch (e) { toast((e as Error).message, true); setBusy(false); return } }
    navigate(to)
  }
  return { start, busy }
}

const { loans, bank, example, card } = DEMO
const firm = bank.looks.find((l) => l.name === 'company')!
const black = bank.models[0], best = bank.models.find((m) => m.id === bank.advice.model)!

function Try() {
  const { theme } = useSession(), [v, setV] = useState<Values>({ ...example.values, savings: 900, debt_ratio: 0.52, monthly_income: 4200, late_payments: 1, years_in_job: 9 })
  const p = parts(loans.recipes.curves, loans.features, v), said = total(loans.recipes.curves, p), tree = walk(loans.recipes.tree, loans.features, v).value
  const asked = ['savings', 'debt_ratio', 'monthly_income', 'late_payments', 'years_in_job'].map((n) => loans.features.find((f) => f.name === n)!)
  const shown = plates(p, v, said, 'binary', 5)
  return (
    <section className="try" id="try"><div className="wide">
      <div className="try-form"><h2>Move a slider and watch the glass</h2><p>This is a real readable model, trained on 12,000 loans that were made up for practice. It answers in your browser.</p>
        {asked.map((f) => <label key={f.name}><span>{nice(f.name)}<b className="val">{typeof v[f.name] === 'number' ? (f.whole ? num(Number(v[f.name])) : Number(v[f.name]).toFixed(f.high! < 2 ? 2 : 1)) : ''}</b></span><input type="range" min={f.low} max={f.high} step={f.whole ? 1 : (f.high! - f.low!) / 200} value={Number(v[f.name])} onChange={(e) => setV({ ...v, [f.name]: Number(e.target.value) })} /></label>)}</div>
      <div className="try-glass"><Glass plates={shown} dark={theme === 'dark'} labels shift={[-0.13, 0]} zoom={0.94} label={`The loan has a ${say(said, 'binary')} chance of default`} /></div>
      <div className="try-says" aria-live="polite"><small>Chance that this loan is not paid back</small><strong>{say(said, 'binary')}</strong><p>The average loan has {say(loans.level, 'binary')}. A tree with four questions says {say(tree, 'binary')}.</p><p className="key"><span><i className="sw up" />Raises the chance</span><span><i className="sw down" />Lowers it</span></p></div>
    </div></section>
  )
}

function Price() {
  const [allowed, setAllowed] = useState(0.01), pick = choose(bank.models, allowed)
  return (
    <section className="price"><div className="wide">
      <div><h2>Clarity has a price. See it before you pay.</h2><p>Five models, trained on {num(bank.rows)} real complaints to US banks. Each one guesses whether the customer gets money back.</p>
        <label className="dial"><span>Accuracy you would give up<b className="val">{fix(allowed)} {unitOf(bank.metric)}</b></span><input type="range" min={0} max={0.02} step={0.0005} value={allowed} onChange={(e) => setAllowed(Number(e.target.value))} /></label>
        <div className="verdict-line" aria-live="polite">{pick ? <><b>{pick.name}</b><p>{pick.loss < 0 ? `${fix(-pick.loss)} ${unitOf(bank.metric)} less` : 'No loss at all'}, with {many(Math.round(pick.steps), 'look-up')} instead of {num(Math.round(black.steps))} questions.</p></> : <><b>Keep the black box</b><p>No readable model loses this little.</p></>}</div></div>
      <div className="sheet"><Balance models={bank.models} allowed={allowed} pick={pick?.id ?? 'black'} metric={bank.metric} height={430} /></div>
    </div></section>
  )
}

const ASK: [string, string][] = [
  ['What is a black-box model?', 'A model with so many steps that nobody can follow one answer by hand. Boosted trees and neural networks are the usual examples. GlassBox trains a boosted tree model on your table and then opens it.'],
  ['What is SHAP?', 'A fair way to share one prediction between the features. Every feature gets a push up or down, and all pushes add up exactly to the answer. GlassBox computes it with its own code, which is tested against the shap library.'],
  ['Why also permutation importance?', 'It asks a different question: how much worse does the model get when one column is shuffled? When both methods agree, you can trust the order. When they disagree, two columns often carry the same information, and GlassBox shows you which ones.'],
  ['How is clarity measured?', 'As the average of three numbers from 0 to 100: how few things you look up, how much of the answer the explanation covers, and whether the order of the features stays the same on a new sample.'],
  ['Which files can I use?', 'CSV, Excel and Parquet, with one row per case and one column to predict. It can be yes or no, one class out of several, or a number. You need at least 200 rows.'],
  ['Where does my file go?', 'Nowhere. GlassBox runs on your own computer. You can delete a model, its file and your account at any time.'],
]

export default function Front() {
  const { user, theme, setTheme } = useSession(), guest = useGuest(), [open, setOpen] = useState(1), [kind, setKind] = useState<'scorecard' | 'curves' | 'tree' | 'linear'>('scorecard')
  const shown = useMemo(() => blackPlates(example, 'binary', 6), [])
  const start = <button type="button" className="btn big" onClick={() => void guest.start()} disabled={guest.busy}>Open your own model</button>
  const KINDS = { scorecard: ['Scorecard', 'Add up points from a short table. People can use it on paper, and you can change the points yourself.'], curves: ['Curves', 'One curve per feature. The answer is their sum, so nothing is hidden between features.'], tree: ['Decision tree', 'At most four questions, one after the other. Each piece of glass is a group of rows, and its colour is the answer.'], linear: ['Linear model', 'One weight per feature. The oldest readable model, and sometimes still the best.'] } as const
  return (
    <div className="front">
      <header className="lid"><Link to="/" className="name"><img src="/logo.svg" alt="" width="34" height="34" />GlassBox</Link><nav aria-label="Main"><a href="#try">Try it</a><a href="#models">Models</a><a href="#questions">Questions</a></nav>
        <div><button type="button" className="icon" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={theme === 'dark' ? 'Use light colours' : 'Use dark colours'}>{theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button>{user ? <Link className="btn dark" to="/app">Your models</Link> : <Link className="btn dark" to="/login">Sign in</Link>}</div></header>
      <section className="opening">
        <div className="opening-glass"><Glass plates={shown} open={open} dark={theme === 'dark'} labels shift={[0.26, 0.03]} zoom={0.8} label="One loan decision as a stack of glass plates" /></div>
        <div className="opening-text"><h1>See why your model says yes or no</h1><p>GlassBox opens a black-box model, shows what each feature did to an answer, and measures what a model people can read would cost you.</p><div className="row">{start}<Link className="btn ghost big" to="/app/case-study">See a real case</Link></div></div>
        <div className="opening-tool"><label><span>{open < 0.35 ? 'Closed: you only see the answer' : 'Open: you see every reason'}</span><input type="range" min={0} max={1} step={0.01} value={open} onChange={(e) => setOpen(Number(e.target.value))} aria-label="Open the box" /></label><p>A practice loan. The black box says <b>{say(example.black.said, 'binary')}</b> chance of default, and it was right.</p></div>
      </section>
      <dl className="facts wide"><div><dt>{num(Math.round(black.steps))} to {Math.round(best.steps)}</dt><dd>steps to follow one answer, on {num(bank.rows)} real bank complaints</dd></div><div><dt>{fix(-best.loss)}</dt><dd>{unitOf(bank.metric)} lost for it, out of {fix(black.score)}</dd></div><div><dt>{best.clarity} / 100</dt><dd>clarity of the scorecard. The black box reaches {black.clarity}</dd></div><div><dt>4</dt><dd>readable models trained next to every black box, ready to download</dd></div></dl>
      <Try />
      <Price />
      <section className="kinds" id="models"><div className="wide"><div className="kinds-head"><h2>Four models you can read from start to end</h2><div className="choice" role="group" aria-label="Kind of model">{(Object.keys(KINDS) as (keyof typeof KINDS)[]).map((k) => <button type="button" key={k} aria-pressed={k === kind} onClick={() => setKind(k)}>{KINDS[k][0]}</button>)}</div></div>
        <div className="sheet kinds-show"><p>{KINDS[kind][1]}</p>
          {kind === 'scorecard' && <><Card card={card} info={[]} most={6} /><small className="from">The scorecard for the bank complaints. A high total means money back is likely.</small></>}
          {kind === 'curves' && <><div className="curves">{loans.recipes.curves.features.slice(0, 6).map((s) => <figure key={s.name}><figcaption>{nice(s.name)}</figcaption><Curve s={s} info={loans.features.find((f) => f.name === s.name)!} /></figure>)}</div><small className="from">The practice loans. Red raises the chance of default, blue lowers it.</small></>}
          {kind === 'tree' && <><Layers tree={loans.recipes.tree} level={loans.level} task="binary" /><small className="from">The practice loans. Press a piece at the bottom to read its rule.</small></>}
          {kind === 'linear' && <><Linear r={loans.recipes.linear} /><small className="from">The practice loans, in log-odds.</small></>}
        </div></div></section>
      <section className="two-ways"><div className="wide"><div><h2>Two methods, one answer you can trust</h2><p>SHAP shares every prediction between the features. Permutation importance shuffles a column and counts the damage. GlassBox puts them next to each other.</p><p>In the bank complaints, shuffling the company name alone costs {fix(firm.lost)} {unitOf(bank.metric)}. But the payout rate of the company tells part of the same story, so the model can fall back on it. Shuffle both together, and {fix(firm.lost_with!)} is gone. That is the pale bar.</p></div><div className="sheet"><Wings looks={bank.looks} metric={bank.metric} most={8} /></div></div></section>
      <section className="path"><div className="wide"><h2>From a file to a model you can defend</h2><ol><li><b>Bring a table</b><p>Choose the column to predict. GlassBox leaves out row numbers, dates and free text for you.</p></li><li><b>The box is trained and opened</b><p>SHAP, permutation importance and pairs of features, all on rows the model never saw.</p></li><li><b>Compare the price</b><p>Four readable models, each with its loss, a 95% range and its clarity.</p></li><li><b>Take it with you</b><p>Download the model as one Python file without any packages, and print a report.</p></li></ol></div></section>
      <section className="for"><div className="wide"><h2>Made for answers that people will question</h2><div><p><b>Banks and lenders</b>“Why was I turned down?” needs a better reply than “the computer said so”.</p><p><b>Clinics</b>A score that fits on a card can be checked at the bedside. Hundreds of trees cannot.</p><p><b>Public offices</b>A rule that decides about people should be open to the people it decides about.</p><p><b>Students and teachers</b>See SHAP, permutation importance and the trade-off on a table you know.</p></div></div></section>
      <section className="asked" id="questions"><div className="wide"><h2>Questions</h2><div>{ASK.map(([q, a], i) => <details key={q} open={i === 0}><summary>{q}</summary><p>{a}</p></details>)}</div></div></section>
      <section className="last"><div className="wide"><h2>What is inside yours?</h2><p>Bring a file, or start with one of four ready tables. No account needed.</p>{start}</div></section>
      <footer className="foot"><div className="wide"><div><Link to="/" className="name"><img src="/logo.svg" alt="" width="30" height="30" />GlassBox</Link><p>Designed and built by Muhammad Saad Jadoon, AI student at the University of Haripur.</p></div><nav aria-label="Product"><b>Product</b><Link to="/app/new">New model</Link><Link to="/app/case-study">Case study</Link><Link to="/app/guide">Guide</Link></nav><nav aria-label="Author"><b>Author</b><a href="https://muhammadsaadjadoon.netlify.app">Portfolio</a><a href="https://github.com/muhammadsaadjadoon">GitHub</a><a href="https://www.linkedin.com/in/muhammad-saad-jadoon">LinkedIn</a></nav><nav aria-label="Account"><b>Account</b><Link to="/login">Sign in</Link><Link to="/register">Create account</Link></nav><p className="rights">© 2027 Muhammad Saad Jadoon. All rights reserved. This project is not open source.</p></div></footer>
    </div>
  )
}
