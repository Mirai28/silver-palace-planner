/** Tiny DOM helpers shared by the UI modules. */
const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** Escape text before putting it into an HTML string. Always use for names from data files. */
function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

const fmt = (n) => Number(n || 0).toLocaleString("en-US");

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/**
 * Event delegation: handle clicks (or other events) on elements carrying a
 * data-action attribute. `handlers` maps action name -> (element, event).
 */
function delegate(root, eventName, handlers) {
  root.addEventListener(eventName, (ev) => {
    const el = ev.target.closest?.("[data-action]");
    if (!el || !root.contains(el)) return;
    const fn = handlers[el.dataset.action];
    if (fn) fn(el, ev);
  });
}

let toastTimer;
/**
 * Show a short message. With `actionLabel` and `onAction` it also shows a button
 * (e.g. Undo) and stays up longer.
 */
function toast(message, { actionLabel, onAction, duration } = {}) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = message;
  el.classList.toggle("has-action", !!actionLabel);
  if (actionLabel) {
    const btn = document.createElement("button");
    btn.className = "toast-action";
    btn.textContent = actionLabel;
    btn.addEventListener("click", () => {
      el.classList.remove("show");
      clearTimeout(toastTimer);
      onAction?.();
    });
    el.append(btn);
  }
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), duration || (actionLabel ? 7000 : 2200));
}

/* ---------------- modal ---------------- */

const modalStack = [];
document.addEventListener("keydown", (ev) => {
  if (ev.key === "Escape" && !ev.defaultPrevented && modalStack.length) {
    ev.preventDefault();
    modalStack[modalStack.length - 1].close();
  }
});

/** Show a modal with arbitrary HTML. Returns a close() function. */
function openModal(html, { onClose } = {}) {
  const prevFocus = document.activeElement;
  const overlay = document.createElement("div");
  overlay.className = "modal-overlay open";
  overlay.innerHTML = `<div class="modal" role="dialog" aria-modal="true" tabindex="-1">${html}</div>`;
  let closed = false;
  const entry = {};
  const close = () => {
    if (closed) return;
    closed = true;
    const idx = modalStack.indexOf(entry);
    if (idx >= 0) modalStack.splice(idx, 1);
    overlay.remove();
    onClose?.();
    if (prevFocus?.isConnected) prevFocus.focus?.();
  };
  entry.close = close;
  modalStack.push(entry);
  overlay.addEventListener("mousedown", (e) => {
    if (e.target === overlay) close();
  });
  overlay.addEventListener("click", (e) => {
    if (e.target.closest("[data-close]")) close();
  });
  document.body.appendChild(overlay);
  overlay.querySelector(".modal")?.focus?.();
  return { close, root: overlay };
}

/** Ask the player to confirm something. Resolves true/false. */
function confirmDialog(title, sub, { confirmLabel = "Confirm", cancelLabel = "Cancel", danger = false } = {}) {
  return new Promise((resolve) => {
    const { close, root } = openModal(
      `<div class="modal-title">${esc(title)}</div>
     <div class="modal-sub">${esc(sub)}</div>
     <div class="modal-actions">
       <button class="btn" data-close data-no>${esc(cancelLabel)}</button>
       <button class="btn ${danger ? "btn-danger" : "btn-primary"}" data-yes>${esc(confirmLabel)}</button>
     </div>`,
      { onClose: () => resolve(false) },
    );
    root.querySelector("[data-yes]").addEventListener("click", () => {
      resolve(true);
      close();
    });
  });
}

export { $, $$, esc, fmt, delegate, toast, openModal, confirmDialog };
