// Keep the native form value and validation while showing every choice together.
export function syncGridPicker(select) {
  const selectedText = select.selectedOptions[0]?.textContent ?? "";
  const existing = select.nextElementSibling;
  if (existing?.classList.contains("grid-trigger")) {
    existing.textContent = selectedText;
    existing.disabled = select.disabled;
    return;
  }
  const label = select.labels[0];
  const trigger = document.createElement("button");
  trigger.id = select.id + "-trigger";
  trigger.type = "button";
  trigger.className = "secondary grid-trigger";
  trigger.setAttribute("aria-haspopup", "dialog");
  trigger.setAttribute("aria-labelledby", label.id + " " + trigger.id);
  trigger.textContent = selectedText;
  trigger.disabled = select.disabled;
  label.htmlFor = trigger.id;
  select.after(trigger);
  select.hidden = true;

  trigger.onclick = () => {
    const dialog = document.createElement("dialog");
    dialog.className = "grid-dialog";
    dialog.setAttribute("closedby", "any");
    dialog.setAttribute("aria-labelledby", label.id);
    const grid = document.createElement("div");
    grid.className = "grid-options";
    for (const option of select.options) {
      const choice = document.createElement("button");
      choice.type = "button";
      choice.value = option.value;
      if (option.hasAttribute("data-wide")) choice.dataset.wide = "";
      choice.textContent = option.textContent;
      choice.setAttribute("aria-pressed", String(option.selected));
      choice.autofocus = option.selected;
      choice.onclick = () => {
        select.value = option.value;
        trigger.textContent = option.textContent;
        select.dispatchEvent(new Event("change", { bubbles: true }));
        dialog.close();
      };
      grid.append(choice);
    }
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "secondary";
    cancel.textContent = "閉じる";
    cancel.onclick = () => dialog.close();
    dialog.append(grid, cancel);
    dialog.addEventListener("close", () => dialog.remove(), { once: true });
    trigger.after(dialog);
    dialog.showModal();
  };
  select.addEventListener("invalid", (event) => {
    event.preventDefault();
    if (
      select.form?.querySelector("select.grid-select:invalid") === select &&
      !select.form.querySelector("dialog[open]")
    ) {
      trigger.focus();
      trigger.click();
    }
  });
}
