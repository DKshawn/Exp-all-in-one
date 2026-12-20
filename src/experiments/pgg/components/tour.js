import { practiceExample } from "../allocation";
import {
  integratedProtocol,
  isPaired,
  seniorProtocol,
  pilotProtocol,
} from "../protocol";
import { timingFor } from "../timing";
import { spotlight } from "./tour-spotlight";

const stepCount = 4;
const key = (code) => "pgg:tour:" + code;
export function clearTour(code) {
  sessionStorage.removeItem(key(code));
}

// Only the open tab remembers the example. Nothing in the preview submits a vote.
function restore(code) {
  const [step, own] = (sessionStorage.getItem(key(code)) || "")
    .split("/")
    .map(Number);
  return Number.isInteger(step) &&
    step >= 0 &&
    step < stepCount &&
    Number.isInteger(own) &&
    own >= 0 &&
    own <= 20
    ? { step, own }
    : { step: 0, own: null };
}

function timeLimit(s) {
  const { answerSeconds } = timingFor(s.protocol, s.timing);
  const changes = Object.values(s.timing?.overrides ?? {}).some(
    (t) => t.answerSeconds && t.answerSeconds !== answerSeconds,
  );
  if (!changes) return `本番の配分の制限時間は各回${answerSeconds}秒です。`;
  const first = timingFor(s.protocol, s.timing, 1).answerSeconds;
  return `本番の配分には制限時間があります。第1回は${first}秒です。各回の残り時間は画面で確認できます。`;
}

function sequence(s) {
  if (s.pairedRevision || s.protocol === seniorProtocol) return "";
  const rows = [["練習 2回", "時間制限なし。得点は報酬に含みません。"]];
  if (s.protocol === integratedProtocol && s.mode !== "formal")
    rows.push(["振り返り", "最後に任意の質問が2問あります。"]);
  return `<ol class="tour-sequence">${rows.map(([label, detail]) => `<li><h3>${label}</h3><p>${detail}</p></li>`).join("")}</ol>`;
}

function lesson(s, { step, own }) {
  switch (step) {
    case 0:
      return {
        focus: "decision",
        target: "#tourPicker",
        title: "20点を分ける",
        text:
          "グループ口座に入れる点数を選んでみましょう。残りは個人口座に入ります。" +
          timeLimit(s) +
          (s.protocol === pilotProtocol
            ? "この予備実験では、人数が足りない場合にロボットも参加します。"
            : ""),
        detail: '<output id="tourSplit" aria-live="polite"></output>',
      };
    case 1:
      return {
        focus: "group",
        target: ".group-result",
        title: "全員の配分を確認する",
        text: "グループ口座への割り振りが決まり制限時間がくると、同じグループのメンバー全員がグループ口座にいくら点数を割り振ったかが確認することができます。",
        record: practiceExample(own, s.alpha),
      };
    case 2:
      return {
        focus: "score",
        target: ".result-score",
        title: "得点の確認",
        text: "先ほどの結果をもとに、今回のラウンドであなたが獲得した点数が決定します。<br>点数は次の式で決まります。",
        detail: `<p class="tour-formula"><span>(個人口座への振込)</span><span>+${s.alpha} × (グループ口座への振込額の合計)</span></p>`,
        record: practiceExample(own, s.alpha),
      };
    case 3:
      return {
        focus: "sequence",
        target: ".session-line h1",
        title: "この後の流れ",
        text:
          (s.rounds >= 9
            ? "途中でグループのメンバーが変わることがあります。"
            : "本番でも同じ画面で配分を選びます。") +
          (isPaired(s.protocol) ? "誰が移るかはコンピュータが決めます。" : "") +
          (!s.pairedRevision && s.protocol === integratedProtocol
            ? "直近3回の結果を確認できます。表示IDが変わると、前のIDとの対応は表示されません。"
            : ""),
        detail: sequence(s),
      };
  }
}

export function mountTour(root, s, ui) {
  const state = restore(ui.code);
  const find = (id) => root.querySelector("#" + id);
  const save = () =>
    sessionStorage.setItem(key(ui.code), state.step + "/" + state.own);
  const endLabel =
    s.preStarted !== undefined
      ? "説明を終える"
      : s.pairedRevision || s.protocol === seniorProtocol
        ? "理解問題へ"
        : "練習を始める";
  const times = timingFor(s.protocol, s.timing, 1);
  // Late arrivals can enter a timed quiz at any point in the guide.
  const live = s.prepDeadline
    ? (last = false) =>
        `<div class="tour-live">${ui.clock()}${last ? "" : '<button type="button" id="finishTour">説明を終える</button>'}</div>`
    : () => "";
  let dismiss;
  function showSplit() {
    const own = state.own;
    find("tourSplit").innerHTML =
      `<span>個人口座 <strong>${own == null ? "—" : 20 - own} 点</strong></span><span>グループ口座 <strong>${own ?? "—"} 点</strong></span>`;
    find("tourNext").disabled = own == null;
  }
  function move(step) {
    state.step = step;
    save();
    render();
  }
  function close() {
    dismiss?.();
    dismiss = undefined;
    delete root.dataset.focus;
    root.innerHTML = `<div class="panel tour-break">
      <h1>実験説明</h1>${live()}
      <button type="button" id="tourResume" class="button primary"${s.paused ? " disabled" : ""}>説明を再開</button>
    </div>`;
    if (find("finishTour")) ui.bindFinish();
    find("tourResume").onclick = render;
    find("tourResume").focus();
  }
  function render() {
    dismiss?.();
    const page = lesson(s, state);
    const last = state.step === stepCount - 1;
    root.dataset.focus = page.focus;
    root.innerHTML =
      ui.workspace({
        record: page.record,
        example: state.step === 0 ? state.own : null,
        seconds: page.record ? times.feedbackSeconds : times.answerSeconds,
      }) +
      `
      <aside class="tour-bubble" aria-labelledby="tourTitle">
        <div class="tour-head">
          <h2>実験説明</h2><span>${state.step + 1} / ${stepCount}</span>
          <progress aria-label="実験説明の進行" value="${state.step + 1}" max="${stepCount}"></progress>
          <button type="button" class="button secondary" id="tourClose" aria-label="説明を一時的に閉じる" title="説明を一時的に閉じる"><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button>
        </div>
        ${live(last)}
        <h2 id="tourTitle" tabindex="-1" aria-describedby="tourDescription">${page.title}</h2>
        <div class="tour-copy"><p id="tourDescription">${page.text}</p>${page.detail ?? ""}</div>
        <div class="tour-actions">
          ${state.step ? `<button type="button" class="button secondary" id="tourBack">戻る</button>` : ""}
          ${last ? `<button type="button" id="finishTour" class="button primary">${endLabel}</button>` : `<button type="button" class="button primary" id="tourNext">次へ</button>`}
        </div>
      </aside>`;
    if (state.step === 0) {
      showSplit();
      const buttons = find("tourPicker").querySelectorAll("button");
      for (const button of buttons) {
        button.onclick = () => {
          state.own = Number(button.value);
          save();
          for (const option of buttons) {
            option.toggleAttribute("data-selected", option === button);
            option.setAttribute("aria-pressed", String(option === button));
          }
          showSplit();
        };
      }
    }
    find("tourClose").onclick = close;
    if (find("tourBack")) find("tourBack").onclick = () => move(state.step - 1);
    if (find("tourNext")) find("tourNext").onclick = () => move(state.step + 1);
    if (find("finishTour")) ui.bindFinish();
    ui.observeScore();
    dismiss = spotlight(
      root,
      root.querySelector(page.target),
      root.querySelector(".tour-bubble"),
      close,
    );
  }
  if (s.paused) close();
  else render();
  return () => dismiss?.();
}
