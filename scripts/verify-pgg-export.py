"""Compare a synthetic native export with a supplied checkout of the Python PGG rules."""
import argparse
import importlib.util
import json
import sys
from collections import Counter
from decimal import Decimal
from pathlib import Path


def verify(data, game):
    config = data["config"]
    alpha = Decimal(str(config.get("alpha", 0.4)))
    if config.get("protocol", "abc-150") != "abc-150":
        raise ValueError("This reference verifies the professor A/B/C protocol only.")
    participants = data["participants"]
    rounds = data["rounds"]
    people = [
        {"id": seat["id"], "ready": True, "left": False, "type": seat["type"]}
        for seat in participants
    ]
    # This acceptance fixture has no withdrawals, enabling independent replay
    # of the original roster and its eligibility at the R9 boundary.
    assert all(not seat["left"] for seat in participants)
    state = {key: config[key] for key in ("seed", "window", "arms", "size")}
    state.update(people=people, audit=[])
    game.start(state)
    for reference, observed in zip(people, participants, strict=True):
        assert reference["origin"] == observed["origin"]
        assert reference["protected"] == observed["protected"]
    game.exchange(state, [row for row in rounds if row["round"] <= 8])
    assert json.loads(json.dumps(state["audit"])) == data["allocation"]
    for reference, observed in zip(people, participants, strict=True):
        for key in ("group", "role", "arm"):
            assert reference[key] == observed[key]

    for number in range(1, config["rounds"] + 1):
        rows = [row for row in rounds if row["round"] == number]
        assert len(rows) == config["size"] == len({row["id"] for row in rows})
        for group in range(config["size"] // 5):
            members = [row for row in rows if row["group"] == group]
            contributions = {row["label"]: row["amount"] for row in members}
            assert len(members) == len(contributions) == 5
            values = contributions.values()
            total = None if None in values else sum(values)
            for row in members:
                feedback = row["feedback"]
                assert set(row["peers"]) == {m["id"] for m in members if m["id"] != row["id"]}
                assert feedback["members"] == contributions
                assert feedback["own"] == row["amount"]
                assert feedback["total"] == total
                assert feedback["mean"] == (total / 5 if total is not None else None)
                if total is None:
                    assert feedback["score"] is None
                elif alpha == Decimal("0.4"):
                    assert feedback["score"] == game.payoff(row["amount"], total)
                else:
                    # The original Python reference only supports the default rate.
                    assert Decimal(str(feedback["score"])) == 20 - row["amount"] + alpha * total

    return {
        "participants": len(people),
        "practice_records": sum(len(p["practiceRounds"]) for p in participants),
        "person_rounds": len(rounds),
        "pairs_per_arm": Counter(event["arm"] for event in state["audit"]),
        "moved": sum(len(event["movers"]) for event in state["audit"]),
        "active_zeros": sum(row["amount"] == 0 for row in rounds),
        "missing": sum(row["status"] == "missing" for row in rounds),
        "null_scores": sum(row["feedback"]["score"] is None for row in rounds),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("export", type=Path)
    parser.add_argument("reference", type=Path, help="trusted two-practice source directory")
    args = parser.parse_args()
    sys.dont_write_bytecode = True
    spec = importlib.util.spec_from_file_location("pgg_reference_rules", args.reference / "game.py")
    game = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(game)
    print(json.dumps(verify(json.loads(args.export.read_text(encoding="utf-8-sig")), game)))
