from cmeimpact.retrain import summary


def test_summary_reports_threshold_and_coefficient_changes():
    old = {"m.json": {"version": "v", "levels": {"medium": 0.03, "high": 0.1}, "coef": [1.0, -2.0]}}
    new = {"m.json": {"version": "v", "levels": {"medium": 0.031, "high": 0.12}, "coef": [1.2, -2.05]},
           "n.json": {"version": "w", "levels": {"medium": 0.05, "high": 0.3}, "coef": [0.5]}}
    text = summary(old, new)
    assert "0.0300 → 0.0310" in text and "0.200" in text
    assert "| w | 0.0500 | 0.3000 | nuevo |" in text
    assert "no se fusiona solo" in text
