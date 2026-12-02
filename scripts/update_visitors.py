"""Export visitor counts by country from Google Analytics 4 to data/visitors.json.

Run by .github/workflows/update-visitors.yml. Needs:
  GA_PROPERTY_ID                   numeric GA4 property ID (not the G-XXXX measurement ID)
  GOOGLE_APPLICATION_CREDENTIALS   path to a service-account key with Viewer access to the property
  GA_START_DATE (optional)         first day to count, YYYY-MM-DD
"""
import datetime
import json
import os
import pathlib

from google.analytics.data_v1beta import BetaAnalyticsDataClient
from google.analytics.data_v1beta.types import (
    DateRange,
    Dimension,
    Metric,
    OrderBy,
    RunReportRequest,
)

OUT = pathlib.Path(__file__).resolve().parent.parent / "data" / "visitors.json"


def main() -> None:
    prop = "properties/" + os.environ["GA_PROPERTY_ID"].strip()
    start = (os.environ.get("GA_START_DATE") or "").strip() or "2015-08-14"  # earliest date GA4 accepts
    dates = [DateRange(start_date=start, end_date="today")]
    client = BetaAnalyticsDataClient()

    by_country = client.run_report(RunReportRequest(
        property=prop,
        date_ranges=dates,
        dimensions=[Dimension(name="countryId"), Dimension(name="country")],
        metrics=[Metric(name="totalUsers")],
        order_bys=[OrderBy(metric=OrderBy.MetricOrderBy(metric_name="totalUsers"), desc=True)],
        limit=400,
    ))
    overall = client.run_report(RunReportRequest(
        property=prop,
        date_ranges=dates,
        metrics=[Metric(name="totalUsers")],
    ))

    countries = []
    for row in by_country.rows:
        code = row.dimension_values[0].value.upper()
        visitors = int(row.metric_values[0].value)
        if len(code) == 2 and code.isalpha() and visitors > 0:  # drops "(not set)"
            countries.append({"code": code, "name": row.dimension_values[1].value, "visitors": visitors})

    total = int(overall.rows[0].metric_values[0].value) if overall.rows else sum(c["visitors"] for c in countries)

    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(json.dumps({
        "updated": datetime.date.today().isoformat(),
        "total": total,
        "countries": countries,
    }, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"Wrote {OUT}: {total} visitors from {len(countries)} countries")


if __name__ == "__main__":
    main()
