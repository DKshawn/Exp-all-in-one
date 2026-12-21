import { syncGridPicker } from "./grid-picker";

const stages = {
  tour: "実験説明",
  practice: "練習",
  practiceFeedback: "練習結果",
  waitingPractice: "練習終了待ち",
  quiz: "理解問題",
  waitingReview: "全体解説待ち",
  waitingPre: "事前課題待ち",
  pre: "1回だけの課題",
  ready: "開始待ち",
  countdown: "開始直前",
  notice: "入替通知",
  forecast: "予想（未提出）",
  forecastSubmitted: "予想（提出済み）",
  decision: "配分（未提出）",
  submitted: "配分（提出済み）",
  feedback: "結果確認",
  survey: "質問票",
  reflection: "振り返り",
  finished: "完了",
  remainder: "抽選待機",
  incomplete: "準備未完了",
  robot: "ロボット",
};

export function createTeacherDashboard(loadRound, escape, byId, demo) {
  const dashboard = byId("dashboard"),
    roster = byId("groupMonitor");
  const liveGroup = byId("liveGroup"),
    groupSelect = byId("dashboardGroup"),
    roundSelect = byId("dashboardRound");
  const results = byId("dashboardResults");
  const archive = new Map(),
    rendered = new WeakMap();
  let live = null,
    students = new Map(),
    revision = 0;
  const statuses = {
    active: "提出済み",
    pending: "未回答",
    missing: "欠測",
    automatic: "自動入力",
    timeout: "時間切れ",
    withdrawn: "参加中止",
  };

  function render(element, html) {
    if (rendered.get(element) === html) return;
    element.innerHTML = html;
    rendered.set(element, html);
  }
  function options(select, labels) {
    const chosen = select.value;
    render(
      select,
      labels
        .map(
          ([value, label]) =>
            `<option value="${value}"${value === "live" || value === "all" ? " data-wide" : ""}>${label}</option>`,
        )
        .join(""),
    );
    if (labels.some(([value]) => String(value) === chosen))
      select.value = chosen;
  }
  function table(headers, rows, numericColumns = 2) {
    const align = (index) =>
      index >= headers.length - numericColumns ? ' class="numeric"' : "";
    return (
      "<table><thead><tr>" +
      headers.map((h, i) => `<th scope="col"${align(i)}>${h}</th>`).join("") +
      "</tr></thead><tbody>" +
      rows
        .map(
          ([first, ...cells]) =>
            `<tr><th scope="row">${first}</th>${cells.map((c, i) => `<td${align(i + 1)}>${c}</td>`).join("")}</tr>`,
        )
        .join("") +
      "</tbody></table>"
    );
  }
  function conditionLabel(cell) {
    return cell === "C" ? "固定組 C" : cell ? "交換条件 " + escape(cell) : "";
  }
  const idHeaders = ["入室順", "学籍番号"];
  function identity(seat) {
    // Demo identities are local to the monitor and follow the seat across exchanges.
    const id = demo
      ? "D" + String(seat).padStart(6, "0")
      : (students.get(seat)?.studentId ?? "—");
    return [seat, escape(id)];
  }
  function stageLabel(person) {
    const label = stages[person.stage] ?? statuses[person.stage] ?? "—";
    const phase = person.round
      ? `第${person.round}回　${label}`
      : person.practice
        ? `${label} ${person.practice} / 2`
        : label;
    return `<span class="progress-stage" data-stage="${escape(person.stage)}">${phase}</span>`;
  }
  function quizResult(person) {
    if (person.stage === "robot") return "—";
    if (!person.quiz) return "未提出";
    const { correct, total } = person.quiz;
    return `${Math.round((100 * correct) / total)}%（${correct} / ${total}）`;
  }
  function seatsTable(seats, cell) {
    return (
      (cell ? "<strong>" + conditionLabel(cell) + "</strong>" : "") +
      table(
        [...idHeaders, "状態", "拠出（点）", "得点"],
        seats.map((p) => [
          ...identity(p.seat),
          p.robot ? "ロボット" : statuses[p.status],
          p.amount ?? "—",
          p.score ?? "—",
        ]),
      )
    );
  }
  function renderRoster() {
    if (!live) return;
    const group = Number(liveGroup.value);
    const rows = live.progress.filter((p) => !group || p.group === group);
    const members = new Map(live.groups.flat().map((p) => [p.seat, p]));
    const cell = live.conditions?.[group - 1];
    const header = [
      ...idHeaders,
      "段階",
      ...(live.groups.length ? ["グループ"] : []),
      "理解問題の正答率（直近）",
      ...(live.round ? ["拠出（点）", "得点"] : []),
    ];
    render(
      byId("liveMembers"),
      (cell ? "<strong>" + conditionLabel(cell) + "</strong>" : "") +
        table(
          header,
          rows.map((p) => {
            const member = members.get(p.seat);
            return [
              ...identity(p.seat),
              stageLabel(p),
              ...(live.groups.length ? [p.group ?? "—"] : []),
              quizResult(p),
              ...(live.round
                ? [member?.amount ?? "—", member?.score ?? "—"]
                : []),
            ];
          }),
          live.round ? 3 : 1,
        ),
    );
  }
  function metrics(pairs) {
    render(
      byId("dashboardStats"),
      pairs.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join(""),
    );
  }
  function responseCount(members) {
    const humans = members.filter((p) => !p.robot);
    if (!humans.length) return "—";
    return (
      humans.filter((p) => p.status === "active").length + " / " + humans.length
    );
  }
  function renderDashboard() {
    if (!live?.round) return;
    const snapshot =
      roundSelect.value === "live"
        ? live
        : archive.get(Number(roundSelect.value));
    if (!snapshot) {
      render(byId("dashboardStats"), "");
      return;
    }
    const all = groupSelect.value === "all";
    const groups = all
      ? snapshot.groups
      : [snapshot.groups[Number(groupSelect.value) - 1]];
    const rows = groups.map((group, i) => {
      const submitted = group.filter((p) => p.amount !== null);
      const complete = group.length > 0 && submitted.length === group.length;
      const total = complete
        ? submitted.reduce((sum, p) => sum + p.amount, 0)
        : null;
      return [
        snapshot.conditions
          ? i + 1 + " · " + escape(snapshot.conditions[i])
          : i + 1,
        responseCount(group),
        total ?? "—",
        complete ? total / group.length : "—",
      ];
    });
    const members = groups.flat();
    const humanGroups = groups
      .map((g) => g.filter((p) => !p.robot))
      .filter((g) => g.length);
    metrics([
      ["回答数", responseCount(members)],
      [
        snapshot.settled ? "欠測" : "未回答",
        members.filter(
          (p) =>
            !p.robot && p.status === (snapshot.settled ? "missing" : "pending"),
        ).length,
      ],
      [
        "全員回答の組",
        humanGroups.length
          ? humanGroups.filter((g) => g.every((p) => p.status === "active"))
              .length +
            " / " +
            humanGroups.length
          : "—",
      ],
    ]);
    render(
      results,
      all
        ? table(
            [
              snapshot.conditions ? "組・条件" : "グループ",
              "回答数",
              "拠出合計（点）",
              "平均（点）",
            ],
            rows,
          )
        : seatsTable(
            groups[0],
            snapshot.conditions?.[Number(groupSelect.value) - 1],
          ),
    );
  }
  async function selectRound() {
    const version = ++revision,
      n = Number(roundSelect.value);
    if (n && !archive.has(n)) {
      render(byId("dashboardStats"), "");
      render(results, "<p>読み込み中…</p>");
      try {
        const snapshot = await loadRound(n);
        if (version !== revision) return;
        archive.set(n, snapshot);
      } catch {
        if (version === revision) {
          render(
            results,
            '<button class="button secondary" type="button">もう一度試す</button>',
          );
          results.querySelector("button").onclick = selectRound;
        }
        return;
      }
    }
    renderDashboard();
  }
  function update(liveRound) {
    live = liveRound;
    students = new Map(live.progress.map((p) => [p.seat, p]));
    const groups = live.groups.map((_, i) => [i + 1, i + 1]);
    options(liveGroup, [["all", "すべて"], ...groups]);
    roster.hidden = !live.progress.length;
    byId("rosterFilter").hidden = !groups.length;
    dashboard.hidden = !live.round;
    renderRoster();
    options(groupSelect, [["all", "すべて"], ...groups]);
    const latestClosed = live.settled
      ? live.round
      : Math.max(0, live.round - 1);
    const rounds = Array.from({ length: latestClosed }, (_, i) => [
      latestClosed - i,
      "第 " + (latestClosed - i) + " 回",
    ]);
    options(roundSelect, [
      ["live", live.round ? "最新（第 " + live.round + " 回）" : "開始待ち"],
      ...rounds,
    ]);
    groupSelect.disabled = roundSelect.disabled = !groups.length;
    [liveGroup, groupSelect, roundSelect].forEach(syncGridPicker);
    renderDashboard();
  }
  function hide() {
    revision++;
    live = null;
    students.clear();
    archive.clear();
    dashboard.hidden = true;
    roster.hidden = true;
    for (const element of [
      liveGroup,
      groupSelect,
      roundSelect,
      byId("liveMembers"),
      byId("dashboardStats"),
      results,
    ])
      render(element, "");
  }
  liveGroup.onchange = renderRoster;
  groupSelect.onchange = renderDashboard;
  roundSelect.onchange = selectRound;
  return { update, hide };
}
