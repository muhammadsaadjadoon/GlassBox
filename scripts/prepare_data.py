"""Create data/complaints.parquet from the full BankPulse dataset.

Keeps every row and only the columns that are known when a complaint reaches the bank.
Usage: python scripts/prepare_data.py path/to/bankpulse_dataset/data/complaints.parquet
"""

import sys
from pathlib import Path

import pandas as pd

NAMES = {
    "date_received": "date_received",
    "product_group": "product",
    "issue": "issue",
    "company": "company",
    "submitted_via": "submitted_via",
    "state": "state",
    "days_to_route": "days_to_route",
    "company_complaints_30d": "company_complaints_30d",
    "company_hist_untimely_rate": "company_late_rate",
    "company_hist_relief_rate": "company_payout_rate",
    "is_older_american": "older_customer",
    "is_servicemember": "servicemember",
    "target_monetary_relief": "got_money_back",
}

if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    out = Path(__file__).resolve().parents[1] / "data" / "complaints.parquet"
    d = pd.read_parquet(sys.argv[1])[list(NAMES)].rename(columns=NAMES)
    for c in ("older_customer", "servicemember", "got_money_back"):
        d[c] = d[c].astype(int).map({1: "Yes", 0: "No"}).astype("category")
    d.to_parquet(out, compression="zstd", index=False)
    print(f"{len(d):,} rows, {d.shape[1]} columns, {out.stat().st_size / 1e6:.1f} MB")
