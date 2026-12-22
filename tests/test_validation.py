"""The saved validation must be reproducible, and only the misses listed in the README are allowed."""



import validate

KNOWN = {"cg 0.375, symmetric: angle of attack", "cg 0.375, symmetric: nose angle", "Flaps and speed brake, cg 0.375, asymmetric, late: recovers (0 = no)"}


def test_only_the_known_misses(tmp_path, monkeypatch):
    monkeypatch.setattr(validate, "rows", [])
    monkeypatch.setattr(validate, "OUT", tmp_path)
    validate.main()
    assert {r["what"] for r in validate.rows if not r["pass"]} == KNOWN
    assert (tmp_path / "VALIDATION.md").exists()
