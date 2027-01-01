import { Link } from 'react-router-dom'
import { Stack } from '../pieces/charts'
import { DEMO } from '../pieces/demo'

const WORDS: [string, string][] = [
  ['Black box', 'The accurate model: up to 250 small decision trees whose votes are added up.'],
  ['SHAP value', 'The push of one feature in one answer. All pushes together give exactly the answer.'],
  ['Permutation importance', 'How much the score drops when one column is shuffled, on rows the model never saw.'],
  ['AUC', 'For yes or no. Pick one yes and one no at random: how often does the yes get the higher answer? 0.5 is guessing, 1 is perfect.'],
  ['R²', 'For numbers. The share of the ups and downs that the model explains. 1 is perfect.'],
  ['Log-odds', 'Another way to write a chance, in which pushes can simply be added. 0 is 50%, +1 is about 73%, −1 about 27%.'],
  ['95% range', 'The test rows were drawn again 200 times. 95% of the results lie in this range. If a loss range contains 0, the loss could be chance.'],
  ['Calibration', 'Whether 30% really means 30 out of 100.'],
]
export default function Guide() {
  return (
    <article className="guide"><header><div><h1>Guide</h1><p>Ten minutes, and you can explain every number in GlassBox to someone else.</p></div><Stack main={DEMO.bank.looks.slice(0, 7).map((l) => [l.name, l.shap])} size={150} /></header>
      <section><h2>Your first model</h2><ol><li><b>Choose a table.</b> One row is one case: a customer, a day, a patient. Take a ready table if you only want to look.</li><li><b>Choose what to predict.</b> For more than two answers, say which one you care about.</li><li><b>Look through the columns.</b> Take out everything that is only known afterwards. A “date of payment” gives away who paid.</li><li><b>Open the box.</b> The verdict comes first, the details below.</li></ol><Link to="/app/new" className="btn">New model</Link></section>
      <section><h2>Reading the results</h2><div className="qa"><div><h3>When should I replace the black box?</h3><p>When a readable model stays within the loss you can accept. We suggest 0.01 AUC or 0.02 R². Move the slider to your own limit: in a hospital it may be zero, in a newsletter it hardly matters.</p></div><div><h3>SHAP and permutation importance disagree. Who is right?</h3><p>Both. SHAP asks what the model uses. Shuffling asks what it cannot do without. If two columns say the same, the model can lose either one, but not both. Look for the pale bar.</p></div><div><h3>A feature pushes the answer up. Is it the cause?</h3><p>No. Explanations show what the model does, not how the world works. Umbrellas predict rain, but they do not bring it.</p></div><div><h3>Why is the black box not at 100 for “exact”?</h3><p>One push per feature leaves out how pairs of features work together. “Exact” is the part that single pushes cover. Readable models have no such gap, because the explanation is the model.</p></div><div><h3>Can I change the scorecard?</h3><p>Yes. Type other points and see at once what it costs. This helps when a rule must not count something, or when an expert knows better than the data. The chances are fitted again to your points.</p></div><div><h3>Is a readable model fair?</h3><p>Not by itself. But you can see what it uses, and that is where every check for fairness starts.</p></div></div></section>
      <section><h2>Words</h2><dl>{WORDS.map(([w, t]) => <div key={w}><dt>{w}</dt><dd>{t}</dd></div>)}</dl></section>
      <section><h2>How it is calculated</h2><p>Up to 40,000 rows train the models and up to 15,000 other rows test them. SHAP values come from our own code for boosted trees and match the shap library to more than ten decimals. Importance is measured on up to 2,000 test rows, and every column is shuffled several times. Readable models learn from the real results, not from the black box. Curves are boosted trees that may use only one feature each. The scorecard keeps at most eight features with up to five groups and whole points. The tree has at most four questions.</p></section>
    </article>
  )
}
