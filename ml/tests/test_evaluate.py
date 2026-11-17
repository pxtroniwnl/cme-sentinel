import numpy as np

from cmeimpact.evaluate import best_tss_threshold, block_bootstrap, scores


def test_scores_contingency():
    y = np.array([1, 1, 0, 0, 0, 0])
    p = np.array([0.9, 0.2, 0.8, 0.1, 0.1, 0.1])
    s = scores(y, p, 0.5, base=1 / 3)
    assert (s["TP"], s["FP"], s["FN"]) == (1, 1, 1)
    assert np.isclose(s["POD"], 0.5) and np.isclose(s["FAR"], 0.5)
    assert np.isclose(s["TSS"], 0.5 - 0.25)
    assert np.isclose(s["HSS"], 2 * (1 * 3 - 1 * 1) / (2 * 4 + 2 * 4))


def test_perfect_forecast_and_threshold():
    y = np.array([0, 0, 1, 1])
    p = np.array([0.1, 0.2, 0.7, 0.9])
    assert best_tss_threshold(y, p) == 0.7
    assert scores(y, p, 0.7, 0.5)["TSS"] == 1


def test_block_bootstrap_resamples_whole_groups():
    y = np.array([1, 0, 0, 1, 0, 0])
    groups = np.array([1, 1, 1, 2, 2, 2])
    b = block_bootstrap(y, {"m": (np.full(6, 0.3), 0.5)}, groups, 0.3, n=50)
    assert set(b["TP"] + b["FN"]) <= {2, 4} and b["FP"].eq(0).all()


def test_classic_metrics():
    y = np.array([1, 1, 0, 0, 0, 0])
    p = np.array([0.9, 0.2, 0.8, 0.1, 0.1, 0.1])
    s = scores(y, p, 0.5, base=1 / 3)
    assert np.isclose(s["Precisión"], 0.5) and np.isclose(s["F1"], 0.5)
    assert np.isclose(s["Especificidad"], 0.75) and np.isclose(s["Exactitud balanceada"], 0.625)
    assert np.isclose(s["MCC"], (1 * 3 - 1 * 1) / np.sqrt(2 * 2 * 4 * 4))
    assert np.isclose(s["Exactitud"], 4 / 6) and np.isclose(s["ROC-AUC"], 0.875)
