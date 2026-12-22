"use client";

import { useId, useState } from "react";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import styles from "../components/room.module.css";
import { REJECT_ALL, SCORE_CUTOFFS, type CutoffChoice } from "./market";
import type { ParticipantState } from "./protocol";

type CardItem = { id: string; value: number };

type ChartBar = {
  key: string;
  score: number;
  tick: string;
  isRejectAll?: boolean;
};

type Box = { x1: number; x2: number; y1: number; y2: number };

function overlaps(a: Box, b: Box) {
  return a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1;
}

export function CounterfactualChart({
  candidates,
  result,
}: {
  candidates: readonly CardItem[];
  result: Pick<
    NonNullable<ParticipantState["result"]>,
    "cfPayoffs" | "selectedReferenceIndex" | "payoff"
  > & { cutoff?: CutoffChoice };
}) {
  const language = useExperimentLanguage();
  const t = translator(language);
  const titleId = useId();
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [pinnedIndex, setPinnedIndex] = useState<number | null>(null);

  const cutoffMarket = result.cutoff !== undefined;
  const sortedCandidates = cutoffMarket
    ? []
    : [...candidates].sort((a, b) => b.value - a.value);
  const totalCandidates = cutoffMarket
    ? 0
    : Math.max(0, result.cfPayoffs.length - 1);

  const bars: ChartBar[] = cutoffMarket
    ? [
        ...result.cfPayoffs.map((score, i) => ({
          key: String(SCORE_CUTOFFS[i]),
          score,
          tick: String(SCORE_CUTOFFS[i]),
        })),
        {
          key: REJECT_ALL,
          score: 0,
          tick: t("全断", "全拒", "None"),
          isRejectAll: true,
        },
      ]
    : result.cfPayoffs.map((score, e) => ({
        key: String(e),
        score,
        tick: String(e),
      }));

  if (bars.length === 0) return null;

  const selectedIndex = cutoffMarket
    ? result.cutoff === REJECT_ALL
      ? SCORE_CUTOFFS.length
      : result.selectedReferenceIndex
    : result.selectedReferenceIndex;

  const hasCustomActual = !cutoffMarket && selectedIndex === null;
  const choiceLabel = t("今回の選択", "本轮选择", "Your choice");
  const formatScore = (score: number) =>
    t(`${score}点`, `${score}分`, `${score} ${score === 1 ? "pt" : "pts"}`);

  const optionLabel = (index: number) => {
    if (cutoffMarket) {
      if (index === SCORE_CUTOFFS.length) {
        return t("全員を断る", "全部拒绝", "Decline all");
      }
      const cutoff = SCORE_CUTOFFS[index];
      if (cutoff === 0) {
        return t(
          "基準点 0点（全員を受け入れる）",
          "分数线 0 分（全部接受）",
          "Cutoff 0 pts (accept all)",
        );
      }
      return t(
        `基準点 ${cutoff}点以上`,
        `分数线 ${cutoff} 分以上`,
        `Cutoff ${cutoff}+ pts`,
      );
    }

    if (index === 0) {
      return t(
        "全員を受け入れる（0人断る）",
        "全部接受（拒绝0人）",
        "Accept all (decline 0)",
      );
    }
    if (index === totalCandidates) {
      return t(
        `全員を断る（${index}人断る）`,
        `全部拒绝（拒绝${index}人）`,
        `Decline all (decline ${index})`,
      );
    }
    const acceptCount = totalCandidates - index;
    const lowestAccepted = sortedCandidates[acceptCount - 1]?.value;
    const highestDeclined = sortedCandidates[acceptCount]?.value;
    if (
      lowestAccepted !== undefined &&
      highestDeclined !== undefined &&
      highestDeclined < lowestAccepted
    ) {
      return t(
        `下から${index}人を断る（${lowestAccepted}点以上・上位${acceptCount}人）`,
        `从低分起拒绝${index}人（${lowestAccepted}分以上・前${acceptCount}人）`,
        `Decline lowest ${index} (${lowestAccepted}+ pts, top ${acceptCount})`,
      );
    }
    return t(
      `下から${index}人を断る（上位${acceptCount}人）`,
      `从低分起拒绝${index}人（前${acceptCount}人）`,
      `Decline lowest ${index} (top ${acceptCount})`,
    );
  };

  const title = cutoffMarket
    ? t(
        "別の基準点を選んだ場合の得点",
        "选择不同分数线时的得分",
        "Scores for other cutoffs",
      )
    : t(
        "別の人数を断った場合の得点",
        "拒绝不同人数时的得分",
        "Scores by number declined",
      );

  const inspectedIndex = hoveredIndex ?? pinnedIndex;
  const readoutIndex = inspectedIndex ?? selectedIndex;
  const readoutIsSelected =
    readoutIndex !== null && readoutIndex === selectedIndex;

  const readoutText =
    readoutIndex !== null
      ? `${readoutIsSelected ? `${choiceLabel}：` : ""}${optionLabel(readoutIndex)} · ${formatScore(bars[readoutIndex].score)}`
      : t(
          "棒を選ぶと各位置の得点を確認できます",
          "悬停或点击柱条可查看各位置得分",
          "Hover or select a bar to inspect each option",
        );

  // SVG coordinate system
  const W = 680;
  const padL = 42;
  const padR = 16;
  const padT = 36;
  const padB = 50;
  const plotW = W - padL - padR;
  const plotH = 296;
  const H = padT + plotH + padB;
  const count = bars.length;
  const stepW = plotW / count;
  const gap = count > 14 ? 3 : 7;
  const barW = Math.max(8, stepW - gap);
  const yOf = (val: number) => padT + plotH * (1 - val / 100);

  // Precompute selected callout pill geometry for collision avoidance
  const placedBoxes: Box[] = [];
  let selectedPill: {
    x: number;
    y: number;
    w: number;
    h: number;
    text: string;
  } | null = null;

  if (selectedIndex !== null && bars[selectedIndex]) {
    const score = bars[selectedIndex].score;
    const cx = padL + (selectedIndex + 0.5) * stepW;
    const by = yOf(score);
    const text = t(`今回 ${score}点`, `本轮 ${score}分`, `Yours ${score}`);
    const w = Math.max(66, text.length * 10 + 18);
    const h = 22;
    const x = Math.max(padL, Math.min(W - padR - w, cx - w / 2));
    const y = Math.max(4, by - h - 7);
    selectedPill = { x, y, w, h, text };
    placedBoxes.push({ x1: x - 6, x2: x + w + 6, y1: y - 4, y2: y + h + 4 });
  }

  // Contiguous equal-score plateaus for clean, non-repetitive labels
  const runs: { start: number; end: number; score: number }[] = [];
  for (let i = 0; i < count; i++) {
    const score = bars[i].score;
    const prev = runs[runs.length - 1];
    if (prev && prev.score === score) {
      prev.end = i;
    } else {
      runs.push({ start: i, end: i, score });
    }
  }

  const plateauLabels: { x: number; y: number; text: string; score: number }[] =
    [];
  for (const run of runs) {
    const containsSelected =
      selectedIndex !== null &&
      selectedIndex >= run.start &&
      selectedIndex <= run.end;
    if (containsSelected && run.end - run.start <= 2) continue;

    let labelX = padL + ((run.start + run.end + 1) / 2) * stepW;
    const labelY =
      run.score > 0 ? Math.max(16, yOf(run.score) - 8) : yOf(0) - 9;
    const text = t(`${run.score}点`, `${run.score}分`, String(run.score));
    const halfW = Math.max(16, text.length * 6.5);

    if (containsSelected && selectedPill && selectedIndex !== null) {
      const candidateBox: Box = {
        x1: labelX - halfW,
        x2: labelX + halfW,
        y1: labelY - 13,
        y2: labelY + 3,
      };
      if (overlaps(candidateBox, placedBoxes[0])) {
        const leftSpan = selectedIndex - run.start;
        const rightSpan = run.end - selectedIndex;
        labelX =
          rightSpan >= leftSpan
            ? padL + ((selectedIndex + run.end + 1.5) / 2) * stepW
            : padL + ((run.start + selectedIndex - 0.5) / 2) * stepW;
      }
    }

    const clampedX = Math.max(padL + halfW, Math.min(W - padR - halfW, labelX));
    const box: Box = {
      x1: clampedX - halfW,
      x2: clampedX + halfW,
      y1: labelY - 13,
      y2: labelY + 3,
    };
    if (placedBoxes.some((placed) => overlaps(box, placed))) continue;

    placedBoxes.push(box);
    plateauLabels.push({ x: clampedX, y: labelY, text, score: run.score });
  }

  const showTick = (i: number) => {
    if (!cutoffMarket) return true;
    if (i === SCORE_CUTOFFS.length) return true;
    if (i === selectedIndex) return true;
    return i % 2 === 0;
  };

  const togglePin = (index: number) => {
    setPinnedIndex((cur) => (cur === index ? null : index));
  };

  return (
    <figure
      className={styles.stepChart}
      aria-labelledby={titleId}
      data-tour="comparison"
    >
      <div className={styles.stepChartHeader}>
        <figcaption id={titleId} className={styles.stepChartTitle}>
          {title}
        </figcaption>
        <p
          className={`${styles.stepChartReadout} ${
            readoutIsSelected ? styles.stepChartReadoutSelected : ""
          }`}
          data-testid="step-chart-readout"
        >
          {readoutText}
        </p>
      </div>

      {hasCustomActual && (
        <div
          className={styles.stepChartActual}
          aria-current="true"
          data-testid="step-chart-actual"
        >
          <span className={styles.stepChartActualLabel}>
            <span className={styles.stepChartActualBadge}>{choiceLabel}</span>
            <span>{t("提出したリスト", "提交的名单", "Submitted list")}</span>
          </span>
          <strong className={styles.stepChartActualScore}>
            {formatScore(result.payoff)}
          </strong>
        </div>
      )}

      {cutoffMarket && (
        <div className={styles.cutoffScores}>
          {bars.map((bar, i) => (
            <button
              key={bar.key}
              type="button"
              className={`button small-button ${selectedIndex === i ? "primary" : "secondary"}`}
              aria-label={`${selectedIndex === i ? choiceLabel + ": " : ""}${optionLabel(i)} ${formatScore(bar.score)}`}
              aria-current={selectedIndex === i ? "true" : undefined}
              aria-pressed={pinnedIndex === i}
              onClick={() => togglePin(i)}
              onFocus={() => setHoveredIndex(i)}
              onBlur={() => setHoveredIndex(null)}
              onMouseEnter={() => setHoveredIndex(i)}
              onMouseLeave={() => setHoveredIndex(null)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setPinnedIndex(null);
                  setHoveredIndex(null);
                }
              }}
            >
              <span>
                {bar.isRejectAll
                  ? optionLabel(i)
                  : t(
                      `基準点 ${bar.tick}`,
                      `分数线 ${bar.tick}`,
                      `Cutoff ${bar.tick}`,
                    )}
              </span>
              <strong>{formatScore(bar.score)}</strong>
            </button>
          ))}
        </div>
      )}
      <div className={styles.stepChartScroll}>
        <svg
          className={`${styles.stepChartSvg} ${
            cutoffMarket ? styles.stepChartSvgWide : ""
          }`}
          viewBox={`0 0 ${W} ${H}`}
          role="group"
          aria-labelledby={titleId}
        >
          {[0, 50, 100].map((tick) => {
            const y = yOf(tick);
            return (
              <g key={tick} aria-hidden="true">
                <line
                  x1={padL}
                  y1={y}
                  x2={W - padR}
                  y2={y}
                  className={
                    tick === 0 ? styles.stepAxisLine : styles.stepGridLine
                  }
                />
                <text
                  x={padL - 8}
                  y={y + 4}
                  textAnchor="end"
                  className={styles.stepAxisTick}
                >
                  {tick}
                </text>
              </g>
            );
          })}

          <text
            x={padL - 8}
            y={padT - 14}
            textAnchor="end"
            aria-hidden="true"
            className={styles.stepAxisTick}
          >
            {t("点", "分", "pts")}
          </text>

          {result.payoff > 0 && (
            <line
              x1={padL}
              y1={yOf(result.payoff)}
              x2={W - padR}
              y2={yOf(result.payoff)}
              aria-hidden="true"
              className={
                hasCustomActual ? styles.stepRefLineActual : styles.stepRefLine
              }
            />
          )}

          {bars.map((bar, i) => {
            const isSel = i === selectedIndex;
            const isPinned = i === pinnedIndex;
            const cx = padL + (i + 0.5) * stepW;
            const bx = cx - barW / 2;
            const by = yOf(bar.score);
            const barLabel = isSel
              ? `${choiceLabel}: ${optionLabel(i)} ${formatScore(bar.score)}`
              : `${optionLabel(i)} ${formatScore(bar.score)}`;

            return (
              <g
                key={bar.key}
                role="button"
                tabIndex={0}
                aria-label={barLabel}
                aria-current={isSel ? "true" : undefined}
                aria-pressed={isPinned}
                className={`${styles.stepBarHit} ${
                  isSel ? styles.stepBarSelected : ""
                } ${isPinned ? styles.stepBarPinned : ""}`}
                onMouseEnter={() => setHoveredIndex(i)}
                onMouseLeave={() =>
                  setHoveredIndex((cur) => (cur === i ? null : cur))
                }
                onFocus={() => setHoveredIndex(i)}
                onBlur={() =>
                  setHoveredIndex((cur) => (cur === i ? null : cur))
                }
                onClick={() => togglePin(i)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    togglePin(i);
                  } else if (e.key === " ") {
                    e.preventDefault();
                  } else if (e.key === "Escape") {
                    setPinnedIndex(null);
                    setHoveredIndex(null);
                  }
                }}
                onKeyUp={(e) => {
                  if (e.key === " ") {
                    togglePin(i);
                  }
                }}
              >
                <rect
                  x={padL + i * stepW}
                  y={0}
                  width={stepW}
                  height={yOf(0)}
                  rx={4}
                  className={styles.stepBarBackdrop}
                />
                {bar.score === 0 ? (
                  <line
                    x1={bx}
                    x2={bx + barW}
                    y1={by}
                    y2={by}
                    className={
                      isSel ? styles.stepBarFillSelected : styles.stepBarZero
                    }
                  />
                ) : (
                  <rect
                    x={bx}
                    y={by}
                    width={barW}
                    height={yOf(0) - by}
                    rx={3}
                    className={
                      isSel ? styles.stepBarFillSelected : styles.stepBarFill
                    }
                  />
                )}
                {showTick(i) && (
                  <text
                    x={cx}
                    y={yOf(0) + 18}
                    textAnchor="middle"
                    aria-hidden="true"
                    className={
                      isSel ? styles.stepTickSelected : styles.stepTick
                    }
                  >
                    {bar.tick}
                  </text>
                )}
              </g>
            );
          })}

          {plateauLabels.map((lbl, idx) => (
            <text
              key={idx}
              x={lbl.x}
              y={lbl.y}
              textAnchor="middle"
              aria-hidden="true"
              className={
                lbl.score > 0 ? styles.stepPlateauLabel : styles.stepPlateauZero
              }
            >
              {lbl.text}
            </text>
          ))}

          {selectedPill && (
            <g aria-hidden="true" className={styles.stepSelectedPill}>
              <rect
                x={selectedPill.x}
                y={selectedPill.y}
                width={selectedPill.w}
                height={selectedPill.h}
                rx={5}
              />
              <text
                x={selectedPill.x + selectedPill.w / 2}
                y={selectedPill.y + 15}
                textAnchor="middle"
              >
                {selectedPill.text}
              </text>
            </g>
          )}

          <g aria-hidden="true">
            <text
              x={padL}
              y={H - 8}
              textAnchor="start"
              className={styles.stepAxisAnchor}
            >
              {cutoffMarket
                ? t(
                    "基準点 0点（全員受入）",
                    "分数线 0 分（全接受）",
                    "0 pts (accept all)",
                  )
                : t("全員を受け入れる", "全部接受", "Accept all")}
            </text>
            <text
              x={padL + plotW / 2}
              y={H - 8}
              textAnchor="middle"
              className={styles.stepAxisCaption}
            >
              {cutoffMarket
                ? t("基準点（点）", "分数线（分）", "Cutoff (pts)")
                : t(
                    "下位から断る人数",
                    "从低分起拒绝的人数",
                    "Lowest ranks declined",
                  )}
            </text>
            <text
              x={W - padR}
              y={H - 8}
              textAnchor="end"
              className={styles.stepAxisAnchor}
            >
              {t("全員を断る", "全部拒绝", "Decline all")}
            </text>
          </g>
        </svg>
      </div>
    </figure>
  );
}
