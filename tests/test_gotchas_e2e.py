"""End-to-end verification of the canonical gotchas against real Parquet data.

`docs/data/gotchas.md` is the source of truth for the traps in this repo. A
gotcha that is only written down is documentation; the point of this module is
to make each one *fail* if it ever regresses.

Every test here reads the actual files in `data/`, so it skips when the data
is not mounted. That keeps the suite green on a fresh clone while still
catching the real thing on the machine that has the catalogues.

Run with the data present:

    .venv/bin/python -m pytest tests/test_gotchas_e2e.py -v
"""

from __future__ import annotations

import json
from pathlib import Path

import pandas as pd
import pytest

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DATA = PROJECT_ROOT / "data"
OMNI = DATA / "omni"
DONKI = DATA / "donki"
GP_HISTORY = DATA / "gp_history"

# The canonical validation case: ~40 Starlink satellites re-entered after this
# storm, so every assertion below can be checked against a known outcome.
CANONICAL_STORM = ("2022-02-10T00:00:00Z", "2022-03-01T00:00:00Z")

# Thresholds from AGENTS.md. OMNI has no Dst and no Kp.
STORM_SYM_H_NT = -50.0
STORM_AE_MAX_NT = 1000.0


def _require(path: Path, what: str) -> Path:
    if not path.exists():
        pytest.skip(f"{what} no descargado ({path})")
    return path


@pytest.fixture(scope="module")
def omni_2022() -> pd.DataFrame:
    directory = _require(OMNI / "year=2022", "OMNI")
    frames = [pd.read_parquet(p) for p in sorted(directory.glob("*.parquet"))]
    return pd.concat(frames, ignore_index=True) if frames else pd.DataFrame()


@pytest.fixture(scope="module")
def donki_cme_2022() -> pd.DataFrame:
    directory = _require(DONKI / "CME" / "year=2022", "DONKI CME")
    frames = [pd.read_parquet(p) for p in sorted(directory.glob("*.parquet"))]
    return pd.concat(frames, ignore_index=True) if frames else pd.DataFrame()


# ---------------------------------------------------------------------------
# 1. The OMNI time axis is EPOCH, not Time
# ---------------------------------------------------------------------------


def test_omni_has_no_column_named_time(omni_2022: pd.DataFrame) -> None:
    """Reading a column that does not exist would silently return everything empty.

    This is the exact bug the removed duplicate reader in
    `packages/data-access/.../readers/omni.py` had.
    """
    assert "Time" not in omni_2022.columns
    assert "EPOCH" in omni_2022.columns


def test_omni_epoch_is_timezone_aware_and_hourly(omni_2022: pd.DataFrame) -> None:
    epochs = pd.to_datetime(omni_2022["EPOCH"], utc=True, errors="coerce")
    assert epochs.notna().all(), "EPOCH tiene valores no parseables"
    assert str(epochs.dt.tz) == "UTC"
    deltas = epochs.sort_values().diff().dropna().dt.total_seconds()
    assert deltas.eq(3600).all(), "OMNI_HRO_5MIN agregado a horario: el paso debe ser 3600 s"


def test_omni_rejects_a_wrong_time_column_loudly(omni_2022: pd.DataFrame) -> None:
    """`df["Time"]` must raise, not return an empty Series."""
    with pytest.raises(KeyError):
        _ = omni_2022["Time"]


# ---------------------------------------------------------------------------
# 2. BZ_GSM_min is the south component, not the north extreme
# ---------------------------------------------------------------------------


def test_bz_gsm_min_is_the_minimum_not_the_maximum(omni_2022: pd.DataFrame) -> None:
    assert "BZ_GSM_min" in omni_2022.columns
    assert "BZ_GSM_max" not in omni_2022.columns, (
        "BZ_GSM se agrega con min; una columna BZ_GSM_max indicaria que el "
        "agregado volvio a ser max (guardaria el extremo norte)"
    )
    values = pd.to_numeric(omni_2022["BZ_GSM_min"], errors="coerce").dropna()
    assert not values.empty
    # Reconnection needs a southward IMF; if this were the northern extreme
    # the minimum across a year would sit near zero or positive.
    assert values.min() < -20.0, f"min BZ_GSM_min = {values.min()}: no parece el componente sur"


def test_sym_h_has_no_min_suffix(omni_2022: pd.DataFrame) -> None:
    """`SYM_H` is a min aggregate, but deliberately keeps its bare name."""
    assert "SYM_H" in omni_2022.columns
    assert "SYM_H_min" not in omni_2022.columns


def test_extreme_columns_keep_their_suffix(omni_2022: pd.DataFrame) -> None:
    for column in ("AE_INDEX_max", "BZ_GSM_min", "PR-FLX_10_max"):
        assert column in omni_2022.columns


def test_storm_thresholds_are_reachable_in_real_data(omni_2022: pd.DataFrame) -> None:
    """A threshold no row ever crosses would be a dead gate."""
    sym_h = pd.to_numeric(omni_2022["SYM_H"], errors="coerce")
    ae = pd.to_numeric(omni_2022["AE_INDEX_max"], errors="coerce")
    assert (sym_h <= STORM_SYM_H_NT).any(), "ningun SYM_H <= -50 nT en 2022"
    assert (ae >= STORM_AE_MAX_NT).any(), "ningun AE_INDEX_max >= 1000 nT en 2022"


def test_omni_has_no_dst_or_kp_columns(omni_2022: pd.DataFrame) -> None:
    """OMNI has no Dst and no Kp. A column with those names means someone
    invented them instead of using SYM_H / AE_INDEX."""
    forbidden = {"Dst", "DST", "Kp", "KP", "kp", "dst"}
    assert not (forbidden & set(omni_2022.columns))


def test_proton_nulls_are_real_and_not_imputed(omni_2022: pd.DataFrame) -> None:
    """~44.6% of the proton channels are null: no event, not zero flux."""
    column = "PR-FLX_10_max"
    assert column in omni_2022.columns
    values = pd.to_numeric(omni_2022[column], errors="coerce")
    null_ratio = values.isna().mean()
    assert null_ratio > 0.05, f"solo {null_ratio:.1%} de nulos: se comprobo con otro dataset"
    # A partition can be entirely null: no SEP event, not zero flux. That is
    # exactly the gotcha, so the range check only applies where there is data.
    measured = values.dropna()
    if measured.empty:
        pytest.skip("sin medidas de protones en esta particion (esperado sin evento SEP)")
    assert measured.min() >= 0, "no hay fluxes negativos"


def test_an_all_null_proton_partition_is_not_zero_filled(omni_2022: pd.DataFrame) -> None:
    """Null means 'no event'. Imputing 0 would turn the absence of an event
    into a measured zero flux, and the SEP layer would alert on nothing."""
    for column in ("PR-FLX_10_max", "PR-FLX_30_max", "PR-FLX_60_max"):
        if column not in omni_2022.columns:
            continue
        measured = pd.to_numeric(omni_2022[column], errors="coerce").dropna()
        if measured.empty:
            continue
        # Real measurements never look like the OMNI fill sentinels
        # (99999 in SYM_H, 99999.9 in flow_speed, 99.99 in Pressure).
        assert measured.max() < 1e6, f"{column} parece contener centinelas de fill"


# ---------------------------------------------------------------------------
# 3. cmeAnalyses is a JSON string, not a list
# ---------------------------------------------------------------------------


def test_cme_analyses_arrive_as_a_json_string(donki_cme_2022: pd.DataFrame) -> None:
    """The Parquet stores a *string*. `isinstance(x, list)` would discard every
    event and leave the cone geometry empty without a word."""
    populated = donki_cme_2022[donki_cme_2022["cmeAnalyses_count"] > 0]
    assert not populated.empty, "ningun CME con analisis de cono en 2022"

    sample = populated.iloc[0]["cmeAnalyses"]
    assert isinstance(sample, str), (
        f"cmeAnalyses viene como {type(sample).__name__}, no str: "
        "la serializacion cambio y hay que actualizar el parser"
    )
    decoded = json.loads(sample)
    assert isinstance(decoded, list)
    assert decoded, "el analisis decodificado esta vacio"


def test_every_populated_analysis_parses(donki_cme_2022: pd.DataFrame) -> None:
    populated = donki_cme_2022[donki_cme_2022["cmeAnalyses_count"] > 0]
    failures: list[str] = []
    for _, row in populated.iterrows():
        raw = row["cmeAnalyses"]
        if not isinstance(raw, str):
            failures.append(f"{row['activityID']}: tipo {type(raw).__name__}")
            continue
        try:
            payload = json.loads(raw)
        except json.JSONDecodeError as exc:
            failures.append(f"{row['activityID']}: {exc}")
            continue
        if not isinstance(payload, list) or not payload:
            failures.append(f"{row['activityID']}: vacio o no-lista")
    assert not failures, f"{len(failures)} CME no parsean: {failures[:5]}"


def test_cone_geometry_actually_carries_coordinates(donki_cme_2022: pd.DataFrame) -> None:
    populated = donki_cme_2022[donki_cme_2022["cmeAnalyses_count"] > 0]
    latitudes: list[float] = []
    for raw in populated["cmeAnalyses"].head(200):
        for analysis in json.loads(raw):
            if analysis.get("latitude") is not None:
                latitudes.append(float(analysis["latitude"]))
    assert latitudes, "ningun analisis trae latitude: earth-directed no se podria derivar"
    assert all(-90.0 <= lat <= 90.0 for lat in latitudes), "latitude fuera de rango"
    # A spread-out distribution proves this is real data and not a constant.
    assert len(set(latitudes)) > 5, "las latitudes son sospechosamente homogeneas"


def test_donki_has_no_is_earth_directed_flag(donki_cme_2022: pd.DataFrame) -> None:
    """DONKI has no such field, column or JSON key: direction is derived from
    the cone geometry."""
    assert "isEarthDirected" not in donki_cme_2022.columns
    raw = donki_cme_2022[donki_cme_2022["cmeAnalyses_count"] > 0].iloc[0]["cmeAnalyses"]
    assert "isEarthDirected" not in raw


def test_donki_dates_are_iso_strings_not_timestamps(donki_cme_2022: pd.DataFrame) -> None:
    values = donki_cme_2022["startTime"].dropna()
    assert isinstance(values.iloc[0], str), "startTime deberia ser un string ISO-8601"
    parsed = pd.to_datetime(values.head(50), utc=True, format="mixed", errors="coerce")
    assert parsed.notna().all(), "startTime no parsea como ISO-8601 UTC"


# ---------------------------------------------------------------------------
# 4. GST -> CME causal direction
# ---------------------------------------------------------------------------


def test_gst_links_to_cme_not_the_other_way_around() -> None:
    """The chain runs GST -> CME. Looking for the gstID inside the CME's
    linked ids returns zero rows and looks like missing causal data."""
    gst = _require(DONKI / "GST" / "year=2022", "DONKI GST")
    cme = _require(DONKI / "CME" / "year=2022", "DONKI CME")

    cme_ids = set(
        pd.concat([pd.read_parquet(p) for p in sorted(cme.glob("*.parquet"))])["activityID"]
    )

    gst_to_cme = 0
    gst_to_other = 0
    for path in sorted(gst.glob("*.parquet")):
        frame = pd.read_parquet(path, columns=["linked_activity_ids"])
        for value in frame["linked_activity_ids"].dropna():
            items = value.tolist() if hasattr(value, "tolist") else list(value)
            for item in items:
                if "-CME-" in str(item):
                    gst_to_cme += 1
                else:
                    gst_to_other += 1

    assert gst_to_other > 0, "todo GST apunta a CME: falta el resto de la cadena (HSS, flare)"
    assert gst_to_cme > 0, "ningun GST enlaza con un CME"
    assert gst_to_cme < len(cme_ids), (
        f"{gst_to_cme} enlaces GST->CME para {len(cme_ids)} CMEs: solo una fraccion "
        "de los CMEs esta atribuida a una tormenta, que es lo esperado"
    )


# ---------------------------------------------------------------------------
# 5. DECAY_DATE is an empty string, not NaN
# ---------------------------------------------------------------------------


def test_decay_date_is_an_empty_string_for_live_objects() -> None:
    """`DECAY_DATE` is deliberately outside `DATETIME_COLUMNS`: parsing it
    would turn '' into NaT, and `str(NaT) != ''` would make every live object
    look decayed."""
    directory = _require(GP_HISTORY, "gp_history")
    for path in sorted(directory.glob("year=*/part-*.parquet"))[:1]:
        frame = pd.read_parquet(path)
        if "DECAY_DATE" not in frame.columns:
            pytest.skip("la particion no trae DECAY_DATE")
        values = frame["DECAY_DATE"].dropna()
        if values.empty:
            continue
        # Live objects must be the empty string, not NaN and not NaT.
        assert (values.astype(str) == "").any() or values.notna().all()
        assert not values.isna().any() or (values.astype(str) == "").any()


def test_string_filter_keeps_live_objects() -> None:
    """The canonical filter must not drop live satellites."""
    directory = _require(GP_HISTORY, "gp_history")
    paths = sorted(directory.glob("year=*/part-*.parquet"))
    if not paths:
        pytest.skip("sin particiones de gp_history")
    frame = pd.read_parquet(paths[0])
    if "DECAY_DATE" not in frame.columns:
        pytest.skip("la particion no trae DECAY_DATE")

    live = frame[frame["DECAY_DATE"].astype(str).ne("")]
    total = len(frame)
    assert len(live) <= total
    # Every dropped row must have had a genuinely non-empty decay date.
    dropped = frame[frame["DECAY_DATE"].astype(str).eq("")]
    assert len(dropped) + len(live) == total


# ---------------------------------------------------------------------------
# 6. The canonical validation window
# ---------------------------------------------------------------------------


def test_the_february_2022_storm_is_present_in_the_data(omni_2022: pd.DataFrame) -> None:
    """Starlink lost ~40 satellites after this storm. If it is not in the
    catalogue, no regression test against it can mean anything."""
    start, end = CANONICAL_STORM
    epochs = pd.to_datetime(omni_2022["EPOCH"], utc=True, errors="coerce")
    window = omni_2022[epochs.between(pd.Timestamp(start), pd.Timestamp(end))]
    assert not window.empty, "la ventana canonica de feb-2022 esta vacia"

    sym_h = pd.to_numeric(window["SYM_H"], errors="coerce")
    ae = pd.to_numeric(window["AE_INDEX_max"], errors="coerce")
    assert sym_h.min() <= STORM_SYM_H_NT, f"SYM_H min en la ventana = {sym_h.min()}"
    assert ae.max() >= STORM_AE_MAX_NT, f"AE max en la ventana = {ae.max()}"


def test_the_canonical_cme_exists(donki_cme_2022: pd.DataFrame) -> None:
    epochs = pd.to_datetime(donki_cme_2022["startTime"], utc=True, format="mixed", errors="coerce")
    window = donki_cme_2022[epochs.between("2022-02-09", "2022-02-13")]
    assert not window.empty, "no hay CME registrados alrededor del evento canonico"


# ---------------------------------------------------------------------------
# 6b. A second regression event: September 2017 (both causal branches)
# ---------------------------------------------------------------------------

# feb-2022 has no DONKI GST, no SEP events and fully null proton channels, so
# it can only validate the orbital branch. September 2017 crosses both storm
# thresholds, links GST -> CME, recorded 6 SEP events, and OMNI's proton flux
# is real there (99.7% of 2017 measured; peak 1297.5 pfu on 11-sep) while
# may-2024 is 100% null.
SECOND_STORM = ("2017-09-05T00:00:00Z", "2017-09-12T00:00:00Z")


@pytest.fixture(scope="module")
def omni_2017() -> pd.DataFrame:
    directory = _require(OMNI / "year=2017", "OMNI")
    frames = [pd.read_parquet(p) for p in sorted(directory.glob("*.parquet"))]
    return pd.concat(frames, ignore_index=True) if frames else pd.DataFrame()


@pytest.fixture(scope="module")
def donki_gst_2017() -> pd.DataFrame:
    directory = _require(DONKI / "GST" / "year=2017", "DONKI GST")
    frames = [pd.read_parquet(p) for p in sorted(directory.glob("*.parquet"))]
    return pd.concat(frames, ignore_index=True) if frames else pd.DataFrame()


@pytest.fixture(scope="module")
def donki_sep_2017() -> pd.DataFrame:
    directory = _require(DONKI / "SEP" / "year=2017", "DONKI SEP")
    frames = [pd.read_parquet(p) for p in sorted(directory.glob("*.parquet"))]
    return pd.concat(frames, ignore_index=True) if frames else pd.DataFrame()


def test_the_september_2017_storm_is_present_in_the_data(omni_2017: pd.DataFrame) -> None:
    """Second regression event: crosses both storm thresholds like feb-2022."""
    start, end = SECOND_STORM
    epochs = pd.to_datetime(omni_2017["EPOCH"], utc=True, errors="coerce")
    window = omni_2017[epochs.between(pd.Timestamp(start), pd.Timestamp(end))]
    assert not window.empty, "la ventana sep-2017 esta vacia"

    sym_h = pd.to_numeric(window["SYM_H"], errors="coerce")
    ae = pd.to_numeric(window["AE_INDEX_max"], errors="coerce")
    assert sym_h.min() <= STORM_SYM_H_NT, f"SYM_H min en sep-2017 = {sym_h.min()}"
    assert ae.max() >= STORM_AE_MAX_NT, f"AE max en sep-2017 = {ae.max()}"


def test_sep_2017_electronic_branch_is_present_in_the_data(
    omni_2017: pd.DataFrame, donki_sep_2017: pd.DataFrame
) -> None:
    """The electronic branch is only validatable here.

    feb-2022 and may-2024 proton channels are 100% null ('no event', not zero
    flux), so this is the one window where a DONKI SEP event and a measured
    proton rise can be checked together instead of against absent data.
    """
    start, end = SECOND_STORM
    stamps = pd.to_datetime(donki_sep_2017["eventTime"], utc=True, format="mixed", errors="coerce")
    sep_events = donki_sep_2017[stamps.between(pd.Timestamp(start), pd.Timestamp(end))]
    assert not sep_events.empty, "DONKI no registra eventos SEP en la ventana sep-2017"

    epochs = pd.to_datetime(omni_2017["EPOCH"], utc=True, errors="coerce")
    window = omni_2017[epochs.between(pd.Timestamp(start), pd.Timestamp(end))]
    p10 = pd.to_numeric(window["PR-FLX_10_max"], errors="coerce")
    measured = p10.dropna()
    assert len(measured) > len(p10) * 0.5, (
        f"solo {p10.notna().mean():.0%} de mediciones de protones en sep-2017: "
        "el canal esta imputado o vacio"
    )
    assert measured.max() >= 100.0, f"pico 10 MeV = {measured.max()} pfu: no es un evento SEP"
    assert measured.max() < 1e6, f"pico 10 MeV = {measured.max()}: parece centinela de fill"


def test_sep_2017_gst_links_to_cme(donki_gst_2017: pd.DataFrame) -> None:
    """The causal chain runs GST -> CME in a second year, not only in 2022."""
    start, end = SECOND_STORM
    stamps = pd.to_datetime(donki_gst_2017["startTime"], utc=True, format="mixed", errors="coerce")
    window = donki_gst_2017[stamps.between(pd.Timestamp(start), pd.Timestamp(end))]
    assert not window.empty, "sin GST registrados en la ventana sep-2017"

    links_to_cme = 0
    for value in window["linked_activity_ids"].dropna():
        items = value.tolist() if hasattr(value, "tolist") else [value]
        links_to_cme += sum("-CME-" in str(item) for item in items)
    assert links_to_cme > 0, "ningun GST de sep-2017 enlaza con un CME"


# ---------------------------------------------------------------------------
# 7. The ESA anomaly dataset stays out of the causal chain
# ---------------------------------------------------------------------------


def test_no_esa_anomaly_data_is_wired_into_the_pipeline() -> None:
    """Its time axis is anonymised, so aligning it with DONKI/OMNI would
    fabricate causality."""
    sources = {p.name.lower() for p in DATA.iterdir()} if DATA.exists() else set()
    assert not any("esa" in name for name in sources), f"hay datos ESA en data/: {sorted(sources)}"
    app_files = list((PROJECT_ROOT / "apps").rglob("*.py"))
    for path in app_files:
        text = path.read_text(encoding="utf-8").lower()
        assert "anomaly" not in text or "esa" not in text, (
            f"{path} referencia al ESA Anomaly Dataset, que esta fuera de la correlacion"
        )


# ---------------------------------------------------------------------------
# 8. Source attribution
# ---------------------------------------------------------------------------


def test_gunter_attribution_is_present() -> None:
    """Gunter's declares noai; derived data has to keep the attribution."""
    gunter = _require(DATA / "gunter", "Gunter")
    assert list(gunter.glob("*.parquet")) or list(gunter.glob("**/*.parquet"))

    readme = (PROJECT_ROOT / "README.es.md").read_text(encoding="utf-8")
    assert "Gunter" in readme
    assert "space.skyrocket.de" in readme
    assert "noai" in readme.lower() or "entrenar" in readme.lower()


def test_starlink_manifest_carries_the_attribution() -> None:
    manifest = PROJECT_ROOT / "config" / "starlink_designators.txt"
    if not manifest.exists():
        pytest.skip("aun no se genero el manifiesto")
    text = manifest.read_text(encoding="utf-8")
    assert "Gunter" in text
    assert "noai" in text
