import type { Advice, Explained, FeatureInfo, Look, ModelRow, Recipes, SumRecipe, Task } from '../api'
import raw from './demo.json'

/** Real results, written by scripts/make_demo.py. They let the front page work before anything is uploaded. */
export const DEMO = raw as unknown as {
  bank: { models: ModelRow[]; advice: Advice; rows: number; metric: 'auc' | 'r2'; answer: string; looks: Look[] }
  card: SumRecipe
  loans: { features: FeatureInfo[]; models: ModelRow[]; recipes: Recipes; advice: Advice; task: Task; answer: string; target: string; rows: number; level: number; base: number }
  example: Explained
}
