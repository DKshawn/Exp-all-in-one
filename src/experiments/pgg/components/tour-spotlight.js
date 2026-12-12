const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

// The target stays in the round layout. The bubble shares its document coordinates,
// so they move together when a participant scrolls or zooms.
function position(root, target, bubble) {
  const viewport = document.documentElement.clientWidth;
  const height = window.innerHeight;
  const pad = 14;
  const gap = 26;
  const origin = root.getBoundingClientRect();
  const box = target.getBoundingClientRect();
  const centerX = box.left + box.width / 2;
  const centerY = box.top + box.height / 2;
  const width = bubble.offsetWidth;
  const roomLeft = box.left - pad - gap;
  const roomRight = viewport - box.right - pad - gap;
  const beside = Math.max(roomLeft, roomRight) >= width;
  const available = height - 2 * pad - (beside ? 0 : box.height + gap + 10);
  bubble.style.maxHeight = Math.max(280, Math.floor(available)) + "px";
  const size = bubble.offsetHeight;
  let side, left, top, tip;
  if (beside) {
    side = roomLeft > roomRight ? "left" : "right";
    left = side === "left" ? box.left - gap - width : box.right + gap;
    top = Math.max(pad - window.scrollY, centerY - size / 2);
    tip = clamp(centerY - top, 24, size - 24);
  } else {
    const above =
      box.top + window.scrollY >= size + gap + pad &&
      box.bottom + gap + size + pad > height;
    side = above ? "above" : "below";
    top = above ? box.top - size - gap : box.bottom + gap;
    left = clamp(centerX - width / 2, pad, viewport - width - pad);
    tip = clamp(centerX - left, 24, width - 24);
  }
  bubble.dataset.side = side;
  bubble.style.setProperty("--tip", tip + "px");
  bubble.style.left = left - origin.left + "px";
  bubble.style.top = top - origin.top + "px";
  root.style.minHeight = Math.ceil(top - origin.top + size + pad) + "px";

  const start = Math.min(box.top - 10, top) - pad;
  const end = Math.max(box.bottom + 10, top + size) + pad;
  if (start < 0 || end > height) {
    const delta = start < 0 || end - start > height ? start : end - height;
    window.scrollBy({ top: delta, behavior: "instant" });
  }
}

// Make the dimmed controls unreachable by pointer and keyboard, including the
// platform header and demo toolbar. Preserve any existing inert state.
function isolate(target, bubble) {
  const hidden = [];
  for (
    let node = target;
    node && node !== document.body;
    node = node.parentElement
  ) {
    for (const sibling of node.parentElement.children) {
      if (
        sibling === node ||
        sibling === bubble ||
        sibling.inert ||
        sibling.matches("script,style,link,#error")
      )
        continue;
      sibling.inert = true;
      hidden.push(sibling);
    }
  }
  return () => {
    for (const el of hidden) el.inert = false;
  };
}

export function spotlight(root, target, bubble, close) {
  target.classList.add("tour-target");
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  const restore = isolate(target, bubble);
  const events = new AbortController();
  const { signal } = events;
  root.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
      }
    },
    { signal },
  );
  const arrange = () => {
    if (!root.isConnected || signal.aborted) return;
    position(root, target, bubble);
    const text = bubble.querySelector(".tour-copy");
    text.tabIndex = text.scrollHeight > text.clientHeight ? 0 : -1;
  };
  const observer = new ResizeObserver(arrange);
  for (const el of [root, target, bubble]) observer.observe(el);
  window.addEventListener("resize", arrange, { signal });
  arrange();
  requestAnimationFrame(() => {
    if (!signal.aborted)
      bubble.querySelector("#tourTitle").focus({ preventScroll: true });
  });
  return () => {
    observer.disconnect();
    events.abort();
    restore();
    root.removeAttribute("role");
    root.removeAttribute("aria-modal");
    root.style.removeProperty("min-height");
  };
}
