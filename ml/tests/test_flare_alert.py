import pandas as pd
import pytest

from cmeimpact import flare_alert as fa
from cmeimpact.swpc import parse_events, parse_srs

EVENTS = """:Product: 20120307events.txt
#Event    Begin    Max       End  Obs  Q  Type  Loc/Frq   Particulars       Reg#
1920 +    B0000   0017      0349  LEA  3   FLA  N17E27    3B      PRB       1429
1920       0002   0024      0040  G15  5   XRA  1-8A      X5.4    6.7E-01   1429
1930       2350   0010      0030  G15  5   XRA  1-8A      M2.0    1.5E-01   1430
1940       0100   0110      0120  G15  5   XRA  1-8A      C1.0    1.5E-03   1430
"""
SRS = """I.  Regions with Sunspots.  Locations Valid at 06/2400Z
Nmbr Location  Lo  Area  Z   LL   NN Mag Type
1430 N19E13   315  0110 Dao  05   11 Beta
IA. H-alpha Plages without Spots.
"""
T = pd.Timestamp


def test_parsers_and_catalog():
    xra, fla = parse_events({"20120307": EVENTS})
    assert list(xra["clase"]) == ["X5.4", "M2.0", "C1.0"] and len(fla) == 1
    m2 = xra.iloc[1]
    assert m2["pico"] == T("2012-03-08 00:10", tz="UTC") and m2["fin"] == T("2012-03-08 00:30", tz="UTC")
    srs = parse_srs({"20120307": SRS})
    fl = fa.noaa_flares(xra, fla, srs)
    assert len(fl) == 2
    assert fl.loc["20120307-1920", ["lat", "lon", "fuente_ubicacion"]].tolist() == [17.0, -27.0, "FLA"]
    assert fl.loc["20120307-1930", "fuente_ubicacion"] == "SRS"
    assert fl.loc["20120307-1930", "lon"] == pytest.approx(-13 + 13.2 * (24 + 10 / 60) / 24)


def test_lead_and_false_alarms():
    events = pd.DataFrame({"inicio": [T("2024-01-02 12:00", tz="UTC"), T("2024-02-01", tz="UTC")]})
    alerts = pd.DataFrame({"t_fuente": [T("2024-01-02 06:00", tz="UTC"), T("2024-01-31 20:00", tz="UTC"),
                                        T("2024-03-01", tz="UTC")],
                           "t_disponible": [T("2024-01-02 08:00", tz="UTC"), T("2024-02-01 02:00", tz="UTC"),
                                            T("2024-03-01 01:00", tz="UTC")],
                           "alerta": [True, True, True]})
    r = fa.lead_by_event(events, alerts)
    assert r["avisado"].all() and r["avisado_antes"].tolist() == [True, False]
    assert r["h_antes"].iloc[0] == 4.0
    assert fa.false_alarms_per_year(alerts, events, years=1.0) == 1.0


def test_noaa_event_list_and_label():
    spe = pd.DataFrame({"inicio": [T("2001-04-02 23:40", tz="UTC")], "pico": pd.Series([pd.NaT], dtype="datetime64[ns, UTC]")})
    ev = fa.noaa_event_list(spe)
    assert ev.loc[0, "fin"] == ev.loc[0, "inicio"]
    fl = pd.DataFrame({"peak": [T("2001-04-02 21:51", tz="UTC"), T("2001-04-02 10:00", tz="UTC"), T("2001-04-05 10:00", tz="UTC")],
                       "flux": [2e-3, 5e-5, 1e-4]}, index=["x20", "m5", "x1"])
    out = fa.label(fl, ev)
    assert out["y"].tolist() == [1, 0, 0] and out["ambigua"].tolist() == [0, 1, 0]
    assert (out["particion"] == "ciclo 23").all()


def test_two_pass_counts_withdrawn_alerts_only_if_the_event_came_first():
    events = pd.DataFrame({"inicio": [T("2024-01-02 12:00", tz="UTC"), T("2024-01-05 12:00", tz="UTC")]})
    alerts = pd.DataFrame({
        "t_fuente": [T("2024-01-02 06:00", tz="UTC"), T("2024-01-05 06:00", tz="UTC")],
        "t_disponible": [T("2024-01-02 07:00", tz="UTC"), T("2024-01-05 07:00", tz="UTC")],
        "alerta": [True, True],
        "t_retirada": [T("2024-01-02 14:00", tz="UTC"), T("2024-01-05 09:00", tz="UTC")],
    })
    r = fa.lead_two_pass(events, alerts)
    assert r["avisado_antes"].tolist() == [True, False]
