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
    const anchor = trigger.getBoundingClientRect();
    const { width, height } = dialog.getBoundingClientRect();
    const left = Math.max(
      8,
      Math.min(anchor.left, document.documentElement.clientWidth - width - 8),
    );
    const below = anchor.bottom + 4;
    const above = anchor.top - height - 4;
    let top = (innerHeight - height) / 2;
    if (below + height <= innerHeight - 8) top = below;
    else if (above >= 8) top = above;
    dialog.style.left = left + "px";
    dialog.style.top = Math.max(8, top) + "px";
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
