import { practiceExample, practiceOthers } from "../allocation";
import { integratedProtocol, isPaired, seniorProtocol } from "../protocol";
import { timingFor } from "../timing";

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

function schedule(s, roundStrip) {
  const t = timingFor(s.protocol, s.timing);
  const first = timingFor(s.protocol, s.timing, 1);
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
  return `<section class="session-overview">
    <div class="session-line"><h2>第 1 / ${s.rounds} 回</h2>
      <div class="session-status"><span class="round-clock"><span>回答締切まで</span><strong>${first.answerSeconds} 秒</strong>
      <progress aria-label="配分時間の例" value="1" max="1"></progress></span></div>
    </div>${roundStrip({ round: 1, rounds: s.rounds, phase: "open" })}
  </section>
  <div class="panel tour-timing">
    <p>本番は${t.countdownSeconds}秒のカウントダウン後に始まります。配分は各回${t.answerSeconds}秒、結果表示は${t.feedbackSeconds}秒です。</p>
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
    rows.push([
      "練習 2回",
      "時間制限はなく、得点は報酬に含みません。結果を見て次に進みます。",
    ]);
  rows.push([
    paired ? "理解問題 6問" : "理解問題 2問",
    paired
      ? `ルールの確認です。制限時間は${t.quizSeconds}秒です。`
      : "得点の計算を確認します。",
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
  return `<ol class="panel tour-sequence">${rows.map(([label, detail]) => `<li><h3>${label}</h3><p>${detail}</p></li>`).join("")}</ol>`;
}

function lesson(s, { step, own }, ui) {
  switch (step) {
    case 0:
      return {
        focus: "decision",
        title: "20点を分ける",
        text: "グループ口座に入れる点数を選んでみましょう。残りは個人口座に入ります。",
        preview: ui.decision(own),
      };
    case 1:
      return {
        focus: "group",
        title: "5人の配分を見る",
        text: `「あなた」の行が自分の配分です。あなたの${own}点と他の4人の${practiceOthers}点を合わせると、合計は${own + practiceOthers}点です。`,
        preview: ui.results(practiceExample(own)),
      };
    case 2:
      return {
        focus: "score",
        title: "得点を確認する",
        text: `グループ合計${own + practiceOthers}点の0.4倍が、5人それぞれに加わります。あなたの得点は個人口座の${20 - own}点に${((own + practiceOthers) * 4) / 10}点を足した値です。`,
        preview: ui.results(practiceExample(own)),
      };
    case 3:
      return {
        focus: "clock",
        title: "残り時間を見る",
        text:
          "時計は表示例です。本番では時間内に点数を押すと送信され、変更できません。" +
          (isPaired(s.protocol)
            ? "時間切れでは前回の配分（初回は0点）を使います。"
            : "時間切れになると未回答となり、その組の得点は確定しません。"),
        preview: schedule(s, ui.roundStrip),
      };
    case 4:
      return {
        focus: "sequence",
        title: "この後の流れ",
        text:
          (s.rounds >= 9 ? "途中で組のメンバーが変わることがあります。" : "") +
          (isPaired(s.protocol) ? "誰が移るかはコンピュータが決めます。" : "") +
          (s.protocol === integratedProtocol
            ? "直近3回の結果を確認できます。表示IDが変わると、前のIDとの対応は表示されません。"
            : ""),
        preview: sequence(s),
      };
  }
}

export function mountTour(root, s, ui) {
  const state = restore(ui.code);
  root.toggleAttribute("data-paired", isPaired(s.protocol));
  const find = (id) => root.querySelector("#" + id);
  const save = () =>
    sessionStorage.setItem(key(ui.code), state.step + "/" + state.own);
  const endLabel =
    s.protocol === seniorProtocol ? "理解問題へ" : "練習を始める";
  const disabled = s.paused ? " disabled" : "";
  // The instructor may already have opened a shared quiz for a late arrival.
  const live = Boolean(s.prepDeadline);
  function showSplit() {
    const own = state.own;
    find("tourSplit").innerHTML =
      `<span>個人口座 <strong>${own == null ? "—" : 20 - own} 点</strong></span><span>グループ口座 <strong>${own ?? "—"} 点</strong></span>`;
    find("tourNext").disabled = s.paused || own == null;
  }
  function move(step) {
    state.step = step;
    save();
    render();
  }
  function render() {
    const page = lesson(s, state, ui);
    const last = state.step === 4;
    root.dataset.focus = page.focus;
    root.innerHTML = `
      ${live ? `<div class="tour-live">${ui.clock()}<button id="finishTour"${disabled}>説明を終える</button></div>` : ""}
      <header class="tour-heading"><h1>実験説明</h1><span>${state.step + 1} / 5</span>
        <progress aria-label="実験説明の進行" value="${state.step + 1}" max="5"></progress>
      </header>
      <div class="tour-body">
        <div class="tour-cue">
          <h2 id="tourTitle" tabindex="-1">${page.title}</h2>
          ${page.text ? `<p>${page.text}</p>` : ""}
          ${state.step === 0 ? '<p class="tour-note">ここでは選び直せます。選んだ点数は送信されません。</p>' : ""}
        </div>
        <div class="tour-preview">${page.preview}</div>
        <div class="tour-actions">
          ${state.step ? `<button type="button" class="button secondary" id="tourBack"${disabled}>戻る</button>` : ""}
          ${last ? (live ? "" : `<button type="button" id="finishTour" class="button primary"${disabled}>${endLabel}</button>`) : `<button type="button" class="button primary" id="tourNext"${disabled}>次へ</button>`}
        </div>
      </div>`;
    if (find("tourPicker")) {
      showSplit();
      for (const button of find("tourPicker").querySelectorAll("button")) {
        button.onclick = () => {
          if (s.paused) return;
          state.own = Number(button.value);
          save();
          for (const option of find("tourPicker").querySelectorAll("button")) {
            option.toggleAttribute("data-selected", option === button);
            option.setAttribute("aria-pressed", String(option === button));
          }
          showSplit();
        };
      }
    }
    if (find("tourBack")) find("tourBack").onclick = () => move(state.step - 1);
    if (find("tourNext")) find("tourNext").onclick = () => move(state.step + 1);
    if (find("finishTour")) ui.bindFinish();
    requestAnimationFrame(() => {
      if (!root.isConnected) return;
      find("tourTitle").focus({ preventScroll: true });
      const bounds = root.getBoundingClientRect();
      if (bounds.top < 0 || bounds.bottom > window.innerHeight)
        root.scrollIntoView({ block: "start" });
    });
  }
  render();
}
