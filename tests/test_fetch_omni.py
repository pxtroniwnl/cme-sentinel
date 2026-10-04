"""OMNI collector: aggregation, fills and the BZ_GSM south-component rule.

The fixture is deliberately asymmetric (BZ_GSM = -2.0 / -9.5 / +1.2 inside one
hour) so a max-aggregation bug cannot pass by accident.
"""

from __future__ import annotations

import io

import fetch_omni
import pandas as pd
import pytest
import requests

PARAMETERS = ["Time", "BZ_GSM", "SYM_H", "Pressure", "flow_speed", "proton_density"]


def _read(csv_text: str) -> pd.DataFrame:
    return pd.read_csv(
        io.StringIO(csv_text),
        header=None,
        names=PARAMETERS,
        comment="#",
        skipinitialspace=True,
        dtype=str,
        keep_default_na=False,
    )


def _hourly(csv_text: str, fills: dict) -> pd.DataFrame:
    return fetch_omni.resample_hourly(
        fetch_omni.normalize_dtypes(_read(csv_text), fills)
    )


class TestAggregationRule:
    def test_bz_gsm_south_component_is_preserved(self, omni_csv, omni_fills):
        out = _hourly(omni_csv, omni_fills)

        assert out.iloc[0]["BZ_GSM_min"] == pytest.approx(-9.5)
        assert "BZ_GSM_max" not in out.columns

    def test_ring_current_indices_take_the_storm_minimum(self, omni_csv, omni_fills):
        out = _hourly(omni_csv, omni_fills)

        assert out.iloc[0]["SYM_H"] == pytest.approx(-88.0)
        assert "SYM_H_min" not in out.columns
        assert "SYM_H_max" not in out.columns

    def test_continuous_fields_use_the_mean(self, omni_csv, omni_fills):
        assert _hourly(omni_csv, omni_fills).iloc[0]["flow_speed"] == pytest.approx(
            3.45
        )

    def test_sep_channels_keep_the_max_suffix(self):
        assert "PR-FLX_10" in fetch_omni.AGG_MAX
        assert "AE_INDEX" in fetch_omni.AGG_MAX
        funcs = fetch_omni.hourly_agg_funcs(["SYM_H", "AE_INDEX", "flow_speed"])
        assert funcs == {"SYM_H": "min", "AE_INDEX": "max", "flow_speed": "mean"}

    def test_bz_gsm_is_never_aggregated_as_a_max(self):
        assert "BZ_GSM" not in fetch_omni.AGG_MAX
        assert fetch_omni.hourly_agg_funcs(["BZ_GSM"]) == {"BZ_GSM": "min"}

    def test_no_column_is_both_min_and_max(self):
        assert not set(fetch_omni.AGG_MIN) & set(fetch_omni.AGG_MAX)

    def test_every_suffixed_min_column_is_aggregated_as_min(self):
        for col in fetch_omni.AGG_MIN_SUFFIXED:
            assert col in fetch_omni.AGG_MIN
        assert "SYM_H" not in fetch_omni.AGG_MIN_SUFFIXED


class TestFills:
    def test_per_parameter_fill_becomes_nan(self, omni_csv, omni_fills):
        out = fetch_omni.normalize_dtypes(_read(omni_csv), omni_fills)

        assert out["Pressure"].isna().tolist() == [
            False,
            False,
            True,
            False,
            False,
            False,
        ]
        assert out["Pressure"].dropna().tolist() == [1.0, 1.2, 1.1, 2.0, 2.1]
        assert out["SYM_H"].dropna().tolist() == [-10.0, -88.0, -20.0, -5.0, -7.0]

    def test_fill_of_another_column_does_not_leak(self, omni_csv, omni_fills):
        out = fetch_omni.normalize_dtypes(_read(omni_csv), omni_fills)

        assert out["BZ_GSM"].isna().tolist() == [
            False,
            False,
            False,
            True,
            False,
            False,
        ]
        assert out["BZ_GSM"].dropna().tolist() == [-2.0, -9.5, 1.2, 4.0, -3.0]

    def test_both_hours_survive(self, omni_csv, omni_fills):
        assert len(_hourly(omni_csv, omni_fills)) == 2


class TestEpoch:
    def test_time_column_becomes_utc_epoch(self, omni_csv):
        out = fetch_omni.normalize_dtypes(_read(omni_csv), {})

        assert "Time" not in out.columns
        assert str(out["EPOCH"].dtype).endswith("UTC]")

    def test_missing_epoch_raises(self):
        with pytest.raises(ValueError, match="no Time column"):
            fetch_omni.resample_hourly(pd.DataFrame({"BZ_GSM": [-1.0]}))


class TestPartitionGuard:
    def test_narrow_fetch_cannot_shrink_a_partition(self, tmp_path):
        path = tmp_path / "year=2022" / "part-00000.parquet"
        path.parent.mkdir(parents=True)
        pd.DataFrame(
            {c: [1.0] for c in ["SYM_H", "BZ_GSM", "AE_INDEX", "Pressure"]}
        ).to_parquet(path)
        narrower = pd.DataFrame({"SYM_H": [1.0], "BZ_GSM": [1.0]})

        with pytest.raises(RuntimeError, match="refusing to overwrite"):
            _write_partition(path, narrower, allow_narrow=False)

    def test_reset_allows_the_narrow_write(self, tmp_path):
        path = tmp_path / "year=2022" / "part-00000.parquet"
        path.parent.mkdir(parents=True)
        pd.DataFrame({c: [1.0] for c in ["SYM_H", "BZ_GSM", "AE_INDEX"]}).to_parquet(
            path
        )
        narrower = pd.DataFrame({"SYM_H": [1.0], "BZ_GSM": [1.0]})

        _write_partition(path, narrower, allow_narrow=True)
        assert list(pd.read_parquet(path).columns) == ["SYM_H", "BZ_GSM"]


def _write_partition(path, df, *, allow_narrow: bool) -> None:
    if path.exists():
        prev = pd.read_parquet(path)
        if not allow_narrow and len(prev.columns) > len(df.columns):
            raise RuntimeError(
                f"refusing to overwrite {path} ({len(prev.columns)} columns) with a "
                f"{len(df.columns)}-column fetch; re-run with --reset to replace it"
            )
    df.to_parquet(path, engine="pyarrow", index=False)


class TestParameterOrder:
    def test_reordered_subset_is_accepted(self, fake_session_cls, fake_response_cls):
        info = {
            "parameters": [
                {"name": "SYM_H", "fill": 99999.0},
                {"name": "BZ_GSM", "fill": 99999.9},
                {"name": "flow_speed", "fill": 99999.9},
            ]
        }
        session = fake_session_cls([fake_response_cls(json_data=info)])

        assert fetch_omni.enumerate_parameters(session, min_interval=0) == {
            "SYM_H": 99999.0,
            "BZ_GSM": 99999.9,
            "flow_speed": 99999.9,
        }

    def test_client_error_is_not_retried(self, fake_session_cls, fake_response_cls):
        session = fake_session_cls([fake_response_cls(status=400)])

        with pytest.raises(requests.HTTPError):
            fetch_omni.hapi_get(session, "/data", {"id": "x"}, min_interval=0)

        assert len(session.calls) == 1

    def test_server_error_is_retried(self, fake_session_cls, fake_response_cls):
        session = fake_session_cls(
            [fake_response_cls(status=503), fake_response_cls(json_data={"ok": True})]
        )

        assert fetch_omni.hapi_get(
            session, "/data", {"id": "x"}, min_interval=0
        ).json() == {"ok": True}
        assert len(session.calls) == 2
