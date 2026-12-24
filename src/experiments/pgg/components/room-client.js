import { keepDemoSeries } from "@/lib/experiment-series";
import {
  consentFor,
  protocolNames,
  professorProtocol,
  seniorProtocol,
  minParticipants,
  pilotProtocol,
  pilotTotal,
  integratedProtocol,
  isPaired,
  studyWindows,
} from "../protocol";
import { showConsentForm } from "../consent";
import { mountTour, clearTour } from "./tour";
import { demoHref, demoSessionKey } from "../demo";
import { mountPreTask, preTaskForm } from "./pre-task";
import { studentReentryHref } from "@/lib/room-navigation";
import { api as platformApi } from "@/lib/client";
import {
  exchangeNotice,
  exchangeTable,
  surveyForm,
  waitingScreen,
} from "./paired-screens";
export function mountPgg(
  root,
  {
    code,
    role,
    selection,
    series,
    onPilotDone,
    deferDemoPayment,
    onRestart,
    demoSession,
    studentStore,
    report,
  },
) {
  const lifetime = new AbortController();
  const $ = (id) => root.querySelector("#" + id),
    view = $("view"),
    err = $("error");
  const teacher = role === "teacher",
    demo = role === "demo";
  let protocol = demo ? selection.protocol : professorProtocol;
  const storeKey = demo ? demoSessionKey(selection) : null;
  const session = demoSession ?? {
    code: demo ? sessionStorage.getItem(storeKey) || "" : code,
  };
  let mode = demo ? "demo" : "practice",
    last = null,
    pendingChoice = null,
    timer = null;
  let activeRead = null,
    watching = false,
    connectionError = "";
  let clockEnd = null,
    clockTick = null;
  let unmountTour, unmountPreTask;
  let demoOverview = false,
    draft = null;
  let regroupingStartedAt = null;
  let ownHistory = [],
    monitor = null;

  const esc = (v) =>
    String(v ?? "未設定").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
  const btn = (id, label) => '<button id="' + id + '">' + label + "</button>";
  const preTaskTitle = "1回だけの課題";
  const payoffFormula = (alpha) =>
    `<p class="decision-formula"><span>得点 ＝ 個人口座の点数</span> <span>＋ グループ口座の合計 × ${alpha}</span></p>`;
  // One in-flight action per view. The toolbar and task share a room revision.
  function busy(value) {
    view.inert = value;
    const arm = $("demoArm");
    if (arm) arm.disabled = value || arm.hasAttribute("data-locked");
    if (value) view.setAttribute("aria-busy", "true");
    else view.removeAttribute("aria-busy");
  }
  function click(id, fn) {
    const button = $(id);
    const activate = async (event) => {
      event.preventDefault();
      if (view.inert || button.disabled || button.hasAttribute("aria-busy"))
        return;
      busy(true);
      err.textContent = "";
      const original = button.textContent;
      button.disabled = true;
      button.setAttribute("aria-busy", "true");
      button.textContent = "処理中…";
      try {
        await fn();
      } catch (e) {
        err.textContent = e.message;
        err.scrollIntoView({ block: "nearest" });
      } finally {
        busy(false);
        button.removeAttribute("aria-busy");
        button.textContent = original;
        button.disabled =
          button.id === "enter" && showConsentForm && !$("agree")?.checked;
        if (id === "advance" && button.isConnected && last)
          updateHostCounts(last);
      }
    };
    if (button.form && button.type === "submit")
      button.form.onsubmit = activate;
    else button.onclick = activate;
  }
  function consentTerms(values) {
    const fields = [
      ["responsible", "研究責任者", "氏名・所属"],
      ["ethics", "倫理審査", "審査機関・承認内容"],
      ["payment", "報酬・換算", "報酬の有無・得点の換算方法"],
      ["contact", "問い合わせ", "研究に関する連絡先"],
      ["retention", "保管・利用期間", "記録の保管期間・利用期間"],
      ["withdrawal", "撤回後の記録の取扱い", "参加を撤回した場合の記録の扱い"],
    ];
    const rows = fields
      .map(
        ([key, label, example]) =>
          `<div><dt>${label}</dt><dd>${esc(values ? values[key] || "承認・設定待ち" : example)}</dd></div>`,
      )
      .join("");
    return `<details open><summary>研究の実施条件</summary>
      ${values ? "" : "<p>以下は記入項目の見本です。研究用ルームでは、その研究で承認された内容を表示します。</p>"}
      <dl class="terms">${rows}</dl></details>`;
  }

  function entryData() {
    return showConsentForm
      ? { agree: true, version: consentFor(protocol) }
      : { consentMode: "external" };
  }
  async function api(op, data = {}, signal) {
    if (op === "demo")
      return platformApi(
        "/api/pgg/rooms",
        {
          mode: "demo",
          ...entryData(),
          protocol,
          size: selection.size,
          alpha: selection.alpha,
          ...(protocol === professorProtocol
            ? { rounds: selection.rounds }
            : {}),
          timing: selection.timing,
        },
        signal,
      );
    const code = data.code || session.code;
    return platformApi(
      "/api/rooms/" +
        code +
        "/pgg?session=" +
        (teacher ? "teacher" : "student") +
        (demo ? "&demo=1" : ""),
      { op, ...data },
      signal,
    );
  }
  function end(message, href = "/", label = "参加者トップへ") {
    unmountTour?.();
    unmountPreTask?.();
    scoreObserver.disconnect();
    watching = false;
    clearTimeout(timer);
    clearTimeout(clockTick);
    clockEnd = null;
    activeRead?.abort();
    activeRead = null;
    last = null;
    draft = null;
    studentStore?.discard("pgg");
    ownHistory = [];
    monitor?.hide();
    $("participation").hidden = true;
    if (demo && !onRestart) sessionStorage.removeItem(storeKey);
    clearTour(session.code);
    view.innerHTML =
      "<h1>" +
      esc(message) +
      '</h1><a class="button secondary return-link" href="' +
      href +
      '">' +
      label +
      "</a>";
  }
  function banner() {
    root.dataset.mode = mode;
    $("mode").hidden = !teacher && !demo;
    $("mode").textContent = demo
      ? "デモ"
      : mode === "formal"
        ? "研究用ルーム"
        : "予備実験用ルーム";
  }
  function participationTerms() {
    const practice = !isPaired(protocol)
      ? "報酬に含まれない練習が2回あります。"
      : "";
    const optional = isPaired(protocol)
      ? "終了後に任意の質問が2問あります。"
      : "";
    return (
      `<p>${practice}本番には制限時間があります。${optional}</p>` +
      (isPaired(protocol)
        ? `<h3>報酬と中止時の扱い</h3>
       <p>${protocol === pilotProtocol ? "事前課題は1点1円、本番は1点0.25円です。" : "事前課題は1点5円、本番は1点2円です。"}予想と実際の差が1点以内なら1回10円が加わります。時間切れや通信切断では配分が自動で決まります。途中で中止した場合も、その後の配分は自動となり、報酬は中止までの分です。</p>`
        : "")
    );
  }
  const loading = '<p role="status">読み込んでいます…</p>';
  let createdDemo = false;
  async function startDemo() {
    const room = await api("demo", {}, lifetime.signal);
    if (lifetime.signal.aborted) return;
    createdDemo = true;
    session.code = room.code;
    if (!demoSession) sessionStorage.setItem(storeKey, room.code);
    view.innerHTML = loading;
    await refresh();
  }
  function entryScreen() {
    unmountTour?.();
    unmountPreTask?.();
    scoreObserver.disconnect();
    banner();
    $("participation").hidden = true;
    if (!demo) {
      end(
        "再入室してください。",
        studentReentryHref(series ?? code),
        "入室画面へ",
      );
      return;
    }
    if (!showConsentForm) {
      if (createdDemo) {
        end("デモに接続できませんでした。", demoHref(selection), "実験設定へ");
        return;
      }
      view.innerHTML = loading;
      // Let a discarded Strict Mode mount clean up before creating a room.
      queueMicrotask(async () => {
        if (lifetime.signal.aborted) return;
        try {
          await startDemo();
        } catch (e) {
          if (lifetime.signal.aborted) return;
          err.textContent = e.message;
          view.innerHTML = btn("retryDemo", "再試行");
          click("retryDemo", entryScreen);
        }
      });
      return;
    }
    view.innerHTML = `
 <section class="hero"><div><h1>${demo && !isPaired(protocol) ? "公共財ゲーム" : "研究参加のご案内"}</h1>
 <div class="facts"><span>1組 5 人</span><span>持ち点 20 点</span><span id="roundCount">${demo ? selection.rounds + " 回" : ""}</span></div></div>
 <div class="coins" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div></section>
 <div class="columns"><section class="panel reading"><h2>研究参加の同意書</h2>
 <p>毎回、持ち点20点を個人口座とグループ口座に配分します。この研究では、組の構成が点数の配分にどう影響するかを調べます。実験中に組が変わる場合があります。</p>
 <h3>負担と中止</h3><p>意思決定に疲労や心理的負担を感じることがあります。参加は任意で、いつでも中止できます。不参加による不利益はありません。</p>
 <div id="participationTerms">${demo ? participationTerms() : ""}</div>
 <h3>記録と共有</h3><p>実験中は組内で全員の配分を匿名で共有します。正式な実験では、教員が学籍番号・ニックネームと各回の拠出・得点を確認できます。</p>
 <div id="roomTerms">${demo ? consentTerms() : ""}</div>
 </section>
 <section class="panel entry"><h2>${demo ? "参加の確認" : "ルームに参加"}</h2>
  <label class="check" for="agree"><input type="checkbox" id="agree">説明を読み、${demo ? "デモの利用" : "参加"}に同意します</label>
 ${btn("enter", "同意して実験説明へ")}${btn("no", "同意せず終了")}</section></div>`;
    const agree = $("agree");
    $("enter").disabled = true;
    agree.onchange = () => {
      $("enter").disabled = !agree.checked;
    };
    click("no", () =>
      end("参加を終了しました", demoHref(selection), "実験設定へ"),
    );
    click("enter", async () => {
      if (agree.checked) await startDemo();
    });
  }
  function allocationButtons(chosen, locked, selectOnly = false) {
    return Array.from(
      { length: 21 },
      (_, v) =>
        `<button ${selectOnly ? 'type="button" aria-pressed="' + (chosen === v) + '"' : 'type="submit" name="value"'} value="${v}"${chosen === v ? " data-selected" : ""}${locked ? " disabled" : ""}>${v}</button>`,
    ).join("");
  }
  function amountPicker(s) {
    const form = $("picker"),
      practice = s.stage === "practice";
    const round = practice ? s.practiceRound : s.round,
      op = practice ? "practiceRound" : "vote";
    const pending =
      pendingChoice?.round === round && pendingChoice.op === op
        ? pendingChoice
        : null;
    const locked = s.automatic || s.paused || s.submitted || Boolean(pending);
    const chosen = s.submitted ? s.submittedValue : pending?.value;
    form.innerHTML = allocationButtons(chosen, locked);
    if (pending) form.setAttribute("aria-busy", "true");
    form.onsubmit = async (event) => {
      event.preventDefault();
      if (
        view.inert ||
        locked ||
        !event.submitter ||
        event.submitter.disabled ||
        pendingChoice
      )
        return;
      const value = Number(event.submitter.value);
      const choice = { op, round, value, finished: false };
      busy(true);
      pendingChoice = choice;
      event.submitter.setAttribute("data-selected", "");
      form.setAttribute("aria-busy", "true");
      for (const button of form.elements) button.disabled = true;
      err.textContent = "";
      const request = new AbortController();
      const timeout = setTimeout(() => request.abort(), 10000);
      try {
        await api(op, { round, value }, request.signal);
      } catch (e) {
        if (pendingChoice === choice)
          err.textContent = e.status ? e.message : "送信状況を確認しています…";
      } finally {
        clearTimeout(timeout);
        if (pendingChoice === choice) {
          choice.finished = true;
          await refresh();
        }
        busy(false);
      }
    };
  }
  function points(value, missing = "未確定") {
    return value == null ? missing : `${value}<small> 点</small>`;
  }
  function scoreFormula(f, alpha) {
    const value = (n) => (n == null ? "-" : n + "点");
    const privatePoints = value(f?.own == null ? null : 20 - f.own);
    const groupTotal = value(f?.total);
    const score = f && f.score == null ? "未確定" : value(f?.score);
    const scoreDigits = score.replace(/\D/g, "").length;
    const factorLength = String(alpha).length;
    return `<p class="score-formula" style="--score-digits: ${scoreDigits}; --factor-length: ${factorLength}" role="math" aria-label="あなたの得点 ${score} ＝ 個人口座への振込 ${privatePoints} ＋ ${alpha} × グループ口座の合計 ${groupTotal}">
      <span class="score-values"><strong>${score}</strong> <span class="score-operator">=</span> <span>(${privatePoints})</span> <span class="score-operator">+</span> <span class="score-factor">${alpha}</span> <span class="score-operator">×</span> <span>(${groupTotal})</span></span>
      <span class="score-labels"><span>あなたの得点</span><span>個人口座への振込</span><span>グループ口座の合計</span></span>
    </p>`;
  }
  // Each operator bisects the visible gap, even when an amount gains a digit.
  const scoreObserver = new ResizeObserver(() => {
    const row = view.querySelector(".score-values");
    if (!row) return;
    const { left } = row.getBoundingClientRect();
    for (const sign of row.querySelectorAll(".score-operator")) {
      const before = sign.previousElementSibling.getBoundingClientRect();
      const after = sign.nextElementSibling.getBoundingClientRect();
      sign.style.left = (before.right + after.left) / 2 - left + "px";
    }
  });
  function observeScore() {
    scoreObserver.disconnect();
    for (const el of view.querySelectorAll(
      ".score-values, .score-values > :not(.score-operator)",
    ))
      scoreObserver.observe(el);
  }
  function memberChart(s) {
    const f = s.feedback;
    const opening =
      s.openingGroup ??
      (s.practiceHistory || s.stage === "tour"
        ? practiceGroup(s.protocol)
        : null);
    const members = f
      ? Object.entries(f.members || {})
      : (opening?.labels ?? []).map((label) => [label, null]);
    if (!members.length) return "";
    const ownLabel = f ? f.ownLabel : opening.ownLabel;
    // New rooms receive participant-specific letters, including gaps after a departure.
    let peerIndex = 0;
    const rows = members
      .sort(([a], [b]) => a.localeCompare(b, "ja"))
      .map(([id, value]) => {
        const mine = id === ownLabel;
        const name = mine
          ? "あなた"
          : "メンバー" +
            (s.pairedRevision && s.stage !== "tour"
              ? esc(id)
              : "ABCD"[peerIndex++]);
        return { mine, name, value };
      })
      .sort((a, b) =>
        s.pairedRevision
          ? Number(b.mine) - Number(a.mine) || a.name.localeCompare(b.name)
          : (b.value ?? -1) - (a.value ?? -1),
      )
      .map(({ mine, name, value }) => {
        return `<li class="member-row${mine ? " mine" : ""}">
   <span class="member-id">${name}</span>
   <span class="bar-track" aria-hidden="true">${value == null ? "" : `<i style="width:${value * 5}%"></i>`}</span>
   <strong>${points(value, f ? "欠測" : "-")}</strong></li>`;
      })
      .join("");
    return `<p class="chart-caption" id="memberCaption"><span>同じグループのメンバーが、</span><span>グループ口座に振り込んだ点数一覧</span></p>
    <ul class="member-chart" aria-labelledby="memberCaption">${rows}</ul>`;
  }
  function feedback(s) {
    const f = s.feedback;
    const title = f ? `第${s.previous}回の結果` : "結果";
    const heading =
      s.recent?.length > 1
        ? `<div class="review-rounds" role="group" aria-label="直近の結果"><h2>結果</h2>${[
            ...s.recent,
          ]
            .reverse()
            .map(
              ({ round }) =>
                `<button type="button" class="button small-button ${round === s.previous ? "primary" : "secondary"}" data-review="${round}" aria-pressed="${round === s.previous}">第${round}回</button>`,
            )
            .join("")}</div>`
        : `<div class="result-heading"><h2>結果</h2>${f ? `<span>第${s.previous}回</span>` : ""}</div>`;
    const score = scoreFormula(f, s.alpha);
    const chart = memberChart(s);
    if (isPaired(s.protocol) && ["open", "forecast"].includes(s.phase))
      return `<section class="round-results previous-results" aria-label="${title}">${heading}${score}${chart}</section>`;
    const breakdown = `<div class="result-columns"><div class="result-score">
     ${score}${f && f.score == null ? "<p>グループ内に未回答があります。</p>" : ""}
     </div><div class="group-result">
     <dl class="group-stats"><div><dt>合計</dt><dd>${points(f?.total, f ? "未確定" : "-")}</dd></div><div><dt>平均</dt><dd>${points(f?.mean, f ? "未確定" : "-")}</dd></div></dl>
     ${chart}</div></div>`;
    return `<section class="round-results" aria-label="${title}">${heading}${breakdown}<section id="personalHistory" class="personal-history"><h3 id="historyTitle">自分の記録</h3><div class="history-content" role="region" tabindex="0" aria-labelledby="historyTitle">${s.stage === "tour" ? historyTable(f ? [f] : []) : ""}</div></section></section>`;
  }
  function bindReview(s) {
    observeScore();
    for (const button of view.querySelectorAll("[data-review]")) {
      button.onclick = () => {
        const snap = s.recent.find(
          (r) => r.round === Number(button.dataset.review),
        );
        button.closest(".round-results").outerHTML = feedback({
          ...s,
          previous: snap.round,
          feedback: snap,
        });
        bindReview(s);
        void bindHistory(s);
        view
          .querySelector('[data-review="' + snap.round + '"]')
          .focus({ preventScroll: true });
      };
    }
  }
  function historyTable(rows) {
    return (
      '<table aria-labelledby="historyTitle"><thead><tr><th scope="col">回</th><th scope="col">グループ口座への配分</th><th scope="col">得点</th></tr></thead><tbody>' +
      rows
        .map(
          (r) =>
            `<tr><th scope="row">${r.round}</th><td>${r.own ?? "欠測"}</td><td>${r.score ?? "未確定"}</td></tr>`,
        )
        .join("") +
      "</tbody></table>"
    );
  }
  async function bindHistory(s) {
    const panel = $("personalHistory");
    if (!panel) return;
    const content = panel.querySelector(".history-content");
    if (s.practiceHistory) {
      content.innerHTML = historyTable(s.practiceHistory);
      return;
    }
    try {
      const after = ownHistory.at(-1)?.round || 0;
      if (after + 1 === s.previous && s.feedback) {
        ownHistory.push({
          round: s.previous,
          own: s.feedback.own,
          score: s.feedback.score,
        });
      } else if (after < s.previous) {
        content.textContent = "読み込み中…";
        const rows = await api("personalHistory", { after });
        if (!panel.isConnected) return;
        ownHistory.push(...rows);
      }
      content.innerHTML = historyTable(
        ownHistory.filter((r) => r.round <= s.previous).reverse(),
      );
    } catch {
      if (!panel.isConnected) return;
      content.innerHTML = '<button type="button">もう一度試す</button>';
      content.firstElementChild.onclick = () => bindHistory(s);
    }
  }
  function roundStrip(s) {
    const steps = Array.from({ length: s.rounds }, (_, i) => {
      const n = i + 1,
        done = n < s.round || (n === s.round && s.phase === "done");
      return `<li class="round-step${done ? " done" : ""}"${n === s.round && !done ? ' aria-current="step"' : ""}><span>${n}</span></li>`;
    }).join("");
    return `<ol class="round-strip"${s.practiceHistory ? " data-practice" : ""} aria-label="ラウンドの進行">${steps}</ol>`;
  }
  function confirmAction(title, detail, label) {
    const dialog = $("confirmation");
    $("confirmTitle").textContent = title;
    $("confirmDetail").textContent = detail;
    $("confirmAction").textContent = label;
    dialog.returnValue = "";
    dialog.showModal();
    return new Promise((resolve) =>
      dialog.addEventListener(
        "close",
        () => resolve(dialog.returnValue === "confirm"),
        { once: true },
      ),
    );
  }
  function poll() {
    if (watching && !activeRead) void refresh();
  }
  function timeLeft(s) {
    return s.paused
      ? s.remaining * 1000
      : Math.max(0, clockEnd - performance.now());
  }
  function countdown(s, label, max, preview = false) {
    const seconds = preview ? max : timeLeft(s) / 1000;
    const id = preview ? "exampleClock" : "clock";
    const bar = max
      ? `<progress id="${id}Bar" max="${max}" value="${seconds}" aria-labelledby="${id}Label"></progress>`
      : "";
    return `<span class="round-clock"><span id="${id}Label">${label}</span> <strong ${preview ? "" : 'role="timer"'} aria-labelledby="${id}Label" id="${id}Value">${Math.ceil(seconds)} 秒</strong>${bar}</span>`;
  }
  function clockMarkup(s) {
    if (s.practiceHistory)
      return '<span class="round-clock"><span>時間制限</span> <strong>なし</strong></span>';
    if (
      s.prepDeadline &&
      (teacher || s.stage === "pre" || s.stage === "quiz" || s.stage === "tour")
    )
      return s.preStarted !== undefined
        ? countdown(s, "事前課題の残り時間", s.preSeconds)
        : countdown(s, "理解問題の残り時間", s.quizSeconds);
    const preview = s.stage === "tour";
    if (
      s.phase === "lobby" ||
      (!preview && s.deadline == null && s.remaining == null)
    )
      return "";
    const label =
      s.phase === "countdown"
        ? "第1回開始まで"
        : s.phase === "open"
          ? "回答締切まで"
          : s.round === s.rounds
            ? "終了まで"
            : "次のラウンドまで";
    return countdown(
      s,
      s.phase === "forecast"
        ? "予想締切まで"
        : s.phase === "notice"
          ? "予想開始まで"
          : label,
      s.phaseSeconds,
      preview,
    );
  }
  function tickClock(s) {
    clearTimeout(clockTick);
    if (s.deadline == null && s.remaining == null && !s.prepDeadline) return;
    const ms = timeLeft(s),
      seconds = Math.ceil(ms / 1000),
      value = $("clockValue");
    if (value && value.textContent !== seconds + " 秒")
      value.textContent = seconds + " 秒";
    const bar = $("clockBar");
    if (bar) bar.value = ms / 1000;
    if (!s.paused && ms > 0)
      clockTick = setTimeout(() => tickClock(s), Math.min(ms + 5, 125));
    if (!ms && s.phase === "open") {
      for (const el of view.querySelectorAll("#picker button"))
        el.disabled = true;
    }
  }
  window.addEventListener("online", poll, { signal: lifetime.signal });
  document.addEventListener(
    "visibilitychange",
    () => {
      if (!document.hidden) poll();
    },
    { signal: lifetime.signal },
  );
  async function refresh() {
    if (lifetime.signal.aborted) return;
    watching = true;
    clearTimeout(timer);
    activeRead?.abort();
    const request = new AbortController();
    activeRead = request;
    const timeout = setTimeout(() => request.abort(), 10000);
    let delay = 1800;
    try {
      const {
        serverTime,
        monitor: groups,
        ...s
      } = await api(
        teacher ? "host" : "state",
        demoOverview ? { monitor: true } : {},
        request.signal,
      );
      if (activeRead !== request) return;
      if (
        onPilotDone &&
        s.phase === "done" &&
        s.protocol === pilotProtocol &&
        s.payment &&
        s.round === 24
      ) {
        const rows = await api("demoPayments", {}, request.signal);
        if (activeRead !== request || lifetime.signal.aborted) return;
        onPilotDone(rows);
      }
      if (deferDemoPayment && s.protocol === pilotProtocol)
        s.deferPayment = true;
      clockEnd =
        (s.deadline ?? s.prepDeadline) == null
          ? null
          : performance.now() +
            ((s.deadline ?? s.prepDeadline) - serverTime) * 1000;
      if (connectionError && err.textContent === connectionError)
        err.textContent = "";
      connectionError = "";
      const pastChoice =
        pendingChoice &&
        (pendingChoice.op === "practiceRound"
          ? s.stage !== "practice" || s.practiceRound !== pendingChoice.round
          : s.phase !== "open" ||
            s.round !== pendingChoice.round ||
            s.submitted);
      const reconcile = pendingChoice?.finished || pastChoice;
      if (reconcile) pendingChoice = null;
      if (err.textContent === "送信状況を確認しています…")
        err.textContent = pastChoice
          ? ""
          : "送信できませんでした。点数をもう一度選んでください。";
      if (reconcile || JSON.stringify(s) !== JSON.stringify(last)) {
        if (demo && last && s.phase !== last.phase && $("confirmation").open)
          $("confirmation").close();
        if (!teacher) student(s);
        else {
          if (!last || s.rev !== last.rev) hostRoom(s);
          updateHostCounts(s);
        }
        last = s;
      }
      if (groups && (teacher || demoOverview)) {
        if (!monitor) {
          const { createTeacherDashboard } = await import("./dashboard.js");
          if (activeRead !== request) return;
          monitor = createTeacherDashboard(
            (n) => api("roundResults", { round: n }),
            esc,
            $,
            demo,
          );
        }
        monitor.update(groups);
      }
      tickClock(s);
      if (
        s.phase === "done" &&
        (!isPaired(s.protocol) ||
          (teacher &&
            !(
              (s.pairedRevision ||
                (s.protocol === integratedProtocol && s.mode === "practice")) &&
              !s.released
            )) ||
          s.payment)
      )
        watching = false;
    } catch (e) {
      if (activeRead !== request) return;
      if (demo && e.status === 404) {
        watching = false;
        clearTour(session.code);
        restartDemo();
        return;
      }
      if (e.status === 401) {
        watching = false;
        if (teacher) {
          end(
            "教員ルームに再入室してください。",
            "/teacher?code=" + (series ?? session.code),
            "教員再入室",
          );
        } else {
          if (demo) {
            if (!demoSession) sessionStorage.removeItem(storeKey);
            session.code = "";
          }
          entryScreen();
        }
        return;
      }
      if (e.status === 403) {
        end(e.message, teacher ? "/teacher" : "/", "入口に戻る");
        return;
      }
      connectionError = "接続を確認しています…";
      err.textContent = connectionError;
      delay = 3500;
    } finally {
      clearTimeout(timeout);
      if (activeRead === request) {
        activeRead = null;
        if (watching) {
          let next = (document.hidden ? 10000 : delay) + Math.random() * 400;
          if (
            !connectionError &&
            !document.hidden &&
            clockEnd !== null &&
            !(last?.phase === "lobby" && clockEnd <= performance.now())
          ) {
            next = Math.min(
              next,
              Math.max(0, clockEnd - performance.now()) +
                100 +
                Math.random() * 200,
            );
          }
          timer = setTimeout(poll, next);
        }
      }
    }
  }
  function regroupMessage(round) {
    return `${round}回目: グループのメンバーが変わりました。引き続きを回答をすすめてください。`;
  }
  function decisionPanel(s) {
    const first = s.round === 1 && !s.practiceHistory && s.stage !== "tour";
    const announcement = first
      ? "1回目: グループが決定しました。回答を始めてください"
      : s.showRegroupNotice && isPaired(s.protocol)
        ? s.pairedRevision
          ? exchangeNotice
          : regroupMessage(s.round)
        : "";
    const picker =
      s.stage === "tour"
        ? `<div id="tourPicker" class="grid" role="group" aria-label="グループ口座への配分の例">${allocationButtons(s.example, false, true)}</div>`
        : '<form class="grid" aria-label="グループ口座に配分する点数" id="picker"></form>';
    return `<section class="panel decision"><h2>グループ口座に何点配分しますか？</h2>
  <p class="decision-hint"${announcement ? ' role="status"' : ""}>${s.automatic ? "この回は自動入力です。次の回から自分で選べます。" : s.submitted ? `${s.submittedValue} 点を送信しました。` : announcement || "選んだ点数が送信され、残りは個人口座に入ります。"}</p>
  ${picker}
  ${payoffFormula(s.alpha)}
  ${s.practiceHistory ? `<p>練習では他の4人の配分は合計${s.practiceOthers}点です。${s.practiceRound === 1 ? "練習の得点は本実験に含めません。" : ""}</p>` : ""}</section>`;
  }
  function practiceGroup(protocol) {
    // Use the same ID format as the study, with separate practice identities.
    const labels = isPaired(protocol)
      ? ["紅", "藍", "灰", "藤", "桜"]
      : Array.from({ length: 5 }, (_, i) => String(i + 1).padStart(10, "0"));
    return { labels, ownLabel: labels[0] };
  }
  function practiceResult(protocol, record, index) {
    const { labels, ownLabel } = practiceGroup(protocol);
    const total = record.own + record.others;
    const members = record.peerAmounts
      ? Object.fromEntries(
          [record.own, ...record.peerAmounts].map((v, i) => [labels[i], v]),
        )
      : null;
    return {
      ...record,
      round: index + 1,
      total,
      mean: total / 5,
      members,
      ownLabel,
    };
  }
  // Practice is self-paced in the lobby. Only the view uses round phases.
  function roundView(s) {
    if (s.stage !== "practice" && s.stage !== "practiceFeedback") return s;
    const practiceHistory = s.practiceRounds
      .map((record, index) => practiceResult(s.protocol, record, index))
      .reverse();
    return {
      ...s,
      phase: s.stage === "practice" ? "open" : "feedback",
      round: s.practiceRound,
      rounds: s.practiceTotal,
      practiceHistory,
      previous: practiceHistory.length,
      feedback: practiceHistory[0],
      recent: s.protocol === integratedProtocol ? practiceHistory : undefined,
    };
  }
  function quizQuestion({ question, options }, i) {
    const name = "sq" + i;
    const answers = options
      ? options
          .map(
            (option, n) =>
              `<label class="quiz-choice"><input type="radio" name="${name}" id="${name}-${n}" value="${n}" required><span>${n + 1}.</span><span>${esc(option).replace("= ", "=&nbsp;")}</span></label>`,
          )
          .join("")
      : `<label>あなたの得点（点）<input type="number" id="${name}" name="${name}" min="0" step="any" inputmode="decimal" required aria-describedby="question${i}"></label>`;
    return `<fieldset class="quiz-question" aria-describedby="question${i}"><legend>問${i + 1}</legend><p id="question${i}">${esc(question)}</p>${answers}</fieldset>`;
  }
  function preparation(s) {
    if (s.stage === "quiz" && isPaired(s.protocol))
      return `<h1>理解問題</h1>${clockMarkup(s)}${payoffFormula(s.alpha)}<form class="task-form">${s.questions.map(quizQuestion).join("")}<div class="task-actions"><button type="submit" id="checkQuiz">回答を確認</button></div></form>`;
    if (s.stage === "quiz")
      return `<h1>理解問題</h1>
 <p>個人口座には、持ち点20点から自分がグループ口座に配分した点数を引いた分が残ります。</p>
 ${payoffFormula(s.alpha)}
 <form class="task-form">
 ${s.quizCases
   .map(
     (
       { own, others },
       i,
     ) => `<fieldset class="quiz-question"><legend>問${i + 1}</legend><p id="case${i + 1}">グループ口座に、あなたは${own}点、他の4人は合わせて${others}点を配分しました。</p>
 <label for="q${i + 1}">あなたの得点（点）<input id="q${i + 1}" type="number" inputmode="decimal" step="any" aria-describedby="case${i + 1}" required></label></fieldset>`,
   )
   .join("")}
 <div class="task-actions"><button type="submit" id="checkQuiz">回答を確認</button>
 ${demo ? '<button type="button" class="secondary" id="skipQuiz">理解問題をスキップする</button>' : ""}</div></form>`;
    return `<h1>${preTaskTitle}</h1>${clockMarkup(s)}
 <p>${s.pairedRevision ? "これから、本番と同じルールのゲームを1回だけ行うとしたら、あなたがどうするかを答えてもらいます。質問1（1つ）と質問2（11通り）の2種類に答えてください。結果は実験の最後にお知らせします。" : "これから、本番と同じルールのゲームを1回だけ行うとした場合の、あなたが行動を回答してもらいます。"}</p>
 ${s.paymentPlan === "pilot-v1" ? "<p>事前課題は1点1円、本番は1点0.25円、予想は的中1回10円です。PGGの合計を約107円単位で切り上げます（上限427円）。</p>" : ""}
 ${isPaired(s.protocol) ? "<p>この課題の得点も報酬に加わります。あなたの回答のうち、どれが得点の計算に使われるかは、後でコンピュータが無作為に決めます。どの回答も使われる可能性があるので、すべての欄に、実際にそうしたいと思う点数を入れてください。</p>" : ""}
 ${preTaskForm(s, allocationButtons(null, false, true))}`;
  }
  function demoToolbar(s) {
    const finished = s.phase === "done";
    const switchScreen = demoOverview ? "学生画面" : "教員画面";
    let step;
    if (s.phase === "lobby")
      step = [
        s.ready ? "next" : "demoSkip",
        s.pairedRevision && !s.ready
          ? "回答例で開始"
          : s.stage === "tour"
            ? "本番へ"
            : "開始",
      ];
    else if (s.phase === "open")
      step = [s.submitted ? "next" : "demoSkip", "締め切る"];
    else if (s.phase === "forecast" || s.phase === "notice")
      step = ["next", s.phase === "forecast" ? "配分へ進む" : "予想へ進む"];
    else if (s.phase === "feedback")
      step = ["next", s.round === s.rounds ? "実験終了" : "次のラウンドへ"];
    return `<section class="demo-controls" aria-label="デモ操作">
  <div class="demo-options"><strong>${demoOverview ? "教員" : "参加者"}</strong><button class="secondary" id="switchDemo" aria-label="${switchScreen}を見る">${switchScreen}<span class="demo-full-label">を見る</span></button></div>
  ${
    isPaired(s.protocol) || s.rounds < 9
      ? ""
      : `<label class="demo-arm">割付条件<select id="demoArm"${s.round >= 9 || finished ? " disabled data-locked" : view.inert ? " disabled" : ""}>
    ${["auto", "A", "B", "C"].map((arm) => `<option value="${arm}"${arm === s.demoArm ? " selected" : ""}>${arm === "auto" ? "自動" : arm}</option>`).join("")}
  </select></label>`
  }
  <div class="demo-actions">${
    finished
      ? btn("restartDemo", "やり直す")
      : `<button class="secondary" id="demoPause">${s.paused ? "再開" : "一時停止"}</button>
   ${s.phase === "countdown" && s.cancellableStart ? btn("demoCancelStart", "開始を取り消す") : ""}
   ${step ? `<button id="${step[0]}"${s.paused ? " disabled" : ""}>${step[1]}</button>` : ""}
   <button class="end-action" id="demoEnd">実験を終了</button>`
  }</div></section>`;
  }
  function restartDemo() {
    if (onRestart) return onRestart();
    sessionStorage.removeItem(storeKey);
    location.replace(
      keepDemoSeries(demoHref(selection), new URLSearchParams(location.search)),
    );
  }
  function bindDemoControls(s) {
    const command = async (op) => {
      await api(op, { rev: s.rev });
      await refresh();
    };
    const arm = $("demoArm");
    if (arm)
      arm.onchange = async () => {
        const value = arm.value;
        arm.value = s.demoArm;
        if (view.inert || arm.disabled) return;
        busy(true);
        err.textContent = "";
        try {
          await api("demoSetArm", { rev: s.rev, arm: value });
        } catch (e) {
          err.textContent = e.message;
        } finally {
          await refresh();
          busy(false);
          if (!$("demoArm")?.disabled)
            $("demoArm")?.focus({ preventScroll: true });
        }
      };
    click("switchDemo", async () => {
      demoOverview = !demoOverview;
      if (!demoOverview) monitor?.hide();
      student(s);
      await refresh();
    });
    if (s.phase === "done") {
      click("restartDemo", restartDemo);
      return;
    }
    click("demoPause", () => command(s.paused ? "demoResume" : "demoPause"));
    if ($("demoCancelStart"))
      click("demoCancelStart", () => command("demoCancelStart"));
    if ($("next")) click("next", () => command("demoNext"));
    if ($("demoSkip"))
      click("demoSkip", async () => {
        if (
          s.phase === "open" &&
          !(await confirmAction(
            "この回を締め切る",
            isPaired(s.protocol)
              ? "未回答には時間切れの規則を適用します。"
              : "この回の配分は未回答（欠測）として記録されます。",
            "この回を締め切る",
          ))
        )
          return;
        await command("demoSkip");
      });
    click("demoEnd", async () => {
      const detail =
        s.phase === "open"
          ? isPaired(s.protocol)
            ? "現在の回を締め切り、時間切れの規則を適用します。"
            : "現在の回を締め切ります。未回答の配分は欠測になります。"
          : "このデモの進行を終了します。";
      if (await confirmAction("実験を終了", detail, "実験を終了"))
        await command("demoEnd");
    });
  }
  function roundTitle(s) {
    return s.practiceHistory
      ? `練習 ${s.round} / ${s.rounds}`
      : `第 ${s.round} / ${s.rounds} 回`;
  }
  function sessionHeader(s) {
    const title =
      s.phase === "done"
        ? s.deferPayment
          ? "実験1が終了しました"
          : demo
            ? "デモが終了しました"
            : "実験が終了しました"
        : roundTitle(s);
    const status = s.paused
      ? "一時停止中"
      : s.phase === "open"
        ? s.submitted
          ? "送信済み"
          : "回答受付中"
        : s.phase === "feedback"
          ? "結果表示"
          : "終了";
    return `<section class="session-overview"${s.paused ? " data-paused" : ""}><div class="session-line"><h1>${title}</h1><div class="session-status"><span class="session-phase">${s.phase === "forecast" ? "予想" : s.phase === "notice" ? (!s.pairedRevision && s.protocol === integratedProtocol ? "お知らせ" : "メンバーの入替") : status}</span>${clockMarkup(s)}</div></div>
  ${s.round ? roundStrip(s) : ""}</section>`;
  }
  function animateRegrouping(notice) {
    const key = "pgg:regrouping:" + session.code;
    const now = performance.now();
    if (regroupingStartedAt === null) {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "seen");
      regroupingStartedAt = now;
    }
    // A submission or poll can rebuild the notice during the same animation.
    const duration = 1500;
    const elapsed = now - regroupingStartedAt;
    if (
      elapsed >= duration ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;

    const box = notice.firstElementChild.getBoundingClientRect();
    const viewport = window.visualViewport;
    const width = viewport?.width ?? document.documentElement.clientWidth;
    const centerX = (viewport?.offsetLeft ?? 0) + width / 2;
    const centerY =
      (viewport?.offsetTop ?? 0) + (viewport?.height ?? innerHeight) / 2;
    notice.style.setProperty(
      "--from-x",
      `${centerX - box.left - box.width / 2}px`,
    );
    notice.style.setProperty(
      "--from-y",
      `${centerY - box.top - box.height / 2}px`,
    );
    notice.style.setProperty(
      "--from-scale",
      Math.min(1.45, (width - 16) / (box.width + 24)),
    );
    notice.style.setProperty("--regroup-duration", duration + "ms");
    notice.style.setProperty("--regroup-delay", -elapsed + "ms");
    notice.classList.add("regroup-intro");
  }
  function paymentInfo(payment, debrief) {
    return `<section class="panel payment"><h2>この実験の報酬</h2><dl class="terms">${[
      ["事前課題", payment.preYen],
      ["本番", payment.roundYen],
      ["予想", payment.forecastYen],
      ...(payment.paymentPlan === "pilot-v1"
        ? [
            ["切り上げ前", payment.rawYen],
            ["PGG成果報酬", payment.yen],
          ]
        : [["合計", payment.yen]]),
    ]
      .map(
        ([name, yen]) =>
          `<div><dt>${name}</dt><dd>${Number(yen.toFixed(5))} 円</dd></div>`,
      )
      .join(
        "",
      )}</dl>${debrief ? `<h2>事後説明</h2><p>${esc(debrief)}</p>` : ""}</section>`;
  }
  function forecastPrompt(s) {
    if (!s.pairedRevision && s.membersChanged)
      return '<h2 class="exchange-forecast-title">新しいメンバーでのゲーム</h2><p>これから新しいグループで同様のゲームを行います。<br>他のメンバーのグループ口座への振込額の平均がいくらになるか、予想してください。</p>';
    if (!s.pairedRevision && s.round === studyWindows[0].exchange - 1)
      return '<h2 class="exchange-forecast-title">このメンバーでの最後のゲーム</h2><p>最後に1回、このメンバーで同様のゲームを行います。<br>この時、他のメンバーのグループ口座への振込額の平均がいくらになるか、予想してください。</p>';
    return "<h2>他の4人の予想</h2><p>この回、他の4人がグループ口座に配分する点数の平均を予想してください。</p>";
  }
  function roundWorkspace(s) {
    if (isPaired(s.protocol)) {
      if (s.reflect && s.pairedRevision) return sessionHeader(s) + surveyForm();
      if (s.reflect)
        return (
          sessionHeader(s) +
          `<section class="panel task" data-draft><h2>振り返り（任意）</h2><p>次の各回の前後で、他の4人のグループ口座への配分にどんな変化を感じましたか。</p>
        <form class="task-form">${[9, 17].map((n) => `<label>第${n}回の前後<select id="reflection${n}" required><option value="">選んでください</option><option value="higher">全体に増えた</option><option value="lower">全体に減った</option><option value="mixed">人によって変化が異なった</option><option value="unchanged">変化を感じなかった</option><option value="uncertain">覚えていない・わからない</option></select></label>`).join("")}<div class="task-actions"><button id="reflect">回答を送信</button><button type="button" class="secondary" id="skipReflection">回答しない</button></div></form></section>`
        );
      if (s.phase === "notice") {
        if (s.pairedRevision)
          return (
            sessionHeader(s) +
            `<section class="panel group-notice" role="status"><p>${exchangeNotice}</p></section>` +
            exchangeTable(s.exchangeDisplay, esc)
          );
        return (
          sessionHeader(s) +
          `<section class="panel group-notice" role="status"><p>${s.membersChanged ? regroupMessage(s.round) : "メンバーは同じです"}</p><p>表示IDを更新しました。</p></section>`
        );
      }
      if (s.phase === "done" && s.deferPayment)
        return '<section class="panel task pgg-waiting" role="status"><h1>実験1が終了しました</h1><p>次の実験に自動で切り替わります。</p><p><strong class="danger-text">この画面を閉じずにお待ちください。</strong></p></section>';
      if (s.phase === "done")
        return (
          sessionHeader(s) +
          (s.payment
            ? paymentInfo(s.payment, s.debrief)
            : '<p role="status">報酬の内訳と事後説明は、セッションの最後に表示します。</p>')
        );
      if (s.phase === "forecast") {
        const prompt = forecastPrompt(s);
        const question = `<section class="panel task forecast">${prompt}${s.forecastValue != null ? `<p>予想を送信しました（${s.forecastValue} 点）。</p>` : `<form class="task-form"><label for="prediction">予想（0〜20点）<input type="number" inputmode="decimal" id="prediction" min="0" max="20" step="any" required></label><div class="task-actions"><button id="forecastSubmit">予想を送信</button></div></form>`}</section>`;
        return (
          sessionHeader(s) +
          (s.exchangeDisplay
            ? `<div class="exchange-forecast">${exchangeTable(s.exchangeDisplay, esc)}${question}</div>`
            : question + (s.recent?.length ? feedback(s) : ""))
        );
      }
      if (s.phase === "open")
        return (
          sessionHeader(s) +
          `<div class="decision-workspace paired-workspace">${feedback(s)}${decisionPanel(s)}</div>`
        );
    }
    if (s.phase === "done" || s.phase === "feedback")
      return sessionHeader(s) + feedback(s);
    return (
      sessionHeader(s) +
      (s.showRegroupNotice
        ? `<p class="phase" id="regroupNotice" role="status"><span>${regroupMessage(s.round)}</span></p>`
        : "") +
      `<div class="decision-workspace">${decisionPanel(s)}${feedback(s)}</div>`
    );
  }
  function saveDraft() {
    const work = view.querySelector("[data-draft]");
    if (!draft?.key || !work) return;
    for (const el of work.querySelectorAll(
      "form input, form select, form textarea",
    )) {
      if (el.id && el.type !== "password")
        draft.fields[el.id] = el.type === "radio" ? el.checked : el.value;
    }
    studentStore?.save("pgg", draft.key, draft.fields);
  }
  if (!teacher) {
    for (const event of ["input", "change"])
      view.addEventListener(event, saveDraft, { signal: lifetime.signal });
  }
  function student(s) {
    saveDraft();
    unmountTour?.();
    unmountPreTask?.();
    unmountTour = undefined;
    unmountPreTask = undefined;
    const countdown = s.phase === "countdown",
      lobby = s.phase === "lobby";
    const stageKey = [
      session.code,
      s.phase,
      s.stage,
      s.practiceRound,
      s.round,
    ].join("/");
    // A final questionnaire is still editable after the last allocation.
    const submitted = lobby
      ? !!s.ready
      : s.phase === "forecast"
        ? s.forecastValue != null
        : s.phase === "open" && !!s.submitted;
    const complete =
      !!s.waiting || (s.phase === "done" ? !s.reflect : submitted);
    report?.(
      {
        starting: countdown,
        waiting: lobby,
        preTask: s.stage === "pre",
        submitted,
        paused: !!s.paused,
        task: stageKey,
      },
      demoOverview,
    );
    // Countdown can be undone. Keep the last editable task until the teacher actually starts.
    if (!countdown && (complete || !studentStore?.draft("pgg", stageKey)))
      studentStore?.discard("pgg");
    const key = countdown || complete ? "" : stageKey;
    if (draft?.key !== key)
      draft = { key, fields: studentStore?.draft("pgg", key) ?? {} };
    const focus =
      view.contains(document.activeElement) ||
      document.activeElement === document.body;
    banner();
    if (demo) $("mode").hidden = true;
    $("participation").hidden = demo || s.phase === "done" || !!s.waiting;
    if (s.waiting) {
      view.innerHTML =
        waitingScreen(s.waiting) + (demo ? btn("restartDemo", "やり直す") : "");
      if (demo) click("restartDemo", restartDemo);
      watching = false;
      return;
    }
    if (!demo && s.phase !== "done" && location.hash === "#participation") {
      view.innerHTML =
        '<section class="panel task"><h1>参加情報</h1><p>ルーム ' +
        esc(series ?? session.code) +
        '</p><div class="dialog-actions"><a href="#">実験に戻る</a><button class="end-action" id="leave">参加を中止する</button></div></section>';
      click("leave", async () => {
        if (
          !(await confirmAction(
            "参加を中止しますか？",
            "中止すると、この実験には戻れません。",
            "参加を中止する",
          ))
        )
          return;
        const result = await api("leave");
        history.replaceState(null, "", location.pathname + location.search);
        end("参加を終了しました");
        if (result.payment)
          view.insertAdjacentHTML(
            "beforeend",
            paymentInfo(result.payment, result.debrief),
          );
      });
      view.querySelector("h1").tabIndex = -1;
      view.querySelector("h1").focus();
      return;
    }
    if (s.stage !== "tour" && last?.stage === "tour") clearTour(session.code);
    if (s.stage === "tour" && !demoOverview) {
      view.innerHTML =
        (demo ? demoToolbar(s) : "") +
        '<section id="tour" class="pgg-tour" aria-label="実験説明"></section>';
      if (demo) bindDemoControls(s);
      unmountTour = mountTour($("tour"), s, {
        code: session.code,
        observeScore,
        // Only the example is rendered as a main round. No vote handlers or timers are attached.
        workspace: ({ example, record, seconds }) =>
          roundWorkspace({
            stage: "tour",
            protocol: s.protocol,
            alpha: s.alpha,
            pairedRevision: s.pairedRevision,
            phase: record ? "feedback" : "open",
            phaseSeconds: seconds,
            round: 1,
            rounds: s.rounds,
            example,
            previous: record ? 1 : 0,
            feedback: record ? practiceResult(s.protocol, record, 0) : null,
          }),
        clock: () => clockMarkup(s),
        bindFinish: () =>
          click("finishTour", async () => {
            await api("finishTour");
            await refresh();
            view.querySelector("h1")?.scrollIntoView({ block: "nearest" });
          }),
      });
      return;
    }
    const screen = roundView(s);
    let body;
    if (demo && demoOverview) {
      body = hostPanel(screen);
    } else if (s.phase === "done") body = roundWorkspace(s);
    else if (screen.practiceHistory) {
      const next =
        s.stage === "practiceFeedback"
          ? btn(
              "practiceNext",
              s.practiceRound === s.practiceTotal
                ? "理解問題へ"
                : "次のラウンドへ",
            )
          : "";
      body = "<div data-draft>" + roundWorkspace(screen) + next + "</div>";
    } else if (s.stage === "waitingReview")
      body = `<section class="panel task pgg-waiting"><h1>全体解説をお待ちください</h1>${demo ? btn("demoReview", "全体解説を完了") : ""}</section>`;
    else if (s.stage === "waitingPre")
      body =
        '<section class="panel task pgg-waiting"><h1>事前課題の開始をお待ちください</h1></section>';
    else if (s.stage === "waitingPractice")
      body =
        '<section class="panel task pgg-waiting"><h1>全員の練習終了をお待ちください</h1></section>';
    else if (!s.ready && s.phase !== "countdown")
      body =
        '<section class="panel task" data-draft>' +
        preparation(s) +
        "</section>";
    else if (s.phase === "lobby" && s.pairedRevision)
      body =
        '<section class="panel task ready-waiting"><h1>回答を受け付けました</h1><p>グループが決まるまで、そのままお待ちください。</p></section>';
    else if (s.phase === "lobby")
      body =
        '<section class="panel task ready-waiting"><h1>全員の回答が終わるまでしばらくお待ちください。</h1><p>終わり次第、ランダムにグループ構築がなされ、実験が始まります。</p></section>';
    else if (s.phase === "countdown")
      body = `<section class="study-countdown-card pgg-opening-countdown"><h1 id="clockLabel">${s.paused ? "一時停止中" : "第1回開始まで"}</h1><strong id="clockValue" role="timer" aria-labelledby="clockLabel">${Math.ceil(timeLeft(s) / 1000)} 秒</strong></section>`;
    else body = "<div data-draft>" + roundWorkspace(s) + "</div>";
    view.innerHTML = (demo ? demoToolbar(s) : "") + body;
    if (
      !demoOverview &&
      last?.stage !== s.stage &&
      (s.stage === "quiz" || s.stage === "pre")
    )
      (
        root.querySelector(".student-change:not(:empty)") ??
        view.querySelector(".task")
      )?.scrollIntoView({ block: "start" });
    if (
      !demoOverview &&
      s.exchangeDisplay &&
      last?.phase !== s.phase &&
      (s.phase === "forecast" || s.phase === "notice")
    ) {
      const panel = view.querySelector(".exchange-forecast, .exchange-table");
      if (panel && panel.getBoundingClientRect().bottom > innerHeight)
        view
          .querySelector(".session-overview")
          ?.scrollIntoView({ block: "start" });
    }
    if (demoOverview)
      updateHostCounts({ ...s, ...s.counts, size: selection.size });
    bindReview(screen);
    if ($("surveySubmit")) {
      click("surveySubmit", async () => {
        await api("survey", {
          selection: new FormData($("surveySubmit").form).get("selection"),
          explanation: $("explanation").value,
          change: $("change").value,
        });
        await refresh();
      });
      click("skipSurvey", async () => {
        await api("survey", { skip: true });
        await refresh();
      });
    }
    if ($("reflect")) {
      click("reflect", async () => {
        await api("reflection", {
          first: $("reflection9").value,
          second: $("reflection17").value,
        });
        await refresh();
      });
      click("skipReflection", async () => {
        await api("reflection", { skip: true });
        await refresh();
      });
    }
    if ($("regroupNotice")) animateRegrouping($("regroupNotice"));
    if (demo) bindDemoControls(s);
    if ($("demoReview"))
      click("demoReview", async () => {
        await api("collectiveReview");
        await refresh();
      });
    void bindHistory(screen);
    if (focus) {
      const heading = view.querySelector("h1");
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
    const current = view.querySelector('[aria-current="step"]');
    if (current) {
      const strip = current.parentElement;
      const offset =
        current.getBoundingClientRect().left -
        strip.getBoundingClientRect().left;
      if (offset < 0 || offset + current.offsetWidth > strip.clientWidth)
        strip.scrollLeft +=
          offset - strip.clientWidth / 2 + current.offsetWidth / 2;
    }
    for (const [id, value] of Object.entries(draft.fields)) {
      const el = $(id);
      if (!el) continue;
      if (el.type === "radio") el.checked = value;
      else el.value = value;
    }
    if ($("checkQuiz")) {
      const submit = async (quiz) => {
        await api("quiz", { quiz });
        await refresh();
      };
      if (isPaired(s.protocol))
        click("checkQuiz", async () => {
          const data = new FormData($("checkQuiz").form);
          const result = await api("quiz", {
            quiz: s.questions.map((_, i) => {
              const value = data.get("sq" + i);
              return value ? Number(value) : null;
            }),
          });
          if (result.wrong?.length) {
            err.textContent = result.wrong
              .map((item) => `問${item.question}　${item.explanation}`)
              .join("　");
            err.scrollIntoView({ block: "nearest" });
            return;
          }
          await refresh();
        });
      else
        click("checkQuiz", () =>
          submit(s.quizCases.map((_, i) => $("q" + (i + 1)).valueAsNumber)),
        );
      if ($("skipQuiz")) click("skipQuiz", () => submit(null));
    }
    if ($("ready")) {
      unmountPreTask = mountPreTask($("ready").form, draft, saveDraft);
      click("ready", async () => {
        const number = (id) => Number($(id).value);
        await api("ready", {
          pre: s.single ? number("pre") : null,
          curve: s.conditional
            ? Array.from({ length: 11 }, (_, i) => number("c" + i))
            : null,
        });
        await refresh();
      });
    }
    if ($("forecastSubmit")) {
      click("forecastSubmit", async () => {
        await api("forecast", {
          round: s.round,
          value: Number($("prediction").value),
        });
        await refresh();
      });
    }
    if ($("picker")) amountPicker(s);
    if ($("practiceNext"))
      click("practiceNext", async () => {
        await api("practiceNext", { round: s.practiceRound });
        await refresh();
      });
    if (s.paused) {
      for (const el of view.querySelectorAll(
        "[data-draft] button,[data-draft] input,[data-draft] select",
      ))
        el.disabled = true;
    }
  }
  window.addEventListener(
    "hashchange",
    () => {
      if (!teacher && !demo && last) student(last);
    },
    { signal: lifetime.signal },
  );
  function activeHumans(s) {
    return s.activeCount - (s.robotCount ?? 0);
  }
  function pilotAttendance(s) {
    if (s.pilotStart && !s.pilotStart.canStart) {
      if (demo && s.pilotStart.pending)
        return "「回答例で開始」を押すと、未完了の事前課題に回答例を使います。";
      if (!s.pilotStart.pending) return "参加者の入室をお待ちください。";
      if (!s.ready) return "事前課題の提出をお待ちください。";
      return "全員が事前課題を提出するか、制限時間が過ぎると開始できます。";
    }
    const humans = s.activeCount ? activeHumans(s) : s.ready;
    const total = s.activeCount ?? pilotTotal(humans);
    const pending = s.pilotStart?.pending;
    return (
      (pending ? `未完了の${pending}人は開始するまで提出できます。` : "") +
      `参加者${humans}人 ＋ ロボット${total - humans}体 ＝ ${total}席（${total / 5}組・${total / 10}ペア）。` +
      (total === 10 ? "第9・17回は同じペアで交代します。" : "") +
      (s.incompleteCount
        ? `未完了の${s.incompleteCount - (s.withdrawn ?? 0)}人は参加できません。`
        : "")
    );
  }
  function updateHostCounts(s) {
    $("joinedCount").textContent = s.joined + " / " + s.size;
    $("readyCount").textContent = s.ready;
    $("submittedCount").textContent = s.pilotStart
      ? s.pilotStart.pending
      : s.activeCount
        ? s.submitted + " / " + activeHumans(s)
        : s.submitted;
    if ($("attendance"))
      $("attendance").textContent =
        (s.withdrawn ? `退出 ${s.withdrawn}人。 ` : "") +
        (s.protocol === pilotProtocol
          ? pilotAttendance(s)
          : s.activeCount
            ? `本番 ${s.activeCount}人（${s.activeCount / 5}組）　抽選待機 ${s.waitingCount}人　未完了 ${s.incompleteCount - (s.withdrawn ?? 0)}人`
            : s.ready < minParticipants(s.protocol)
              ? `事前課題の完了が${minParticipants(s.protocol)}人に達すると開始できます。`
              : `本番 ${s.ready - (s.ready % 5)}人（${Math.floor(s.ready / 5)}組）　抽選待機 ${s.ready % 5}人　未完了 ${s.pilotStart?.pending ?? 0}人`);
    if ($("tourProgress")) {
      $("tourProgress").hidden = !s.touring;
      $("tourProgress").textContent = "実験説明を確認中 " + s.touring + " 人";
    }
    if ($("practiceProgress"))
      $("practiceProgress").textContent =
        "練習完了 " + s.practiced + " / " + s.size;
    if ($("reflectionProgress"))
      $("reflectionProgress").textContent =
        (s.pairedRevision ? "質問票終了 " : "振り返り終了 ") +
        s.reflected +
        " / " +
        (s.activeCount ? activeHumans(s) : s.size);
    if ($("collectiveReview"))
      $("collectiveReview").disabled = s.quizElapsed < s.quizSeconds;
    const advance = $("advance");
    if (advance && !advance.hasAttribute("aria-busy")) {
      if (s.pilotStart) {
        const partial = s.pilotStart.canStart && s.pilotStart.pending > 0;
        advance.textContent = partial
          ? "完了者のみで開始"
          : "この人数で開始する";
        advance.classList.toggle("end-action", partial);
      }
      advance.disabled =
        s.paused ||
        (s.phase === "lobby" &&
          (s.pairedRevision
            ? !s.pilotStart?.canStart
            : s.pairedRevision
              ? s.ready < minParticipants(s.protocol)
              : s.ready !== s.size));
    }
  }
  function hostPanel(s) {
    $("mode").hidden = false;
    $("mode").textContent +=
      " · " +
      (!s.pairedRevision && s.protocol === integratedProtocol
        ? "統合案（5条件）"
        : !s.pairedRevision && s.protocol === seniorProtocol
          ? "先輩案（2回交換）"
          : protocolNames[s.protocol ?? professorProtocol]) +
      ` · α = ${s.alpha}`;
    const title =
      {
        tour: "実験説明",
        quiz: "理解問題",
        pre: preTaskTitle,
      }[s.stage] ??
      {
        lobby: "開始待ち",
        countdown: "グループ分け完了",
        open: "回答受付中",
        notice: "メンバーの入替",
        forecast: "予想",
        feedback: "結果確認",
        done: "実験終了",
      }[s.phase];
    return (
      '<div class="monitor-heading"><h1>' +
      (demo ? "教員画面" : "ルーム " + esc(series ?? session.code)) +
      "</h1>" +
      `</div><dl class="metrics"><div><dt>入室者</dt><dd id="joinedCount"></dd></div><div><dt>準備完了</dt><dd id="readyCount"></dd></div><div><dt>${s.pairedRevision && s.phase === "lobby" ? "未完了" : "回答数"}</dt><dd id="submittedCount"></dd></div></dl>` +
      `<section class="panel${demo ? " demo-monitor" : ""}"><h2>ラウンド管理</h2><p class="phase session-line">` +
      (s.round ? roundTitle(s) + " ｜ " : "") +
      title +
      (s.paused ? "（一時停止）" : "") +
      clockMarkup(s) +
      "</p>" +
      (s.phase === "lobby" ? '<p id="tourProgress" hidden></p>' : "") +
      (teacher && s.phase === "lobby"
        ? '<div class="join-tools"><button type="button" class="secondary" id="copyJoin">参加リンクをコピー</button> <span role="status" id="copyStatus"></span><input id="joinLink" aria-label="参加リンク" readonly hidden></div>'
        : "") +
      (s.solutions
        ? `<details><summary>理解問題の解説</summary><ol>${s.solutions.map((text) => `<li>${esc(text)}</li>`).join("")}</ol></details>`
        : "") +
      (s.pairedRevision ? '<p id="attendance"></p>' : "") +
      (!s.pairedRevision &&
      s.protocol === integratedProtocol &&
      s.phase === "lobby" &&
      s.quizStarted === undefined
        ? '<p id="practiceProgress"></p>'
        : "") +
      ((s.pairedRevision ||
        (s.protocol === integratedProtocol && s.mode === "practice")) &&
      s.phase === "done" &&
      !s.released
        ? '<p id="reflectionProgress"></p>'
        : "") +
      (demo ? (s.round ? roundStrip(s) : "") : hostActions(s)) +
      "</section>"
    );
  }
  function hostActions(s) {
    return (
      '<div class="host-actions">' +
      (s.solutions ? btn("collectiveReview", "全体解説を完了") : "") +
      (isPaired(s.protocol) && s.phase === "done" && !s.released
        ? btn(
            "releaseDebrief",
            s.deferPayment ? "質問票を終了" : "報酬・事後説明を公開",
          )
        : "") +
      (isPaired(s.protocol) && s.phase !== "lobby"
        ? ""
        : s.phase === "open"
          ? btn("missing", "この回を締め切る")
          : s.phase === "done" || s.phase === "countdown"
            ? ""
            : btn(
                "advance",
                s.phase === "lobby"
                  ? s.pairedRevision
                    ? "この人数で開始する"
                    : "確認して開始"
                  : s.round === s.rounds
                    ? "実験終了"
                    : "次のラウンドへ",
              )) +
      (s.phase === "countdown" && s.cancellableStart
        ? btn("cancelStart", "開始を取り消す")
        : "") +
      (["countdown", "open", "feedback", "notice", "forecast"].includes(s.phase)
        ? btn("pause", s.paused ? "再開" : "一時停止")
        : "") +
      "</div>"
    );
  }
  function hostRoom(s) {
    mode = s.mode;
    banner();
    view.innerHTML =
      hostPanel(s) +
      '<footer class="tools">' +
      btn("export", "研究データ JSON") +
      '<a class="button secondary" href="/teacher">戻る</a>' +
      "</footer>";
    for (const op of ["collectiveReview", "releaseDebrief"])
      if ($(op))
        click(op, async () => {
          if (
            !(await confirmAction(
              op === "collectiveReview"
                ? "全体解説を完了"
                : s.deferPayment
                  ? "質問票を終了"
                  : "報酬・事後説明を公開",
              op === "collectiveReview"
                ? "全員に解説を読み上げましたか？ 未完了の参加者も事前課題に進みます。"
                : s.deferPayment
                  ? `未回答は${activeHumans(last) - last.reflected}人です。終了後は回答できません。`
                  : s.pairedRevision
                    ? `質問票を終了し、報酬と事後説明を公開します。未回答は${activeHumans(last) - last.reflected}人です。公開後は回答できません。`
                    : s.protocol === integratedProtocol && s.mode === "practice"
                      ? "振り返りを終了し、全員に報酬と事後説明を公開します。"
                      : "参加者全員に報酬と移動者の選び方を公開します。",
              "確定",
            ))
          )
            return;
          await api(
            op,
            op === "releaseDebrief" && s.pairedRevision
              ? { closeSurvey: true }
              : {},
          );
          await refresh();
        });
    if ($("missing")) $("missing").disabled = s.paused;
    if ($("copyJoin")) {
      const link = $("joinLink"),
        status = $("copyStatus"),
        url = new URL("/", location.origin);
      url.searchParams.set("code", series ?? session.code);
      link.value = url.href;
      let clearFeedback;
      $("copyJoin").onclick = async () => {
        clearTimeout(clearFeedback);
        try {
          await navigator.clipboard.writeText(link.value);
          link.hidden = true;
          status.textContent = "コピーしました";
          clearFeedback = setTimeout(() => {
            status.textContent = "";
          }, 2500);
        } catch {
          link.hidden = false;
          link.focus();
          link.select();
          status.textContent = "リンクを手動でコピーしてください";
        }
      };
    }
    if ($("cancelStart"))
      click("cancelStart", async () => {
        await api("cancelStart", { rev: s.rev });
        await refresh();
      });
    for (const id of ["advance", "missing", "pause"])
      if ($(id))
        click(id, async () => {
          const starting =
            s.pairedRevision && id === "advance" && s.phase === "lobby";
          const { ready, joined, submitted, affected } = last;
          const pending = starting && last.pilotStart?.pending;
          if (pending) {
            if (
              !(await confirmAction(
                "参加人数の確認",
                `完了 ${ready}人、未完了 ${pending}人、退出 ${last.withdrawn}人。${s.protocol === pilotProtocol ? pilotAttendance(last) : `本番 ${ready - (ready % 5)}人、抽選待機 ${ready % 5}人。`}`,
                "次へ",
              )) ||
              !(await confirmAction(
                "未完了者の除外",
                `未完了の${pending}人を除外します。開始後は再入室してもこの実験には参加できません。`,
                `${pending}人を除外して開始`,
              ))
            )
              return;
          }
          if (
            starting &&
            !pending &&
            !(await confirmAction(
              "この人数で開始する",
              s.protocol === pilotProtocol
                ? pilotAttendance(last)
                : `完了${ready}人から${Math.floor(ready / 5)}組を作ります。抽選で${ready % 5}人が定額1,500円の待機となります。退出 ${last.withdrawn}人。`,
              "開始する",
            ))
          )
            return;
          if (
            id === "missing" &&
            !confirm(
              `未回答 ${joined - submitted}人。${affected}組の得点が未確定になります。締め切りますか？`,
            )
          )
            return;
          await api(
            id === "pause" ? (s.paused ? "resume" : "pause") : "advance",
            {
              rev: s.rev,
              missing: id === "missing",
              ...(starting ? { ready, joined } : {}),
              ...(id === "missing" ? { submitted, affected } : {}),
              ...(pending ? { excludeIncomplete: pending } : {}),
            },
          );
          await refresh();
        });
    click("export", async () => {
      const data = await api("export"),
        url = URL.createObjectURL(
          new Blob([JSON.stringify(data, null, 2)], {
            type: "application/json",
          }),
        );
      const a = document.createElement("a");
      a.href = url;
      a.download = mode + "-" + session.code + ".json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    });
  }
  if (session.code) void refresh();
  else entryScreen();
  return () => {
    unmountTour?.();
    unmountPreTask?.();
    scoreObserver.disconnect();
    lifetime.abort();
    watching = false;
    activeRead?.abort();
    activeRead = null;
    clearTimeout(timer);
    clearTimeout(clockTick);
    monitor?.hide();
  };
}
