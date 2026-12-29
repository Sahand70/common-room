// Small helpers. Everything students type is added as text, never as HTML.

export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat(Infinity).filter(c => c !== null && c !== undefined && c !== false));
  return el;
}

/** Works where crypto.randomUUID doesn't, such as inside Mustang. */
export const newID = () => [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');

export const plural = (n, word) => `${n} ${word}${Number(n) === 1 ? '' : 's'}`;

export function when(value) {
  const d = new Date(value), now = new Date(), time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (d.toDateString() === now.toDateString()) return time;
  return d.toLocaleDateString([], { month: 'short', day: 'numeric', ...(d.getFullYear() !== now.getFullYear() && { year: 'numeric' }) }) + ', ' + time;
}

export const size = bytes => bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1e6).toFixed(1)} MB`;

let toastTimer;
export function toast(message, isError = false) {
  document.querySelector('.toast')?.remove();
  const el = h('div', { class: 'toast' + (isError ? ' error' : ''), role: isError ? 'alert' : 'status' }, message);
  (document.querySelector('dialog[open]') ?? document.body).append(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.remove(), 6000);
}

/** Runs something that may fail, with the button disabled meanwhile. Returns undefined if it failed. */
export async function attempt(button, work) {
  if (button?.disabled) return;
  if (button) button.disabled = true;
  try { return (await work()) ?? true; }
  catch (e) { toast(friendly(e), true); }
  finally { if (button) button.disabled = false; }
}

function friendly(e) {
  const m = e?.message ?? '';
  if (/failed to fetch|networkerror|load failed/i.test(m)) return 'You seem to be offline. Check your connection and try again.';
  if (/violates check constraint|value too long/.test(m)) return 'That\'s too short or too long.';
  return m || 'Something went wrong. Try again.';
}

/** A small form in a dialog. `save` gets the values; the dialog closes when it succeeds. */
export function ask({ title, intro, fields, action, save }) {
  const inputs = {};
  const rows = fields.map(f => {
    const props = { name: f.name, required: f.required !== false && f.type !== 'checkbox', maxlength: f.max && String(f.max), placeholder: f.placeholder, accept: f.accept };
    const el = inputs[f.name] = f.type === 'textarea' ? h('textarea', { ...props, rows: '5' })
      : f.type === 'select' ? h('select', props, f.options.map(([v, label]) => h('option', { value: v }, label)))
      : h('input', { ...props, type: f.type ?? 'text' });
    if (f.value) el.value = f.value;
    return f.type === 'checkbox' ? h('label', { class: 'check' }, el, h('span', {}, f.label)) : h('label', {}, h('span', {}, f.label), el);
  });
  const go = h('button', { class: 'primary' }, action);
  const dialog = h('dialog', { 'aria-label': title }, h('form', { onsubmit: async e => {
    e.preventDefault();
    const values = Object.fromEntries(fields.map(f => [f.name, f.type === 'checkbox' ? inputs[f.name].checked : f.type === 'file' ? inputs[f.name].files[0] : inputs[f.name].value.trim()]));
    if (await attempt(go, () => save(values))) { keepToasts(); dialog.close(); }
  } }, h('h2', {}, title), intro && h('p', { class: 'muted' }, intro), rows,
    h('div', { class: 'row end' }, h('button', { type: 'button', onclick: () => dialog.close() }, 'Cancel'), go)));
  const keepToasts = () => document.body.append(...dialog.querySelectorAll('.toast')); // A thank-you outlives its dialog.
  dialog.addEventListener('close', () => { keepToasts(); dialog.remove(); });
  document.body.append(dialog);
  dialog.showModal();
}

export function confirmFirst(title, intro, action, work) {
  ask({ title, intro, fields: [], action, save: work });
}
