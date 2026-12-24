function scoreField(id, label) {
  return `<div class="score-row">
    <button class="score-field" type="button" id="${id}" aria-controls="prePicker">
      <span>${label}</span><strong>— 点</strong>
    </button>
  </div>`;
}

export function preTaskForm({ single, conditional, pairedRevision }, options) {
  const first = single
    ? `<fieldset class="single-field"><legend>質問1</legend>
      <p>他の4人がグループ口座に何点入れるかは分かりません。この状況において、あなたは20点のうち、グループ口座に何点入れますか。残りは個人口座に入ります。</p>
      ${scoreField("pre", "グループ口座への振込")}</fieldset>`
    : "";
  const schedule = conditional
    ? `<fieldset class="conditional-fields"><legend>質問${single ? 2 : 1}</legend>
      <p>他の4人がグループ口座に入れる点数の平均が次の値だった場合、あなたは20点のうち、グループ口座に何点入れますか。</p>
      ${pairedRevision ? "<p>例：『他の4人の平均が8点のとき』の欄には、他の4人が平均8点を入れたと分かったときに、あなたが入れたい点数を選びます。11個の欄は別々の場面です。</p>" : ""}
      ${Array.from({ length: 11 }, (_, i) => scoreField("c" + i, pairedRevision ? "他の4人の平均が " + 2 * i + " 点のとき" : "平均 " + 2 * i + " 点")).join("")}</fieldset>`
    : "";
  return `<form class="task-form pre-form${pairedRevision ? " paired-pre" : ""}">
    <div class="pre-workspace">
      <div class="pre-questions">${first}${schedule}</div>
      <div class="pre-picker" id="prePicker" role="group" aria-labelledby="prePickerTitle">
        <strong id="prePickerTitle" aria-live="polite" aria-atomic="true"></strong>
        <div class="grid">${options}</div>
      </div>
    </div>
    <div class="task-actions"><button type="submit" id="ready" disabled>回答を確定</button></div>
  </form>`;
}

export function mountPreTask(form, draft, saveDraft) {
  const fields = [...form.querySelectorAll(".score-field")];
  const workspace = form.querySelector(".pre-workspace");
  const picker = form.querySelector("#prePicker");
  const title = form.querySelector("#prePickerTitle");
  const keys = [...picker.querySelectorAll("button")];
  const submit = form.querySelector("#ready");
  const mobile = window.matchMedia("(max-width: 760px)");
  let active;

  function placePicker() {
    const target = mobile.matches ? active.parentElement : workspace;
    if (picker.parentElement !== target) target.append(picker);
  }

  function selectField(field, reveal = true) {
    active?.removeAttribute("aria-current");
    active = field;
    draft.activeField = field.id;
    field.setAttribute("aria-current", "true");
    placePicker();
    const question = field.closest("fieldset").querySelector("legend");
    title.textContent =
      question.textContent + "　" + field.firstElementChild.textContent;
    for (const key of keys) {
      const selected = key.value === field.value;
      key.setAttribute("aria-pressed", String(selected));
      key.toggleAttribute("data-selected", selected);
    }
    if (reveal) {
      field.parentElement.scrollIntoView({ block: "nearest" });
      if (!mobile.matches) picker.scrollIntoView({ block: "nearest" });
    }
  }

  function renderAnswer(field) {
    field.lastElementChild.textContent = (field.value || "—") + " 点";
  }

  const unanswered = (field) => field.value === "";
  for (const field of fields) {
    renderAnswer(field);
    field.onclick = (event) => {
      selectField(field);
      if (event.detail === 0)
        (keys.find((key) => key.value === field.value) ?? keys[0]).focus({
          preventScroll: true,
        });
    };
  }
  for (const key of keys) {
    key.onclick = (event) => {
      active.value = key.value;
      draft.fields[active.id] = key.value;
      saveDraft?.();
      renderAnswer(active);
      const next =
        fields.slice(fields.indexOf(active) + 1).find(unanswered) ??
        fields.find(unanswered);
      const completed = !next && submit.disabled;
      submit.disabled = Boolean(next);
      selectField(next ?? active);
      if (completed) submit.scrollIntoView({ block: "nearest" });
      if (event.detail === 0)
        (completed ? submit : key).focus({ preventScroll: true });
    };
  }
  submit.disabled = fields.some(unanswered);
  selectField(
    fields.find((field) => field.id === draft.activeField) ??
      fields.find(unanswered) ??
      fields[0],
    false,
  );
  mobile.addEventListener("change", placePicker);
  return () => mobile.removeEventListener("change", placePicker);
}
