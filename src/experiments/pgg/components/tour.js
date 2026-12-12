import { practiceExample, practiceOthers } from "../allocation";
import { integratedProtocol, isPaired, seniorProtocol } from "../protocol";
import { timingFor } from "../timing";
import { spotlight } from "./tour-spotlight";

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
    step < 5 &&
    Number.isInteger(own) &&
    own >= 0 &&
    own <= 20
    ? { step, own }
    : { step: 0, own: null };
}

function schedule(s) {
  const t = timingFor(s.protocol, s.timing);
  const labels = {
    answerSeconds: "配分",
    feedbackSeconds: "結果表示",
    forecastSeconds: "予想",
    noticeSeconds: "お知らせ",
  };
  const exceptions = Object.entries(s.timing?.overrides ?? {})
    .map(
      ([n, fields]) =>
        `<li>第${Number(n)}回は${Object.entries(fields)
          .map(([k, v]) => labels[k] + Number(v) + "秒")
          .join("、")}</li>`,
    )
    .join("");
  return `<div class="tour-timing">
    <p>開始前のカウントダウンは${t.countdownSeconds}秒。配分は各回${t.answerSeconds}秒、結果表示は${t.feedbackSeconds}秒です。</p>
    ${
      isPaired(s.protocol)
        ? `<p>一部の回では配分前に、他の4人の配分の平均を${t.forecastSeconds}秒以内に予想します。差が1点以内なら5点（10円）が加わり、未回答では加点されません。お知らせは${t.noticeSeconds}秒間です。</p>
      <p>2回続けて通信が途切れると、直前の最大4回の平均を整数に丸めて使います。再接続した次の回から自分で選べます。</p>`
        : ""
    }
    ${exceptions ? `<details open><summary>時間が異なる回</summary><ul>${exceptions}</ul></details>` : ""}
  </div>`;
}

function sequence(s) {
  const t = timingFor(s.protocol, s.timing);
  const paired = isPaired(s.protocol);
  const rows = [];
  if (s.protocol !== seniorProtocol)
    rows.push(["練習 2回", "時間制限なし。得点は報酬に含みません。"]);
  rows.push([
    paired ? "理解問題 6問" : "理解問題 2問",
    paired ? `制限時間は${t.quizSeconds}秒です。` : "得点の計算を確認します。",
  ]);
  if (s.single || s.conditional)
    rows.push([
      "事前課題",
      paired
        ? `${t.preSeconds}秒を過ぎても提出できます。抽選で1人は他の4人の平均に応じた条件表、4人は1回分の回答を使います。条件表の欄の間は直線で補います。1点5円です。`
        : [
            s.single ? "1回だけの場合の配分" : null,
            s.conditional ? "他の4人の平均に応じた配分" : null,
          ]
            .filter(Boolean)
            .join("と") + "を選びます。",
    ]);
  rows.push([
    `本番 ${s.rounds}回`,
    paired
      ? "1点2円です。終了時に報酬の内訳を表示し、合計金額だけを四捨五入します。"
      : "毎回20点を配分し、結果を確認します。",
  ]);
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
        text: "グループ口座に入れる点数を選んでみましょう。残りは個人口座に入ります。",
        detail:
          '<output id="tourSplit" aria-live="polite"></output><p class="tour-note">ここでは選び直せます。点数は送信されません。</p>',
      };
    case 1:
      return {
        focus: "group",
        target: ".group-result",
        title: "5人の配分を見る",
        text: `「あなた」の行が自分の配分です。あなたの${own}点と他の4人の${practiceOthers}点を合わせると、合計は${own + practiceOthers}点です。`,
        record: practiceExample(own),
      };
    case 2:
      return {
        focus: "score",
        target: ".result-score",
        title: "得点を確認する",
        text: `グループ合計${own + practiceOthers}点の0.4倍が、5人それぞれに加わります。あなたの得点は個人口座の${20 - own}点に${((own + practiceOthers) * 4) / 10}点を足した値です。`,
        record: practiceExample(own),
      };
    case 3:
      return {
        focus: "clock",
        target: ".session-status .round-clock",
        title: "残り時間を見る",
        text:
          "時計は表示例です。本番では点数を押すと送信され、変更できません。" +
          (isPaired(s.protocol)
            ? "時間切れでは前回の配分（初回は0点）を使います。"
            : "時間切れになると未回答となり、その組の得点は確定しません。"),
        detail: schedule(s),
      };
    case 4:
      return {
        focus: "sequence",
        target: ".session-line h1",
        title: "この後の流れ",
        text:
          `本番は全${s.rounds}回です。` +
          (s.rounds >= 9 ? "途中で組のメンバーが変わることがあります。" : "") +
          (isPaired(s.protocol) ? "誰が移るかはコンピュータが決めます。" : "") +
          (s.protocol === integratedProtocol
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
    s.protocol === seniorProtocol ? "理解問題へ" : "練習を始める";
  const times = timingFor(s.protocol, s.timing, 1);
  // Late arrivals can enter a timed quiz at any point in the guide.
  const live = s.prepDeadline
    ? () =>
        `<div class="tour-live">${ui.clock()}<button type="button" id="finishTour">説明を終える</button></div>`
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
    const page = lesson(s, state, ui);
    const last = state.step === 4;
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
          <h2>実験説明</h2><span>${state.step + 1} / 5</span>
          <progress aria-label="実験説明の進行" value="${state.step + 1}" max="5"></progress>
          <button type="button" class="button secondary" id="tourClose" aria-label="説明を一時的に閉じる" title="説明を一時的に閉じる"><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button>
        </div>
        ${live()}
        <h2 id="tourTitle" tabindex="-1" aria-describedby="tourDescription">${page.title}</h2>
        <div class="tour-copy"><p id="tourDescription">${page.text}</p>${page.detail ?? ""}</div>
        <div class="tour-actions">
          ${state.step ? `<button type="button" class="button secondary" id="tourBack">戻る</button>` : ""}
          ${last ? (s.prepDeadline ? "" : `<button type="button" id="finishTour" class="button primary">${endLabel}</button>`) : `<button type="button" class="button primary" id="tourNext">次へ</button>`}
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
