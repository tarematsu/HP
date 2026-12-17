#!/usr/bin/env python3
"""Refresh hp/cloud/src/octopus_tariff.json from official sources.

Sources:
- Octopus Energy terms page (https://octopusenergy.co.jp/terms): links to
  monthly fuel-adjustment notice PDFs (YYYY-MM.pdf) and Green Octopus
  menu definition PDFs (greenoctopus-YYYY-MM-tokyo.pdf).
- Yonden renewable levy table (nationwide uniform rate set by METI).
- TEPCO government electricity/gas support page (low-voltage discount by
  meter month), applied only while Octopus' terms page carries a support
  discount notice.

Every parsed value is range-validated. Any failure leaves the existing
JSON (last-good) untouched and exits non-zero so the workflow run is
visible, without breaking the deployed tariff.
"""
import io
import json
import re
import sys
import urllib.request
from pathlib import Path

TERMS_URL = "https://octopusenergy.co.jp/terms"
LEVY_URL = "https://www.yonden.co.jp/customer/price/renewable.html"
SUBSIDY_URL = "https://www.tepco.co.jp/ep/private/fuelcost2/gekihenkanwa.html"
DATA_PATH = Path(__file__).resolve().parent.parent / "hp/cloud/src/octopus_tariff.json"
USER_AGENT = "HomePanel tariff updater (+https://github.com/tarematsu/HP)"


def fetch(url: str) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=30) as response:
        return response.read()


def pdf_text(data: bytes) -> str:
    from pypdf import PdfReader

    reader = PdfReader(io.BytesIO(data))
    return "\n".join(page.extract_text() or "" for page in reader.pages)


def compact(text: str) -> str:
    """Remove whitespace so spaced-out PDF glyphs become searchable."""
    table = {ord("０") + i: str(i) for i in range(10)}
    table.update({ord("，"): ",", ord("．"): ".", ord("／"): "/"})
    return re.sub(r"\s+", "", text.translate(table))


def parse_fuel_adjustment(text: str) -> float:
    match = re.search(r"東京電力エリア(-?\d+(?:\.\d+)?)円/kWh", compact(text))
    if not match:
        raise ValueError("Tokyo fuel adjustment not found")
    value = float(match.group(1))
    if not -20.0 <= value <= 40.0:
        raise ValueError(f"fuel adjustment out of range: {value}")
    return value


def parse_menu_definition(text: str, menu: str) -> dict:
    body = compact(text)
    effective = re.search(r"(\d{4})年(\d{1,2})月(\d{1,2})日実施", body)
    basic = re.search(r"契約電流30アンペア(\d+(?:\.\d+)?)円", body)
    if not basic:
        per10a = re.search(r"1キロボルトアンペアにつき(\d+(?:\.\d+)?)円", body)
        if per10a:
            basic_value = round(float(per10a.group(1)) * 3, 2)
        else:
            raise ValueError("basic charge not found")
    else:
        basic_value = float(basic.group(1))
    tiers = []
    for limit_pattern in (
        r"120キロワット時までの1キロワット時につき(\d+(?:\.\d+)?)円",
        r"120キロワット時をこえ300キロワット時までの1キロワット時につき(\d+(?:\.\d+)?)円",
        r"300キロワット時をこえる1キロワット時につき(\d+(?:\.\d+)?)円",
    ):
        match = re.search(limit_pattern, body)
        if not match:
            raise ValueError(f"tier rate not found: {limit_pattern}")
        tiers.append(float(match.group(1)))
    if not effective:
        raise ValueError("effective date not found")
    if not (0 < basic_value <= 300 and all(0 < t <= 200 for t in tiers)):
        raise ValueError(f"menu values out of range: {basic_value} {tiers}")
    year, month, day = (int(effective.group(i)) for i in (1, 2, 3))
    return {
        "name": f"グリーンオクトパス {menu}",
        "effectiveFrom": f"{year:04d}-{month:02d}-{day:02d}",
        "basicYenPerDay30A": basic_value,
        "tier1LimitKwh": 120,
        "tier2LimitKwh": 300,
        "tier1YenPerKwh": tiers[0],
        "tier2YenPerKwh": tiers[1],
        "tier3YenPerKwh": tiers[2],
    }


def parse_renewable_levy(html: str) -> dict:
    body = compact(re.sub(r"<[^>]+>", " ", html))
    result = {}
    for match in re.finditer(
        r"(\d{4})年度\(\d{4}年5月分から\d{4}年4月分\).{0,400}?上記以外1kWhにつき(\d+(?:\.\d+)?)",
        body,
    ):
        value = float(match.group(2))
        if 0 < value <= 20:
            result[match.group(1)] = value
    if not result:
        raise ValueError("renewable levy not found")
    return result


def parse_government_subsidy(html: str) -> dict:
    body = compact(re.sub(r"<[^>]+>", " ", html))
    result = {}
    # Sections like: 2026年12月使用(2027年1月検針)分 ... 低圧(従量制) ...
    # 1.0円/kWh ... ; ranges list two meter months sharing one rate.
    pattern = re.compile(
        r"(?:\d{4}年\d{1,2}月使用\()?(\d{4})年(\d{1,2})月検針\)?分"
        r"(?:、\d{4}年\d{1,2}月使用\((\d{4})年(\d{1,2})月検針\)分)?"
        r".{0,200}?低圧\(従量制\).{0,80}?(\d+(?:\.\d+)?)円/kWh"
    )
    for match in pattern.finditer(body):
        value = float(match.group(5))
        if not 0 < value <= 50:
            continue
        result[f"{int(match.group(1)):04d}-{int(match.group(2)):02d}"] = value
        if match.group(3):
            result[f"{int(match.group(3)):04d}-{int(match.group(4)):02d}"] = value
    if not result:
        raise ValueError("government subsidy not found")
    return result


def extract_links(html: str) -> list:
    return re.findall(r'href="([^"]+)"', html)


def main() -> int:
    data = json.loads(DATA_PATH.read_text(encoding="utf-8"))
    terms_html = fetch(TERMS_URL).decode("utf-8", "replace")
    links = extract_links(terms_html)

    # Monthly fuel adjustment notices: .../YYYY-MM.pdf
    fuel_links = {}
    for link in links:
        match = re.search(r"/(\d{4})-(\d{2})\.pdf(?:\?|$)", link)
        if match:
            fuel_links[f"{match.group(1)}-{match.group(2)}"] = link
    if not fuel_links:
        raise ValueError("no fuel adjustment PDF links on terms page")
    for month in sorted(fuel_links)[-4:]:
        value = parse_fuel_adjustment(pdf_text(fetch(fuel_links[month])))
        data["fuelAdjustmentByMonth"][month] = value
        print(f"fuel {month}: {value}")

    # Latest Green Octopus (Tokyo, non-L) menu definition.
    menu_links = {}
    for link in links:
        match = re.search(
            r"greenoctopus-(\d{4}-\d{2})-tokyo\.pdf(?:\?|$)", link, re.IGNORECASE
        )
        if match:
            menu_links[match.group(1)] = link
    if menu_links:
        menu = sorted(menu_links)[-1]
        plan = parse_menu_definition(pdf_text(fetch(menu_links[menu])), menu)
        plans = [p for p in data["plans"] if p["name"] != plan["name"]]
        plans.append(plan)
        plans.sort(key=lambda p: p["effectiveFrom"])
        data["plans"] = plans
        print(f"plan {plan['name']} effective {plan['effectiveFrom']}")
    else:
        print("warning: no Green Octopus Tokyo menu PDF found; keeping plans")

    levy = parse_renewable_levy(fetch(LEVY_URL).decode("utf-8", "replace"))
    data["renewableLevyByFiscalYear"].update(levy)
    print(f"levy: {levy}")

    if "電気・ガス料金負担軽減支援事業" in terms_html:
        subsidy = parse_government_subsidy(
            fetch(SUBSIDY_URL).decode("utf-8", "replace")
        )
        # Replace wholesale so expired support periods drop out.
        data["governmentSubsidyByMeterMonth"] = subsidy
        print(f"subsidy: {subsidy}")
    else:
        data["governmentSubsidyByMeterMonth"] = {}
        print("no Octopus support notice; subsidy cleared")

    # Keep the file bounded: last 18 fuel months.
    months = sorted(data["fuelAdjustmentByMonth"])[-18:]
    data["fuelAdjustmentByMonth"] = {
        month: data["fuelAdjustmentByMonth"][month] for month in months
    }
    rendered = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    if rendered == DATA_PATH.read_text(encoding="utf-8"):
        print("no change")
        return 0
    DATA_PATH.write_text(rendered, encoding="utf-8")
    print("updated", DATA_PATH)
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as error:  # keep last-good JSON, fail visibly
        print(f"tariff update failed, keeping last-good data: {error}", file=sys.stderr)
        sys.exit(1)
