"use client";
import { LockKeyhole } from "lucide-react";
import { useId, type ReactNode } from "react";
import { displayChoices, label, type Key, type Lang } from "../locale";
import { MEMO_LOCK_ROUNDS, MEMO_MATRIX, isNeighborMemo } from "../settings";
import { roundedAmount } from "../numbers";
import type { Personal, View } from "../views";
import { NeighborRing } from "./neighbor-ring";

export function MemoStudent({
  view,
  memo,
  mine,
  lang,
  now,
  canChoose,
  renderDecision,
}: {
  view: Extract<View, { role: "student" }>;
  memo: NonNullable<Personal["memo"]>;
  mine: Personal;
  lang: Lang;
  now: number;
  canChoose: boolean;
  renderDecision: (statusId: string) => ReactNode;
}) {
  const statusId = useId();
  const names = displayChoices(lang, view.settings);
  const t = (k: Key) => label(lang, k);
  const neighbors = isNeighborMemo(view.settings);
  const showRevisionPrompt = !neighbors && canChoose;
  const prior = memo.feedback.at(-1);
  const format = new Intl.NumberFormat(lang, {
    style: "percent",
    maximumFractionDigits: 1,
  });
  let status: string;
  if (mine.status === "interrupted") status = t("interrupted");
  else if (memo.blockRound <= MEMO_LOCK_ROUNDS)
    status = t(neighbors ? "h5Fixed" : "memoForced").replace(
      "{choice}",
      names[memo.initialChoice],
    );
  else if (memo.timedOut) status = t("memoTimeout");
  else if (!memo.eligible) status = t("memoCarry");
  else if (mine.status !== "choosing") status = t("memoSubmitted");
  else if (view.pausedAt !== null) status = t("paused");
  else if (now >= (view.deadline ?? Infinity)) status = t("memoChoiceClosed");
  else status = t(canChoose ? "memoEligible" : "processing");

  return (
    <>
      <section
        className="panel ev-panel ev-memo-choice"
        data-can-choose={canChoose}
        data-revision-prompt={showRevisionPrompt ? true : undefined}
      >
        {showRevisionPrompt && (
          <span
            key={view.round}
            className="ev-memo-revision-border"
            aria-hidden="true"
          />
        )}
        <h2>{t("mine")}</h2>
        <p className="ev-memo-choice-status" id={statusId} role="status">
          {status}
        </p>
        <div className="ev-memo-options">
          {renderDecision(statusId)}
          {!canChoose && (
            <LockKeyhole
              className="ev-memo-choice-lock"
              size={24}
              aria-hidden="true"
            />
          )}
        </div>
        {!neighbors && (
          <>
            <table>
              <caption>{t("memoPayoffTable")}</caption>
              <thead>
                <tr>
                  <th scope="col">{t("mine")}</th>
                  {names.map((name) => (
                    <th scope="col" key={name}>
                      {t("memoOpponent").replace("{choice}", name)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {MEMO_MATRIX.map((row, i) => (
                  <tr key={names[i]}>
                    <th scope="row">{names[i]}</th>
                    {row.map(([pay], j) => (
                      <td key={names[j]}>{pay}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <p>{t("memoRoundPay")}</p>
          </>
        )}
      </section>

      {neighbors ? (
        memo.neighborhood && (
          <NeighborRing
            neighborhood={memo.neighborhood}
            carriedChoice={memo.carriedChoice}
            names={names}
            lang={lang}
          />
        )
      ) : (
        <>
          <section className="panel ev-panel ev-memo-feedback">
            <div className="ev-memo-proportion">
              <h2 id={statusId + "-share"}>{t("memoFeedback")}</h2>
              {prior ? (
                <strong>{format.format(prior.hare / prior.size)}</strong>
              ) : (
                <small>{t("memoNew")}</small>
              )}
              {prior ? (
                <progress
                  className="ev-memo-progress"
                  aria-labelledby={statusId + "-share"}
                  max={prior.size}
                  value={prior.hare}
                />
              ) : (
                <span className="ev-memo-progress" aria-hidden="true" />
              )}
            </div>
          </section>

          <div className="ev-account">
            <div>
              <span>{t("group")}</span>
              <strong>{view.group}</strong>
            </div>
            <div>
              <span>{t("size")}</span>
              <strong>{memo.groupSize}</strong>
            </div>
            <div>
              <span>{t("sum")}</span>
              <strong>
                {view.total === null ? "—" : roundedAmount(view.total)}
              </strong>
            </div>
          </div>
        </>
      )}
      {view.code === "DEMO" && (
        <section className="panel ev-panel">
          <h2>{t("rules")}</h2>
          <p>{t(neighbors ? "h5Description" : "memoRule")}</p>
          <p>{t(neighbors ? "h5Revision" : "memoRevisionRule")}</p>
          {neighbors && <p>{t("h5Pending")}</p>}
        </section>
      )}
    </>
  );
}
