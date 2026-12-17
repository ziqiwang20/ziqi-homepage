"""Export visitor counts by country, state/province and city from Google Analytics 4 to data/visitors.json.

Run by .github/workflows/update-visitors.yml. Needs:
  GA_PROPERTY_ID                   numeric GA4 property ID (not the G-XXXX measurement ID)
  GOOGLE_APPLICATION_CREDENTIALS   path to a service-account key with Viewer access to the property
  GA_START_DATE (optional)         first day to count, YYYY-MM-DD
  GEONAMES_CACHE (optional)        folder to keep the downloaded GeoNames city list in

GA4 reports a region (state/province) and city for each visitor (it never exposes IP addresses).
Names are turned into coordinates with the GeoNames "cities1000" and "admin1" lists
(CC BY 4.0, https://www.geonames.org/).

Each visitor is placed as precisely as privacy allows:
  1. at their city, if that city has at least MIN_CITY visitors;
  2. otherwise at their state/province (shown at its largest city, so the dot lands on land).
     If a city of the same state is already shown, they are added to that city's dot instead;
  3. otherwise (no usable region) they are pooled with the country, which the page adds to the
     country's biggest dot, or shows at the country's centre.
Published entries carry no city or region names for places below MIN_CITY.
"""
import collections
import datetime
import io
import json
import unicodedata
import os
import pathlib
import urllib.request
import zipfile

OUT = pathlib.Path(__file__).resolve().parent.parent / "data" / "visitors.json"
GEONAMES_URL = "https://download.geonames.org/export/dump/cities1000.zip"
ADMIN1_URL = "https://download.geonames.org/export/dump/admin1CodesASCII.txt"
NOT_SET = {"", "(not set)"}
MIN_CITY = 3


def is_country_code(code: str) -> bool:
    return len(code) == 2 and code.isalpha()


def fold(name: str) -> str:
    """Lower-case and strip accents, so "Île-de-France" matches "Ile-de-France"."""
    name = unicodedata.normalize("NFKD", name.strip().lower())
    return "".join(ch for ch in name if not unicodedata.combining(ch))


def cached(url: str, filename: str) -> pathlib.Path:
    cache = pathlib.Path(os.environ.get("GEONAMES_CACHE") or pathlib.Path.home() / ".cache" / "geonames")
    path = cache / filename
    if not path.exists():
        cache.mkdir(parents=True, exist_ok=True)
        with urllib.request.urlopen(url, timeout=120) as r:
            data = r.read()
        path.write_bytes(data)
    return path


def geonames_rows():
    """Yield the tab-separated rows of the GeoNames cities1000 list, downloading it if needed."""
    with zipfile.ZipFile(cached(GEONAMES_URL, "cities1000.zip")) as z:
        with z.open("cities1000.txt") as f:
            for line in io.TextIOWrapper(f, encoding="utf-8"):
                yield line.rstrip("\n").split("\t")


REGION_AFFIXES = ("state of ", "province of ", "region of ", " state", " province", " county",
                  " region", " metropolitan region", " prefecture", " governorate", " oblast",
                  " department", " district", " municipality", " city")


def region_variants(name: str):
    """GA and GeoNames spell regions differently ("State of Sao Paulo" vs "Sao Paulo")."""
    name = fold(name)
    out = [name]
    for affix in REGION_AFFIXES:
        if affix.startswith(" ") and name.endswith(affix):
            out.append(name[: -len(affix)])
        elif not affix.startswith(" ") and name.startswith(affix):
            out.append(name[len(affix):])
    return out


def admin1_codes(wanted_regions):
    """Map {(country code, folded GA region name)} to a GeoNames admin1 code ("07" for AU Victoria)."""
    names = {}
    for line in cached(ADMIN1_URL, "admin1CodesASCII.txt").read_text(encoding="utf-8").splitlines():
        parts = line.split("\t")
        if len(parts) < 3 or "." not in parts[0]:
            continue
        cc, code = parts[0].split(".", 1)
        for name in (parts[1], parts[2]):
            for v in region_variants(name):
                names.setdefault((cc.upper(), v), code)
    out = {}
    for cc, region in wanted_regions:
        for v in region_variants(region):
            if (cc, v) in names:
                out[(cc, region)] = names[(cc, v)]
                break
    return out


def locate(wanted_cities, wanted_regions):
    """Find coordinates for {(cc, folded city)} and {(cc, folded region)}.

    Returns (city -> lat/lon, city -> region lat/lon, region -> lat/lon).
    Cities: a main or ASCII name match beats an alternate-name match; ties go to the larger
    population. A region is shown at its most populous city, so its dot always lands on land.
    Each city also gets its own region's point, used when GA's region name is missing or unknown."""
    admin = admin1_codes(wanted_regions)
    biggest = {}   # (cc, admin1) -> (population, lat/lon)
    best = {}      # (cc, folded name) -> (score, lat/lon, admin1)
    for row in geonames_rows():
        if len(row) < 15:
            continue
        cc = row[8].upper()
        try:
            pop = int(row[14] or 0)
            ll = (round(float(row[4]), 2), round(float(row[5]), 2))
        except ValueError:
            continue
        akey = (cc, row[10])
        if akey not in biggest or pop > biggest[akey][0]:
            biggest[akey] = (pop, ll)
        names = {fold(row[1]), fold(row[2])}
        for name in names | {fold(a) for a in row[3].split(",") if a}:
            key = (cc, name)
            if key not in wanted_cities and key not in wanted_regions:
                continue
            score = (name in names, pop)
            if key not in best or score > best[key][0]:
                best[key] = (score, ll, row[10])
    cities = {k: best[k][1] for k in wanted_cities if k in best}
    city_region = {k: biggest[(k[0], best[k][2])][1] for k in wanted_cities
                   if k in best and (k[0], best[k][2]) in biggest}
    regions = {}
    for key in wanted_regions:
        if key in admin and (key[0], admin[key]) in biggest:
            regions[key] = biggest[(key[0], admin[key])][1]
        elif key in best:  # e.g. a city-state reported as its own region
            regions[key] = best[key][1]
    return cities, city_region, regions


def build_places(rows, city_ll, city_region_ll, region_ll):
    """rows: Counter{(code, region, city)}. Returns places, biggest first.

    Cities with at least MIN_CITY visitors get their own named entry. Everyone else is placed at
    their state/province (from GA's region name, else from their city's region): added to a shown
    city in the same region if there is one, otherwise as an unnamed entry at the region's point.
    Visitors with no locatable region are pooled per country (no name, no coordinates)."""
    per_city = collections.Counter()
    for (code, region, city), n in rows.items():
        if city:
            per_city[(code, city)] += n

    def region_point(code, region, city):
        return (region_ll.get((code, fold(region))) if region else None) or \
               (city_region_ll.get((code, fold(city))) if city else None)

    shown = {}
    for (code, city), n in per_city.items():
        ll = city_ll.get((code, fold(city)))
        if ll and n >= MIN_CITY:
            shown[(code, city)] = {"code": code, "city": city, "visitors": 0, "lat": ll[0], "lon": ll[1],
                                   "_regions": set()}
    by_point = collections.Counter()
    pooled = collections.Counter()
    for (code, region, city), n in rows.items():
        point = region_point(code, region, city)
        if (code, city) in shown:
            shown[(code, city)]["visitors"] += n
            if point:
                shown[(code, city)]["_regions"].add(point)
        elif point:
            by_point[(code, point)] += n
        else:
            pooled[code] += n
    places = list(shown.values())
    for (code, point), n in by_point.items():
        home = [p for p in places if p["code"] == code and point in p.get("_regions", ())]
        if home:
            max(home, key=lambda p: p["visitors"])["visitors"] += n
        else:
            places.append({"code": code, "city": "", "visitors": n, "lat": point[0], "lon": point[1]})
    for p in places:
        p.pop("_regions", None)
    places += [{"code": code, "city": "", "visitors": n} for code, n in pooled.items()]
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
    by_place = client.run_report(RunReportRequest(
        property=prop, date_ranges=dates, metrics=users, order_bys=by_users, limit=10000,
        dimensions=[Dimension(name="countryId"), Dimension(name="region"), Dimension(name="city")],
    ))
    overall = client.run_report(RunReportRequest(property=prop, date_ranges=dates, metrics=users))

    countries = []
    for row in by_country.rows:
        code = row.dimension_values[0].value.upper()
        visitors = int(row.metric_values[0].value)
        if is_country_code(code) and visitors > 0:  # drops "(not set)"
            countries.append({"code": code, "name": row.dimension_values[1].value, "visitors": visitors})

    rows = collections.Counter()
    for row in by_place.rows:
        code = row.dimension_values[0].value.upper()
        region = row.dimension_values[1].value.strip()
        city = row.dimension_values[2].value.strip()
        visitors = int(row.metric_values[0].value)
        if is_country_code(code) and visitors > 0:
            rows[(code, "" if region in NOT_SET else region, "" if city in NOT_SET else city)] += visitors

    try:
        city_ll, city_region_ll, region_ll = locate({(c, fold(city)) for c, _, city in rows if city},
                                                    {(c, fold(region)) for c, region, _ in rows if region})
    except Exception as e:  # keep the update going if GeoNames is unreachable
        print(f"::warning::Location lookup skipped: {e}")
        city_ll, city_region_ll, region_ll = {}, {}, {}
    places = build_places(rows, city_ll, city_region_ll, region_ll)

    total = int(overall.rows[0].metric_values[0].value) if overall.rows else sum(c["visitors"] for c in countries)
    located = sum(1 for p in places if "lat" in p)
    named = sum(1 for p in places if p["city"])

    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(json.dumps({
        "updated": datetime.date.today().isoformat(),
        "total": total,
        "countries": countries,
        "places": places,
        "credits": "Locations: GeoNames (CC BY 4.0)",
    }, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"Wrote {OUT}: {total} visitors from {len(countries)} countries, {located} dots ({named} cities, {located - named} states/provinces)")


if __name__ == "__main__":
    main()
