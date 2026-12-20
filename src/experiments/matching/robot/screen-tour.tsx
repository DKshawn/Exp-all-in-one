"use client";

import { CircleHelp, X } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import type { ReportFormat } from "./market";
import type { WordingContext } from "./tasks";
import styles from "./screen-tour.module.css";

type Step = {
  target: string;
  title: string;
  body: string;
};

export function DecisionTour({
  format,
  context,
  n,
  k,
  startGuide,
}: {
  format: ReportFormat;
  context: WordingContext;
  n: number;
  k: number;
  startGuide?: boolean;
}) {
  const t = translator(useExperimentLanguage());
  const histogram = format === "cutoff";
  const line = histogram || format === "T";
  const receiver =
    context === "job"
      ? t("あなたの会社", "你的公司", "your firm")
      : t("あなた", "你", "you");
  const steps: Step[] = [
    {
      target: "market",
      title: t("市場情報", "市场信息", "Market information"),
      body:
        context === "job"
          ? t(
              "企業数と応募者数は市場全体の数です。リストの上限は、応募者1人が希望できる企業の数です。",
              "企业数和应聘者数是整个市场的规模。最后一项是每名应聘者最多能在志愿表里填几家企业。",
              "The first two numbers describe the whole market. The last is the maximum number of firms each applicant can list.",
            )
          : t(
              "受け手と応募者の数は市場全体の数です。リストの上限は、応募者1人が記入できる受け手の数です。",
              "接收方数和申请者数是整个市场的规模。最后一项是每名申请者最多能在清单里填几名接收方。",
              "The first two numbers describe the whole market. The last is the maximum number of receivers each applicant can list.",
            ),
    },
    {
      target: "listing",
      title: t("候補の範囲", "候选人范围", "Who listed you?"),
      body: !histogram
        ? t(
            `カードに表示されるのは、${receiver}をリストに入れた人です。全員が実際に応募してくるとは限りません。`,
            `卡片上的人都把${receiver}列入了名单，但不一定都会提出申请。`,
            `Everyone on the cards listed ${receiver}. Some may be matched elsewhere before they apply here.`,
          )
        : k === n
          ? t(
              `全員が${receiver}をリストに入れています。「✓」と一緒に表示される人数は、分布図の全員に当たります。`,
              `所有人都把${receiver}列入了名单。对勾旁的人数就是分布图中的全部人数。`,
              `Everyone listed ${receiver}. The count by the check mark includes everyone in the chart.`,
            )
          : t(
              `斜線と「？」は、誰が${receiver}をリストに入れたか、何人いるかが分からないことを示します。分布図は市場全体のものです。`,
              `斜纹和问号表示你还不知道谁把${receiver}列入了名单，也不知道有多少人。分布图展示的是整个市场。`,
              `The stripes and question mark mean you cannot see who listed ${receiver} or how many did. The chart covers the whole market.`,
            ),
    },
  ];
  if (line) {
    steps.push({
      target: histogram ? "distribution" : "line",
      title: histogram
        ? t("基準点の選び方", "选择分数线", "Choosing a cutoff")
        : t("線の引き方", "如何划线", "Drawing a line"),
      body: histogram
        ? t(
            "棒の長さは各点数帯の人数です。点線を選ぶと、線より上が受入可能、下がお断りになります。最上段の線は全員を断る選択です。",
            "横条长度表示每个分数段的人数。点选虚线后，线上方为可接受，下方为谢绝。最上方的线表示全部谢绝。",
            "Each bar counts applicants in a score range. Select a dotted line to include the ranges above it and decline those below. The top line declines everyone.",
          )
        : t(
            "点線を選ぶと、線より上の人を上から順に順位に入れ、下の人を断ります。一番上の線で全員を断り、一番下の線で全員を順位に入れます。",
            "点选虚线，线上方的人按从上到下的顺序排入名单，下方的人将被谢绝。最上方的线表示全部谢绝，最下方的线表示全部接受。",
            "Choose a dotted line to rank the cards above it in order and decline those below. The top line declines everyone. The bottom line includes everyone.",
          ),
    });
  } else {
    steps.push(
      {
        target: "pool",
        title: t("カードの振り分け", "分配卡片", "Sorting cards"),
        body: t(
          "各カードの「受入可」か「断る」を選びます。「残り」は、まだ振り分けていない人数です。",
          "在每张卡片上选「放入顺位」或「谢绝」。剩余人数表示还有多少张卡片未分配。",
          "Choose Include or Decline on each card. The remaining count shows how many cards still need a decision.",
        ),
      },
      {
        target: "rank",
        title: t("順位の確認", "确认顺序", "Checking the order"),
        body: t(
          "受入可能欄の一番上が1位です。上下のボタンで順位を変えられます。お断り欄の人は順位に入りません。",
          "「可接受」栏的第一张卡片排第 1 位，可用上下按钮调整顺序。「谢绝」栏的人不参与排序。",
          "The first card in Accept is ranked first. Use the up and down buttons to change the order. Cards in Decline are unranked.",
        ),
      },
    );
  }
  steps.push({
    target: "confirm",
    title: t("回答の確定", "提交选择", "Confirming"),
    body: line
      ? t(
          "線を選ぶと、このボタンを押せます。確定するまでは何度でも線を引き直せます。ガイドを閉じても回答は送信されません。",
          "选好一条线后，这个按钮就能使用。提交前可以随时重新划线。关闭导览不会提交选择。",
          "Choosing a line enables this button. You can move the line until you confirm. Closing this tour leaves your answer unsubmitted.",
        )
      : t(
          "全員を振り分けると、このボタンを押せます。確定するまでは振り分けや順位を変更できます。ガイドを閉じても回答は送信されません。",
          "分完所有卡片后，这个按钮就能使用。提交前可以调整分组和顺序。关闭导览不会提交选择。",
          "Assign every card to enable this button. You can change groups and ranks until you confirm. Closing this tour leaves your answer unsubmitted.",
        ),
  });
  return <ScreenTour steps={steps} startGuide={startGuide} />;
}

export function ResultTour({ cutoff }: { cutoff: boolean }) {
  const t = translator(useExperimentLanguage());
  return (
    <ScreenTour
      steps={[
        {
          target: "outcome",
          title: t("今回の得点", "本轮得分", "Round score"),
          body: t(
            "ここには、あなたが確定した回答による実際の結果と得点が表示されます。",
            "这里显示你本轮提交的选择所产生的实际结果和得分。",
            "This shows the actual outcome and score for the choice you submitted this round.",
          ),
        },
        {
          target: "comparison",
          title: t("別の選択との比較", "比较其他选择", "Comparing choices"),
          body: cutoff
            ? t(
                "基準点を選ぶと、その場合の得点を確認できます。今回の得点は変わりません。",
                "点选分数线，查看对应得分。查看对照不会改变实际得分。",
                "Select a cutoff to see its score. Your actual score stays the same.",
              )
            : t(
                "評価点順に並べて、低い方から断る人数を変えた場合の得点です。棒を選ぶと詳細を確認できます。今回の得点は変わりません。",
                "图中按评分排序，比较从最低分起谢绝不同人数时的得分。点选柱条可看详情，不会改变实际得分。",
                "The chart ranks applicants by score and varies how many are declined from the bottom. Select a bar for details. Your actual score stays the same.",
              ),
        },
      ]}
    />
  );
}

function ScreenTour({
  steps,
  startGuide = false,
}: {
  steps: Step[];
  startGuide?: boolean;
}) {
  const t = translator(useExperimentLanguage());
  const [open, setOpen] = useState(startGuide);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        type="button"
        className={`button secondary small-button ${styles.trigger}`}
        ref={trigger}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <CircleHelp size={16} aria-hidden="true" />
        {t("画面ガイド", "界面导览", "Screen tour")}
      </button>
      {open && (
        <TourDialog
          steps={steps}
          onClose={() => {
            setOpen(false);
            trigger.current?.focus({ preventScroll: true });
          }}
        />
      )}
    </>
  );
}

function TourDialog({
  steps,
  onClose,
}: {
  steps: Step[];
  onClose: () => void;
}) {
  const t = translator(useExperimentLanguage());
  const [index, setIndex] = useState(0);
  const step = steps[index];
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    const modal = dialog.current!;
    const scroll = window.scrollY;
    modal.showModal();
    next.current?.focus({ preventScroll: true });
    return () => {
      modal.close();
      window.scrollTo({ top: scroll, behavior: "instant" });
    };
  }, []);

  useLayoutEffect(() => {
    const modal = dialog.current!;
    const card = panel.current!;
    const spotlight = frame.current!;
    const section = modal.closest(".matching-card");
    const target = section?.querySelector<HTMLElement>(
      `[data-tour="${step.target}"]`,
    );
    if (!section || !target) {
      modal.close();
      return;
    }

    const position = () => {
      const { clientWidth: width, clientHeight: height } = modal;
      const box = target.getBoundingClientRect();
      const pad = 12;
      const gap = 16;
      const cardHeight = card.offsetHeight;
      // Keep the spotlight between rows when a deck is taller than the viewport.
      const available = height - cardHeight - gap - 2 * pad;
      let visibleHeight = Math.min(box.height + 8, available);
      if (box.height + 8 > available) {
        for (const row of target.querySelectorAll("[data-tour-row]")) {
          const bottom = row.getBoundingClientRect().bottom - box.top + 8;
          if (bottom > available) break;
          visibleHeight = bottom;
        }
      }
      const start = box.top + window.scrollY - 4;
      const center = (height - visibleHeight - gap - cardHeight) / 2;
      const maxScroll = document.documentElement.scrollHeight - height;
      const above =
        start - center > maxScroll && start >= cardHeight + gap + pad;
      const desired = above ? center + cardHeight + gap : center;
      window.scrollTo({
        top: Math.max(0, start - desired),
        behavior: "instant",
      });
      const top = start - window.scrollY;
      const left = Math.max(6, box.left - 4);
      Object.assign(spotlight.style, {
        left: left + "px",
        top: top + "px",
        width: Math.min(width - 6 - left, box.right + 4 - left) + "px",
        height: visibleHeight + "px",
      });
      const y = above ? top - gap - cardHeight : top + visibleHeight + gap;
      const x = (box.left + box.right - card.offsetWidth) / 2;
      card.style.top =
        Math.max(pad, Math.min(y, height - cardHeight - pad)) + "px";
      card.style.left =
        Math.max(pad, Math.min(x, width - card.offsetWidth - pad)) + "px";
    };

    position();
    const observer = new ResizeObserver(position);
    // The timed reminder can move the target without resizing it.
    for (const element of [section, target, modal, card])
      observer.observe(element);
    return () => observer.disconnect();
  }, [step.target]);

  return (
    <dialog
      className={styles.dialog}
      ref={dialog}
      aria-labelledby={id}
      aria-describedby={id + "-body"}
      onClose={(event) => {
        if (!event.currentTarget.open) onClose();
      }}
    >
      <div ref={frame} className={styles.frame} aria-hidden="true" />
      <div ref={panel} className={styles.panel}>
        <div className={styles.header}>
          <span className={styles.count}>
            {index + 1} / {steps.length}
          </span>
          <h2 id={id} aria-live="polite">
            {step.title}
          </h2>
          <button
            type="button"
            className={`button secondary small-button ${styles.close}`}
            aria-label={t("ガイドを閉じる", "关闭导览", "Close tour")}
            onClick={() => dialog.current?.close()}
          >
            <X size={17} aria-hidden="true" />
          </button>
        </div>
        <p id={id + "-body"} aria-live="polite">
          {step.body}
        </p>
        <div className={styles.controls}>
          {index > 0 && (
            <button
              type="button"
              className="button secondary"
              onClick={() => {
                if (index === 1) next.current?.focus({ preventScroll: true });
                setIndex(index - 1);
              }}
            >
              {t("前へ", "上一步", "Back")}
            </button>
          )}
          <button
            ref={next}
            type="button"
            className="button primary"
            onClick={() => {
              if (index === steps.length - 1) dialog.current?.close();
              else setIndex(index + 1);
            }}
          >
            {index === steps.length - 1
              ? t("完了", "完成", "Done")
              : t("次へ", "下一步", "Next")}
          </button>
        </div>
      </div>
    </dialog>
  );
}
