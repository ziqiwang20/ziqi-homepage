"""Export visitor counts by country and city from Google Analytics 4 to data/visitors.json.

Run by .github/workflows/update-visitors.yml. Needs:
  GA_PROPERTY_ID                   numeric GA4 property ID (not the G-XXXX measurement ID)
  GOOGLE_APPLICATION_CREDENTIALS   path to a service-account key with Viewer access to the property
  GA_START_DATE (optional)         first day to count, YYYY-MM-DD
  GEONAMES_CACHE (optional)        folder to keep the downloaded GeoNames city list in

GA4 reports a city for each visitor (it never exposes IP addresses). City names are turned into
coordinates with the GeoNames "cities1000" list (CC BY 4.0, https://www.geonames.org/).
For privacy, cities with fewer than MIN_CITY visitors are not published by name: they are pooled
with the country, as are cities GA cannot resolve or that are not in the list. The page shows
pooled visitors at the country's centre.
"""
import collections
import datetime
import io
import json
import os
import pathlib
import urllib.request
import zipfile

OUT = pathlib.Path(__file__).resolve().parent.parent / "data" / "visitors.json"
GEONAMES_URL = "https://download.geonames.org/export/dump/cities1000.zip"
NOT_SET = {"", "(not set)"}
MIN_CITY = 3


def is_country_code(code: str) -> bool:
    return len(code) == 2 and code.isalpha()


def geonames_rows():
    """Yield the tab-separated rows of the GeoNames cities1000 list, downloading it if needed."""
    cache = pathlib.Path(os.environ.get("GEONAMES_CACHE") or pathlib.Path.home() / ".cache" / "geonames")
    path = cache / "cities1000.zip"
    if not path.exists():
        cache.mkdir(parents=True, exist_ok=True)
        with urllib.request.urlopen(GEONAMES_URL, timeout=120) as r:
            data = r.read()
        path.write_bytes(data)
    with zipfile.ZipFile(path) as z:
        with z.open("cities1000.txt") as f:
            for line in io.TextIOWrapper(f, encoding="utf-8"):
                yield line.rstrip("\n").split("\t")


def locate(wanted):
    """Map {(country code, lower-case city name)} to (lat, lon).

    A main or ASCII name match beats an alternate-name match; ties go to the larger population."""
    best = {}
    for row in geonames_rows():
        if len(row) < 15:
            continue
        cc = row[8].upper()
        names = {row[1].lower(), row[2].lower()}
        for name in names | {a.lower() for a in row[3].split(",") if a}:
            key = (cc, name)
            if key not in wanted:
                continue
            try:
                score = (name in names, int(row[14] or 0))
                ll = (round(float(row[4]), 2), round(float(row[5]), 2))
            except ValueError:
                continue
            if key not in best or score > best[key][0]:
                best[key] = (score, ll)
    return {k: v[1] for k, v in best.items()}


def build_places(cities, coords):
    """cities: Counter{(code, city)}. Returns places, biggest first.

    Named, located cities with at least MIN_CITY visitors get lat/lon; the rest of each
    country is pooled into one entry with an empty city name and no coordinates."""
    places, pooled = [], collections.Counter()
    for (code, city), visitors in cities.most_common():
        ll = coords.get((code, city.lower())) if city else None
        if ll and visitors >= MIN_CITY:
            places.append({"code": code, "city": city, "visitors": visitors, "lat": ll[0], "lon": ll[1]})
        else:
            pooled[code] += visitors
    places += [{"code": code, "city": "", "visitors": v} for code, v in pooled.items()]
    return sorted(places, key=lambda p: -p["visitors"])


def main() -> None:
    from google.analytics.data_v1beta import BetaAnalyticsDataClient
    from google.analytics.data_v1beta.types import DateRange, Dimension, Metric, OrderBy, RunReportRequest

    prop = "properties/" + os.environ["GA_PROPERTY_ID"].strip()
    start = (os.environ.get("GA_START_DATE") or "").strip() or "2015-08-14"  # earliest date GA4 accepts
    dates = [DateRange(start_date=start, end_date="today")]
    users = [Metric(name="totalUsers")]
    by_users = [OrderBy(metric=OrderBy.MetricOrderBy(metric_name="totalUsers"), desc=True)]
    client = BetaAnalyticsDataClient()

    by_country = client.run_report(RunReportRequest(
        property=prop, date_ranges=dates, metrics=users, order_bys=by_users, limit=400,
        dimensions=[Dimension(name="countryId"), Dimension(name="country")],
    ))
    by_city = client.run_report(RunReportRequest(
        property=prop, date_ranges=dates, metrics=users, order_bys=by_users, limit=5000,
        dimensions=[Dimension(name="countryId"), Dimension(name="city")],
    ))
    overall = client.run_report(RunReportRequest(property=prop, date_ranges=dates, metrics=users))

    countries = []
    for row in by_country.rows:
        code = row.dimension_values[0].value.upper()
        visitors = int(row.metric_values[0].value)
        if is_country_code(code) and visitors > 0:  # drops "(not set)"
            countries.append({"code": code, "name": row.dimension_values[1].value, "visitors": visitors})

    cities = collections.Counter()
    for row in by_city.rows:
        code = row.dimension_values[0].value.upper()
        city = row.dimension_values[1].value.strip()
        visitors = int(row.metric_values[0].value)
        if is_country_code(code) and visitors > 0:
            cities[(code, "" if city in NOT_SET else city)] += visitors

    try:
        coords = locate({(code, city.lower()) for code, city in cities if city})
    except Exception as e:  # keep the update going if GeoNames is unreachable
        print(f"::warning::City lookup skipped: {e}")
        coords = {}
    places = build_places(cities, coords)

    total = int(overall.rows[0].metric_values[0].value) if overall.rows else sum(c["visitors"] for c in countries)
    located = sum(1 for p in places if "lat" in p)

    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(json.dumps({
        "updated": datetime.date.today().isoformat(),
        "total": total,
        "countries": countries,
        "places": places,
        "credits": "City locations: GeoNames (CC BY 4.0)",
    }, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"Wrote {OUT}: {total} visitors from {len(countries)} countries, {located} cities shown")


if __name__ == "__main__":
    main()
