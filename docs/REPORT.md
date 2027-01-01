# Model Explainability vs Performance Tradeoff: report

This report covers the case study that is built into GlassBox. The same steps run on any table a user uploads.

## 1. Problem

Given a black-box model with high accuracy: explain it with SHAP and permutation importance, replace it with an interpretable model, and measure the performance loss and the explainability gain.

**Data:** 150,000 real complaints to US banks, 11 features that are known when a complaint reaches the bank.

**Target:** does the customer get money back? 12% do.

**Split:** 40,000 rows to train, 15,000 other rows to test, chosen at random.

## 2. The black box

Gradient boosted trees, up to 250 trees with up to 31 leaves each. AUC **0.818** (95% range 0.810 to 0.825). To follow one answer by hand, a person would have to answer about 899 small questions.

## 3. SHAP and permutation importance

**SHAP** shares each prediction between the features. The values are exact for trees and are computed with the code in `engine/shapley.py`, which matches the `shap` library to more than ten decimals. The table shows the average size of the push in log-odds.

**Permutation importance** shuffles one column of the test rows and measures how much AUC is lost.

| Feature | SHAP | Rank | AUC lost when shuffled | Rank |
|---|---|---|---|---|
| `company_payout_rate` | 1.188 | 1 | 0.1123 | 1 |
| `company` | 0.814 | 2 | 0.0524 | 3 |
| `issue` | 0.702 | 3 | 0.1111 | 2 |
| `company_complaints_30d` | 0.154 | 4 | 0.0084 | 4 |
| `state` | 0.088 | 5 | −0.0016 | 11 |
| `company_late_rate` | 0.045 | 6 | −0.0004 | 9 |
| `days_to_route` | 0.035 | 7 | −0.0014 | 10 |
| `product` | 0.032 | 8 | 0.0007 | 5 |
| `older_customer` | 0.023 | 9 | 0.0004 | 7 |
| `submitted_via` | 0.019 | 10 | 0.0007 | 6 |
| `servicemember` | 0.007 | 11 | 0.0002 | 8 |

Both methods agree on the three features that matter. They also show a trap: shuffling `company` alone costs 0.052 and `company_payout_rate` alone 0.112, but both together cost **0.183**. The two columns carry part of the same information, so each can stand in for the other.

![SHAP and permutation importance side by side](screenshots/08-features.png)

*The screenshots show the loan example from the app.*

## 4. Interpretable replacements

| Model | How it is read |
|---|---|
| Curves | One curve per feature, the answer is their sum. Boosted trees in which each tree may use only one feature |
| Scorecard | 6 questions with whole points: `company_payout_rate`, `issue`, `company`, `product`, `company_complaints_30d`, `state` |
| Decision tree | At most four questions, one after the other |
| Linear model | One weight per feature, text in groups |

They all learn from the real results, not from the answers of the black box.

## 5. Performance loss

| Model | AUC | Change (95% range) | Look-ups per answer | Clarity |
|---|---|---|---|---|
| Black box | 0.818 |  | 899 | 61 |
| Curves | 0.817 | −0.001 (−0.003 to +0.003) | 10 | 87 |
| **Scorecard** | 0.813 | −0.005 (−0.008 to −0.001) | 6 | 90 |
| Decision tree | 0.801 | −0.017 (−0.022 to −0.012) | 4 | 86 |
| Linear model | 0.816 | −0.002 (−0.004 to +0.002) | 11 | 85 |

The range of a loss comes from 200 bootstrap samples of the test rows, the same ones for all models. If it contains 0, the loss could be chance.

## 6. Explainability gain

No official unit exists, so the project defines one and always shows its parts.

- **Short:** how few values you look up, on a log scale from the black box (0) to one look-up (100).
- **Exact:** the share of the answers that one push per feature covers. The black box loses points here because pairs of features work together.
- **Steady:** how similar the order of the features stays when everything is trained again on five new samples.

| Model | Short | Exact | Steady | Clarity |
|---|---|---|---|---|
| Black box | 0 | 86 | 96 | 61 |
| Curves | 66 | 100 | 95 | 87 |
| Scorecard | 74 | 100 | 95 | 90 |
| Decision tree | 80 | 100 | 79 | 86 |
| Linear model | 65 | 100 | 92 | 85 |

**The trade:** the scorecard gives up 0.005 AUC and gains 29 points of clarity. The number of steps falls from 899 to 6.

![One decision as a stack of plates](screenshots/09-decision.png)

## 7. What about the future?

The same study again, but tested on the newest quarter of the rows (2025-08-12 and later) instead of a random one:

| Model | AUC | Change (95% range) | Look-ups per answer | Clarity |
|---|---|---|---|---|
| Black box | 0.775 |  | 486 | 60 |
| **Curves** | 0.786 | +0.011 (+0.007 to +0.015) | 9 | 84 |
| Scorecard | 0.758 | −0.017 (−0.022 to −0.010) | 7 | 88 |
| Decision tree | 0.788 | +0.013 (+0.008 to +0.019) | 4 | 81 |
| Linear model | 0.798 | +0.023 (+0.018 to +0.028) | 11 | 83 |

Here the black box loses against three of the four readable models. A likely reason is that the fine details it learned are the first ones to get old. This was not tested further.

## 8. Other tables

| Table | Rows | Black box | Curves | Scorecard | Tree | Linear | Verdict |
|---|---|---|---|---|---|---|---|
| Loan defaults (invented) | 16,000 | 0.892 AUC | −0.011 | −0.013 | −0.010 | −0.044 | Use the decision tree |
| Breast tumours | 569 | 0.997 AUC | −0.001 | 0.000 | −0.029 | +0.003 | Use the scorecard |
| Bike rentals | 728 | 0.923 R² | −0.017 | −0.064 | −0.105 | −0.093 | Use the curves |

The loans were invented so that low savings are only dangerous together with high debt. Models that add up features must lose something there. The tree can follow such a rule and loses the least.

## 9. Do the explanations find the truth?

Invented tables with eight columns, of which three matter:

| Rows in the table | SHAP put the right three on top | Permutation importance did |
|---|---|---|
| 600 | 19 of 20 | 17 of 20 |
| 2,000 | 20 of 20 | 20 of 20 |
| 6,000 | 20 of 20 | 20 of 20 |

## 10. Limits

- The advice is chosen on the same test rows that the scores come from.
- “Clarity” is a definition, not a measurement with people.
- Explanations show how the model works, not why a bank pays.
- The black box has standard settings. A tuned one could be a little better.

## 11. Repeat it

```bash
cd backend
python -m glassbox.case_study.run     # a few minutes
python ../scripts/make_demo.py        # the numbers on the front page
```
