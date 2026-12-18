import pandas as pd

from flutracker import analysis, emailer


def rows(country, file, values, **extra):
    return [
        {"file": file, "countryname": country, "yearweek": yw, "value": v, **extra}
        for yw, v in values.items()
    ]


def season_values(start, base):
    """A simple season: `base` at every week from W40 to W39."""
    return {analysis.yw_str(y, w): base for y, w in analysis.season_weeks(start)}


def make_raw():
    lab = dict(pathogen="Influenza", pathogentype="Influenza", pathogensubtype="total", age="total", survtype="non-sentinel")
    covid = dict(pathogen="SARS-CoV-2", pathogentype="SARS-CoV-2", pathogensubtype="SARS-CoV-2", age="total", survtype="non-sentinel")
    data = []
    for start, base in [(2022, 10), (2023, 20), (2024, 30)]:
        data += rows("Norway", "nonSentinelTestsDetections", season_values(start, base), indicator="detections", **lab)
        data += rows("Norway", "nonSentinelTestsDetections", season_values(start, 100), indicator="tests", **lab)
        data += rows("Norway", "nonSentinelTestsDetections", season_values(start, base * 10), indicator="detections", **covid)
        data += rows("Sweden", "nonSentinelSeverity", season_values(start, base), pathogen="Influenza",
                     pathogentype="Influenza", indicator="hospitaladmissions", age="total", survtype="non-sentinel")
    current = {"2025-W40": 40, "2025-W41": 50}
    data += rows("Norway", "nonSentinelTestsDetections", current, indicator="detections", **lab)
    data += rows("Norway", "nonSentinelTestsDetections", {k: 100 for k in current}, indicator="tests", **lab)
    data += rows("Norway", "nonSentinelTestsDetections", {k: 100 for k in current}, indicator="detections", **covid)
    data += rows("Sweden", "nonSentinelSeverity", {"2025-W41": 15}, pathogen="Influenza",
                 pathogentype="Influenza", indicator="hospitaladmissions", age="total", survtype="non-sentinel")
    data += rows("Norway", "activityFluTypeSubtype", {"2025-W41": 7}, pathogen="Influenza",
                 pathogentype="Influenza A", pathogensubtype="A(H3)", indicator="detections", age="total", survtype="non-sentinel")
    return pd.DataFrame(data)


def test_season_helpers():
    assert analysis.season_start(2026, 39) == 2025
    assert analysis.season_start(2026, 40) == 2026
    assert analysis.season_label(2026) == "2026/27"
    weeks = analysis.season_weeks(2026)  # 2026 has ISO week 53
    assert weeks[0] == (2026, 40) and (2026, 53) in weeks and weeks[-1] == (2027, 39)


def test_week_53_compares_with_week_52():
    s = pd.Series({"2025-W52": 5.0})
    aligned = analysis.align_season(s, 2025, analysis.season_weeks(2026))
    assert aligned[analysis.season_weeks(2026).index((2026, 53))] == 5.0


def test_historical_comparison():
    result = analysis.analyse(make_raw())
    s = result["summary"]["NO"]["flu_cases"]
    assert result["latest_week"] == "2025-W41"
    assert s["value"] == 50 and s["prev"] == 40 and s["wow_pct"] == 25.0
    assert s["hist_mean"] == 20 and s["hist_min"] == 10 and s["hist_max"] == 30
    assert s["position"] == "over" and "index" not in s
    assert s["season_to_date"] == 90 and s["season_to_date_mean"] == 40
    assert s["intensity"] == "Very high" and s["intensity_pct"] == 250  # 50 against a mean season peak of 20
    assert result["summary"]["NO"]["flu_positivity"]["value"] == 50.0
    assert result["subtypes"]["NO"]["season"]["A(H3N2)"] == 7


def test_covid_and_hospital_indicators():
    result = analysis.analyse(make_raw())
    cov = result["summary"]["NO"]["covid_cases"]
    assert cov["value"] == 100 and cov["hist_mean"] == 200 and cov["intensity_pct"] == 50
    hosp = result["summary"]["SE"]["flu_hospital"]
    assert hosp["value"] == 15 and hosp["intensity"] == "High"  # 15 / mean peak 20 = 75%
    assert any("COVID-19" in f for f in result["findings"])
    assert any("hospital admissions with influenza" in f for f in result["findings"])


def test_excel_workbook(tmp_path):
    from openpyxl import load_workbook
    from flutracker import excel

    path = excel.build(analysis.analyse(make_raw()), tmp_path / "out.xlsx")
    wb = load_workbook(path)
    assert wb.sheetnames == [s for s in excel.SHEET_ORDER if s != "Leading markets"]  # only with FluNet data
    ws = wb["Overview"]
    formulas = [c.value for row in ws.iter_rows() for c in row if isinstance(c.value, str) and c.value.startswith("=")]
    assert any('"Above hist. max"' in f for f in formulas) and any("IF(G" in f and "/N" in f for f in formulas)
    assert "Index" not in [c.value for row in ws.iter_rows() for c in row]
    assert ws["B2"].font.name == "Georgia"


def test_email_is_ascii_and_outlook_safe():
    html = emailer.render(analysis.analyse(make_raw()))
    assert html.isascii()
    assert "Respiratory virus update" in html
    assert "<div" not in html and "<style" not in html
    assert "v:roundrect" in html


def test_sales_sheets_and_import(tmp_path):
    from openpyxl import load_workbook
    from flutracker import excel, sales

    csv = tmp_path / "my_sales.csv"
    csv.write_text("country,week,sales\nNorway,2025-W40,1200\nSE,2025-W41,800\nDanmark,2025-W41,\nSuomi,2025-W41,300\n")
    rows = sales.read_sales(csv)
    assert rows == {("week", "2025-W40", "NO"): 1200.0, ("week", "2025-W41", "SE"): 800.0,
                    ("week", "2025-W41", "FI"): 300.0}

    path = excel.build(analysis.analyse(make_raw()), tmp_path / "out.xlsx", rows)
    wb = load_workbook(path)
    inp = wb["Sales input (weekly)"]
    found = {inp.cell(r, 2).value: (inp.cell(r, 4).value, inp.cell(r, 5).value) for r in range(sales.HR + 1, inp.max_row + 1)}
    assert found["2025-W40"] == (1200.0, None) and found["2025-W41"] == (None, 800.0)
    fit = wb["Sales vs flu (weekly)"]
    assert fit["D12"].value.startswith('=IF(D11<3,"",CORREL(')
    assert fit["D18"].value.startswith("=IF(COUNT(")  # forecast sum
    corr = wb["Correlation (monthly)"]
    assert any(isinstance(c.value, str) and "CORREL(" in c.value for row in corr.iter_rows() for c in row)


def test_month_assignment_uses_thursday():
    from flutracker import sales

    assert sales.month_of_week(2026, 1) == (2026, 1)   # Thu 1 Jan 2026
    assert sales.month_of_week(2025, 40) == (2025, 10)  # Thu 2 Oct 2025
    assert (2026, 1) in sales._weeks_in_month(2026, 1) and (2025, 53) not in sales._weeks_in_month(2026, 1)


def test_rsv_indicators():
    raw = make_raw()
    rsv = dict(pathogen="RSV", pathogentype="RSV", pathogensubtype="RSV", age="total", survtype="non-sentinel")
    data = []
    for start, base in [(2022, 10), (2023, 20), (2024, 30)]:
        data += rows("Norway", "nonSentinelTestsDetections", season_values(start, base), indicator="detections", **rsv)
        data += rows("Norway", "nonSentinelTestsDetections", season_values(start, 100), indicator="tests", **rsv)
    current = {"2025-W40": 10, "2025-W41": 40}
    data += rows("Norway", "nonSentinelTestsDetections", current, indicator="detections", **rsv)
    data += rows("Norway", "nonSentinelTestsDetections", {k: 200 for k in current}, indicator="tests", **rsv)
    result = analysis.analyse(pd.concat([raw, pd.DataFrame(data)], ignore_index=True))
    no = result["summary"]["NO"]
    assert no["rsv_cases"]["value"] == 40 and no["rsv_cases"]["intensity"] == "Very high"
    assert no["rsv_positivity"]["value"] == 20.0
    assert "flu_a_cases" not in result["indicators"]
    assert any(f.startswith("RSV cases this week") for f in result["findings"])
    assert "RSV" in emailer.render(result)


def test_intensity_against_average_peak():
    result = analysis.analyse(make_raw())
    s = result["summary"]["NO"]["flu_cases"]
    # Peaks 10, 20 and 30 average 20; 50 / 20 = 250% of the average peak.
    assert s["peak_mean"] == 20 and s["intensity"] == "Very high"


def test_recent_weeks_per_country_and_nordic():
    raw = make_raw()
    extra = rows("Sweden", "nonSentinelTestsDetections", {"2025-W41": 5}, indicator="detections", pathogen="SARS-CoV-2",
                 pathogentype="SARS-CoV-2", pathogensubtype="SARS-CoV-2", age="total", survtype="non-sentinel")
    result = analysis.analyse(pd.concat([raw, pd.DataFrame(extra)], ignore_index=True))
    recent = result["recent"]
    assert len(recent["weeks"]) == 52 and recent["weeks"][-1] == "2025-W41" and recent["weeks"][0] == "2024-W42"
    assert recent["countries"]["NO"]["covid_cases"][-1] == 100
    # Sweden reports only W41, so the Nordic sum exists for W41 and is left empty the week before.
    assert recent["nordic"]["covid_cases"][-1] == 105 and recent["nordic"]["covid_cases"][-2] is None


def test_email_is_executive_summary():
    result = analysis.analyse(make_raw())
    # Norway only reports here, so there is no Nordic total and no headline from it.
    assert result["headline"] == [] and "flu_cases" not in result["nordic"]
    html = emailer.render(result)
    assert "THIS WEEK IN THE NORDICS" in html and "BY COUNTRY" in html and "HOW TO READ INTENSITY" in html
    assert "text-transform" not in html  # real capitals survive copy-paste into Outlook
    assert "40&ndash;70%" in html and "mso-hide:all" in html  # intensity scale and inbox preview text
    assert emailer.chart_url(result) in html  # the year-by-year chart
    assert "idx" not in html and "index" not in html.lower()
    assert "Season to date" not in html and "Hospital admissions" not in html


def test_nordic_and_yearly(tmp_path):
    from flutracker import charts

    raw = make_raw()
    extra = []
    for country in ("Sweden", "Denmark", "Finland"):
        extra += rows(country, "nonSentinelTestsDetections", {"2024-W02": 3, "2025-W41": 5}, indicator="detections",
                      pathogen="Influenza", pathogentype="Influenza", pathogensubtype="total", age="total", survtype="non-sentinel")
    result = analysis.analyse(pd.concat([raw, pd.DataFrame(extra)], ignore_index=True))
    nordic = result["nordic"]["flu_cases"]
    assert nordic["value"] == 65 and nordic["week"] == "2025-W41"  # 50 + 5 + 5 + 5
    year = result["yearly"]["areas"]["ALL"]["flu_cases"]
    assert year["2024"][1] == 29 and year["2024"][0] is None  # W02: 20 + 3 + 3 + 3; W01 not reported by all
    assert result["yearly"]["areas"]["NO"]["flu_cases"]["2025"][40] == 50
    assert result["summary"]["FI"]["flu_cases"]["value"] == 5 and result["countries"]["FI"]["name"] == "Finland"
    assert charts.year_chart(result, tmp_path / "c.png").stat().st_size > 10_000


def flunet_records(country, peak_week, last=(2026, 42)):
    """FluNet-style rows: a sentinel and a non-sentinel row per week, positivity peaking at `peak_week`."""
    out = []
    for year in range(2017, last[0] + 1):
        for week in range(1, 53):
            if (year, week) > last:
                break
            d = min(abs(week - peak_week), 52 - abs(week - peak_week))
            positivity = 0.5 if year in (2020, 2021) else 2 + (20 + year % 3 * 5) * max(0, 1 - d / 8)
            for source in ("SENTINEL", "NONSENTINEL"):
                pos = round(500 * positivity / 100)
                out.append({"COUNTRY_CODE": country, "ISO_YEAR": year, "ISO_WEEK": week, "ORIGIN_SOURCE": source,
                            "SPEC_PROCESSED_NB": 500, "INF_ALL": pos, "INF_A": pos, "INF_B": 0,
                            "AH3": round(pos * 0.7), "AH1N12009": round(pos * 0.2)})
    return out


def test_leading_markets(tmp_path):
    from flutracker import leading

    result = analysis.analyse(make_raw())
    assert leading.tidy([], "AU").empty
    au = leading.tidy(flunet_records("AUS", 30), "AU")
    assert au.loc[au["yearweek"] == "2024-W30", "tests"].item() == 1000  # sentinel + non-sentinel summed
    flunet = pd.concat([au, leading.tidy(flunet_records("JPN", 2, last=(2025, 41)), "JP")])
    leading.add_to(result, flunet)
    lead = result["leading"]

    s = lead["markets"]["AU"]["summary"]
    assert s["season"] == "2026" and s["peak_week"] == 30
    assert s["status"] == "Over"
    assert "2020" not in s["peaks"] and "2021" not in s["peaks"]
    assert s["mix"]["dominant"]["virus"] == "A(H3N2)"
    assert s["intensity"] in ("Medium", "High", "Very high")

    jp = lead["markets"]["JP"]["summary"]
    assert jp["season"] == result["season"] and jp["onset_week"] is None
    assert jp["usual_onset_week"] in (46, 47, 48, 49, 50, 51, 52, 1)
    assert any(p.startswith("Australia's 2026 flu season peaked") for p in lead["points"])

    html = emailer.render(result)
    assert "Ahead of the Nordics" not in html and "FluNet" not in html and html.isascii()  # Nordics only
    from flutracker import excel
    from openpyxl import load_workbook
    excel.build(result, tmp_path / "w.xlsx")
    assert "Leading markets" in load_workbook(tmp_path / "w.xlsx").sheetnames


def test_without_leading_data():
    from flutracker import leading

    result = leading.add_to(analysis.analyse(make_raw()), None)
    assert result["leading"] is None
    assert "Ahead of the Nordics" not in emailer.render(result)


def test_leading_onset_and_incomplete_weeks():
    from flutracker import leading

    # one noisy week above 10% is not a season start; two in a row are
    assert leading._onset([12, 3, 11, 14], [40, 41, 42, 43]) == 42
    weeks = [analysis.yw_str(2026, w) for w in range(30, 38)]
    df = pd.DataFrame({"market": "AU", "yearweek": weeks, "tests": [4000] * 7 + [900],
                       "tested_positives": [400] * 7 + [200], "positives": [400] * 7 + [200]})
    pos = leading.positivity(df)
    assert pos.index.max() == "2026-W36"  # the half-reported newest week is left out


def test_email_icons_are_hosted_pngs():
    """Karo icons are PNGs with a full https address and fixed size, so they survive copy-paste into Outlook."""
    html = emailer.render(analysis.analyse(make_raw()))
    base = emailer.icon_base()
    for name in ["pulse-navy", "layers-navy", "globe-navy", "gauge-navy", "book-navy"]:
        assert (emailer.ICONS_DIR / f"{name}.png").exists()
        assert f'src="{base}{name}.png" width="16" height="16"' in html
    assert base.startswith("https://")


def test_email_uses_karo_horizon_header_and_footer():
    """Karo design system MailHeader/MailFooter, Horizon look: hosted 2x JPEGs at 640 px, logo alt text, team first."""
    html = emailer.render(analysis.analyse(make_raw()))
    base = emailer.mail_base()
    for part, (name, h) in emailer.MAIL_ART.items():
        assert (emailer.MAIL_DIR / name).exists()
        assert f'src="{base}{name}" width="640" height="{h}"' in html
    assert 'alt="Karo Healthcare"' in html
    assert html.index("Nordic Category Management, Karo Healthcare") < html.index("Prepared with AI assistance")
    assert "font-family:Arial, Helvetica, sans-serif; font-size:30px" in html  # figures in Arial


def _lab(country, pathogen, values):
    sub = "total" if pathogen == "Influenza" else pathogen
    return rows(country, "nonSentinelTestsDetections", values, indicator="detections", pathogen=pathogen,
                pathogentype=pathogen, pathogensubtype=sub, age="total", survtype="non-sentinel")


def test_shows_the_newest_week_and_marks_countries_that_have_not_reported_it():
    # Norway has already reported W41; Sweden is still on W40.
    extra = _lab("Sweden", "Influenza", {"2025-W39": 4, "2025-W40": 5}) + _lab("Sweden", "SARS-CoV-2", {"2025-W40": 6})
    result = analysis.analyse(pd.concat([make_raw(), pd.DataFrame(extra)], ignore_index=True))
    assert result["latest_week"] == "2025-W41"
    no = result["summary"]["NO"]["flu_cases"]
    assert no["week"] == "2025-W41" and no["value"] == 50 and not no["stale"]
    se = result["summary"]["SE"]["flu_cases"]
    assert se["week"] == "2025-W40" and se["stale"]
    assert result["pending"] == {"flu_cases": ["SE"], "covid_cases": ["SE"]}
    assert "Week 41 is not complete yet: Sweden has not reported all figures" in result["headline"][-1]
    assert not any("Sweden 6" in f for f in result["findings"])  # last week's figure is not called this week's
    html = emailer.render(result)
    assert "Not yet<br />reported" in html
    assert "week 41" in emailer.subject(result)


def test_nothing_is_pending_when_every_country_has_reported():
    extra = _lab("Sweden", "Influenza", {"2025-W40": 5, "2025-W41": 6})
    result = analysis.analyse(pd.concat([make_raw(), pd.DataFrame(extra)], ignore_index=True))
    assert result["pending"] == {}
    assert "Not yet" not in emailer.render(result) and "Awaiting" not in emailer.render(result)
