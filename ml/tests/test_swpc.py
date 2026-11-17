import pandas as pd

from cmeimpact.swpc import forecast_at, parse_rsga

TXT = ":Issued: 2024 May 10 2200 UTC\nClass M    95/95/95\nProton     99/75/60\n"


def test_parse_rsga_reads_issue_time_and_probabilities():
    r = parse_rsga({"20240510": TXT, "20240511": None, "20240512": "basura"})
    assert len(r) == 1
    assert r.at[0, "emision"] == pd.Timestamp("2024-05-10 22:00", tz="UTC")
    assert r.loc[0, ["prot_d1", "prot_d2", "prot_d3"]].tolist() == [0.99, 0.75, 0.60]


def test_forecast_at_before_and_after():
    rsga = pd.DataFrame({"emision": pd.to_datetime(["2024-05-09 22:00", "2024-05-10 22:00"], utc=True), "prot_d1": [0.1, 0.9]})
    t = pd.Series(pd.to_datetime(["2024-05-10 12:00", "2024-05-09 10:00", "2024-05-11 01:00"], utc=True))
    before, after = forecast_at(rsga, t, after=False), forecast_at(rsga, t, after=True)
    assert before["prot_d1"].tolist()[:1] == [0.1] and pd.isna(before["prot_d1"].iloc[1])
    assert after["prot_d1"].tolist()[:2] == [0.9, 0.1] and pd.isna(after["prot_d1"].iloc[2])
