"""PGG 首次交换的 H1 招募试算。运行 python scripts/pgg-power-first-exchange.py

需要 NumPy 和 SciPy。--json 输出全部情景。只用假设参数，不读取参与者数据。
模拟的是组变化量和配对层面的汇总统计量，不生成每一轮的个人行为。
"""
import json
import sys
import numpy as np
from scipy.special import ndtr, stdtrit

REPS = 200_000
SEED = 20261213
EFFECTS = np.arange(0.5, 4.01, 0.5)
SDS = [2.0, 2.5, 3.0]
DESIGNS = [(100, 1), (150, 1), (100, 2), (100, 3), (150, 2),
           (100, 4), (150, 3), (100, 5), (150, 4)]


def simulate(size, sessions, rho=0.0, fixed=True):
    # A 为一对 LL 组的均值，B 为一对 MM 组的均值，D 为混合对的 LM 减 ML。
    # 每个独立场次的点估计为 (mean(A) - mean(B) + mean(D)) / 2。
    assert size in (100, 150) and (fixed or size == 100)
    n = np.array([size // 50, size // 50, size // 25] if fixed else [3, 3, 4])
    assert 2 * sum(n) + (size // 25 if fixed else 0) == size // 5
    # 组变化量以组间标准差为单位。同一交换对内相关为 rho，不同对独立。
    # 正态模型下，样本均值与样本方差独立，直接模拟其充分统计量。
    variances = np.array([(1 + rho) / 2, (1 + rho) / 2, 2 * (1 - rho)])
    parts = variances / (4 * n * sessions)
    # 每场先按三种配对各自中心化。多场合并同一类型的场内残差平方和。
    df = (n - 1) * sessions
    rng = np.random.default_rng([SEED, size, sessions, int(fixed)])
    noise = rng.normal(0, np.sqrt(parts.sum()), REPS)
    sample = rng.chisquare(df, (REPS, 3)) * parts / df
    se2 = sample.sum(axis=1)
    nu = se2**2 / (sample**2 / df).sum(axis=1)
    threshold = stdtrit(nu, 0.975) * np.sqrt(se2)

    def hits(d):
        return int(np.count_nonzero(np.abs(noise + d) > threshold))

    lo, hi = 0., 6.
    for _ in range(22):
        mid = (lo + hi) / 2
        if hits(mid) < 0.80 * REPS:
            lo = mid
        else:
            hi = mid
    return dict(size=size, sessions=sessions, fixed=fixed, rho=rho,
                pairs=int(n.sum()) * sessions, falsePositive=hits(0)/REPS,
                mdeSD=hi, hits=[[hits(e/sd) for e in EFFECTS] for sd in SDS])


def known_sd(delta, sigma):
    # 单场 100 人、四个交换条件各四组时的已知方差参照
    z = abs(delta) / (sigma / 2)
    return float(ndtr(z - 1.95996398454) + ndtr(-z - 1.95996398454))


if __name__ == "__main__":
    cases = [simulate(*d) for d in DESIGNS]
    sensitivity = [simulate(100, 1, rho=r) for r in (-0.3, 0.3)]
    sensitivity.append(simulate(100, 1, fixed=False))
    if "--json" in sys.argv:
        print(json.dumps(dict(reps=REPS, effects=EFFECTS.tolist(), sd=SDS,
                              cases=cases, sensitivity=sensitivity)))
    else:
        print("每场人数 场数 固定组 对内相关 总对数 零效应拒绝率 80%功效所需差异/SD")
        for c in cases + sensitivity:
            print(c["size"], c["sessions"], c["fixed"], c["rho"], c["pairs"],
                  round(c["falsePositive"], 4), round(c["mdeSD"], 3))
            print("  净差异（点）", *EFFECTS)
            for sd, row in zip(SDS, c["hits"]):
                print(f"  SD={sd:.1f} 检出率", *(f"{v/REPS:.1%}" for v in row))
        print("100 人单场，净差异 2 点，已知总体标准差的正态检验")
        for sd in SDS:
            print(sd, f"{known_sd(2, sd):.1%}")
