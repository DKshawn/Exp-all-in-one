import { surveyChoices, waitingYen } from "../protocol";

export const exchangeNotice =
  "このラウンドから、各グループのメンバーが1人入れ替わります。";

export function exchangeTable(display, esc) {
  if (!display) return "";
  const { rows, moved, round } = display;
  const body = rows
    .map(({ label, amount, status }) => {
      const mine = label === "あなた";
      const name = mine ? "あなた" : "メンバー" + esc(label);
      const oldRow =
        name +
        (status === "out" ? "<span>別のグループへ移りました</span>" : "");
      const newRow = mine
        ? "新しいメンバー（あなた）"
        : "新しいメンバー（今回の" + esc(label) + "）";
      const drawNote =
        !moved && !rows.some((row) => row.status === "out")
          ? "<small>今回のA〜Dは改めて抽選しています。</small>"
          : "";
      return `<tr${status ? ' data-change="' + status + '"' : ""}><th scope="row">${status === "in" ? newRow + drawNote : oldRow}</th><td>${amount === null ? "" : amount + "点"}</td></tr>`;
    })
    .join("");
  return `<section class="panel exchange-table">${moved ? "<p>あなたは別のグループに移りました</p>" : ""}
  <table><caption>第${round - 1}回の結果</caption><thead><tr><th scope="col">前回のメンバー</th><th scope="col">配分</th></tr></thead>
  <tbody>${body}</tbody></table></section>`;
}

export function waitingScreen(reason) {
  const detail =
    reason === "remainder"
      ? `人数の都合で、あなたはこの部分には参加しません。コンピュータが無作為に選びました。この部分の報酬として定額${waitingYen.toLocaleString("ja-JP")}円を受け取ります。`
      : "事前課題の回答が完了しなかったため、今回は参加しません。";
  return `<section class="panel task pgg-waiting"><h1>待機中</h1><p>${detail}</p><p>次の実験までそのままお待ちください。</p></section>`;
}

export function surveyForm() {
  return `<section class="panel task" data-draft><h2>実験後の質問</h2><p>回答は任意です。報酬には影響しません。</p>
    <form class="task-form survey">
    <fieldset class="quiz-question"><legend>問1</legend>
    <p>メンバーが入れ替わったとき、移る人はどのように決まっていたと思いますか。</p>
    ${surveyChoices.map((text, i) => `<label><input type="radio" name="selection" id="selection${i}" value="${text}" required><span>${text}</span></label>`).join("")}
    <label for="explanation">自由記述</label><textarea id="explanation" rows="2" maxlength="1000"></textarea></fieldset>
    <fieldset class="quiz-question"><legend>問2</legend><p id="changePrompt">入れ替えの後、グループ口座への配分を変えましたか。変えた場合は、その理由を書いてください。</p>
    <textarea id="change" aria-labelledby="changePrompt" rows="3" maxlength="1000"></textarea></fieldset>
    <div class="task-actions"><button id="surveySubmit">回答を送信</button><button type="button" class="secondary" id="skipSurvey">回答しない</button></div>
  </form></section>`;
}
