# Data

`complaints.parquet`: 150,000 real US banking complaints, January 2018 to October 2026.

**Source:** Consumer Financial Protection Bureau (CFPB), [Consumer Complaint Database](https://www.consumerfinance.gov/data-research/consumer-complaints/), file dated 31 December 2026.

It is a random sample of 1,298,803 complaints about cards, bank accounts, mortgages and money transfers. Only columns that are known when a complaint reaches the bank are kept. The company columns look back in time from each complaint. `scripts/prepare_data.py` creates this file from the full BankPulse dataset.

## Samples in the app

| File | What it is |
|---|---|
| `data/complaints.parquet` | The table above |
| `backend/samples/loans.csv` | 16,000 invented loans with a known rule, see `scripts/make_samples.py`. Low savings are only dangerous together with high debt, so a model that just adds up features must lose something |
| `backend/samples/tumours.csv` | [Breast Cancer Wisconsin (Diagnostic)](https://archive.ics.uci.edu/dataset/17/breast+cancer+wisconsin+diagnostic) by W. Wolberg, O. Mangasarian, N. Street and W. Street, CC BY 4.0. Not for medical use |
| `backend/samples/bikes.csv` | Daily bike rentals in Washington, D.C., 2011 and 2012. From the [Bike Sharing dataset](https://archive.ics.uci.edu/dataset/275/bike+sharing+dataset) by H. Fanaee-T and J. Gama, CC BY 4.0, in the cleaned version of the book "Interpretable Machine Learning" |

## Limits

- Complaints are not a random sample of bank customers.
- What customers write is not verified.
- A customer usually complains because something went wrong, so nothing here describes a normal day at a bank.
