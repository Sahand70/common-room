import { h, ask, attempt, toast } from './ui.js';
import { squarePicture } from './picture.js';
import { marka, ROLES } from './crew.js';

export const AVATARS = [['whale', 'Whale'], ['moon', 'Melting moon'], ['eye', 'Eye'], ['tower', 'Tower'], ['tree', 'Floating tree'], ['planet', 'Planet'], ['door', 'Door to the stars'], ['zipper', 'Zipper'], ['bird', 'Bird'], ['owl', 'Owl']];
const STATUS_IDEAS = ['Studying', 'Free to help', 'Looking for a study group', 'On a break'];
export const YEARS = [['1', '1st year'], ['2', '2nd year'], ['3', '3rd year'], ['4', '4th year'], ['5', '5th year or later'], ['grad', 'Graduate student']];
const label = (list, key) => list.find(([k]) => k === key)?.[1];

let backend;
const pictures = new Map(); // path to the promise of a picture
export function showPicturesFrom(source) { backend = source; }
export function pictureOf(path) {
  if (!pictures.has(path)) pictures.set(path, backend.picture(path).catch(e => { pictures.delete(path); throw e; }));
  return pictures.get(path);
}
const links = new Map(); // path to an address an <img> can show

const drawing = (person, kind) => label(AVATARS, person.avatar)
  ? h('img', { class: `avatar ${kind}`, src: `avatars/${person.avatar}.svg`, alt: '' })
  : h('span', { class: `avatar ${kind}`, 'aria-hidden': 'true' }, [...person.name][0]?.toUpperCase() ?? '?');

/** The person's own picture, or the drawing they picked, or their first letter. */
export function avatar(person, kind = '') {
  if (!person.photo) return drawing(person, kind);
  const img = h('img', { class: `avatar photo ${kind}`, alt: '', src: links.get(person.photo) });
  if (!img.src) pictureOf(person.photo).then(blob => {
    if (!links.has(person.photo)) links.set(person.photo, URL.createObjectURL(blob));
    img.src = links.get(person.photo);
  }).catch(() => img.replaceWith(drawing(person, kind)));
  return img;
}

export const statusBadge = person => person.status && h('span', { class: 'badge', title: person.status }, person.status);

const studies = p => (p.program || p.year) && h('p', {}, [p.program, label(YEARS, p.year)].filter(Boolean).join(', '));
const about = p => p.bio && h('p', { class: 'muted' }, p.bio);
const roles = p => p.roles.length > 0 && h('p', {}, p.roles.map(r => `${ROLES[r.role]} of ${r.course}`).join(', '));
const facts = p => h('dl', { class: 'facts' }, h('div', {}, h('dt', {}, 'Marka'), h('dd', {}, marka(p.marka))), [['Messages', p.messages], ['Answers', p.answers], ['Solved a question', p.solved], ['Files shared', p.files]].map(([name, n]) => h('div', {}, h('dt', {}, name), h('dd', {}, String(n)))));
const since = p => `Joined ${new Date(p.since).toLocaleDateString([], { month: 'long', year: 'numeric' })}`;

/** A classmate's profile, in a dialog. */
export async function showProfile(backend, who, me) {
  const p = who && await attempt(null, () => backend.call('get_profile', { who }));
  if (!p?.id) return;
  const dialog = h('dialog', { 'aria-label': p.name }, h('div', { class: 'person' }, avatar(p, 'large'), h('div', {}, h('h2', {}, p.name), studies(p), roles(p), statusBadge(p))),
    about(p), h('p', { class: 'muted' }, `${p.courses.join(', ')}. ${since(p)}`), facts(p), h('form', { method: 'dialog' }, h('div', { class: 'row end' }, p.id !== me.id && h('button', { type: 'button', class: 'quiet', onclick: () => { dialog.close(); report(backend, p); } }, 'Report'), h('button', {}, 'Close'))));
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}

const report = (backend, p) => ask({ title: `Report ${p.name}'s profile to the moderators`, fields: [{ name: 'reason', label: 'What\'s wrong with it?', max: 500 }], action: 'Report',
  save: async v => { await backend.call('report_profile', { who: p.id, reason: v.reason }); toast('Thanks. A moderator will look at it.'); } });

let draft = {}; // What's typed but not saved yet, kept while the page is redrawn.

/** Your own profile page. `save` gets only what changed. */
export function myProfile({ backend, me, save }) {
  if (draft.id !== me.id) draft = { id: me.id };
  const page = h('section', { class: 'view' }), numbers = h('div', {});
  const store = (change, button) => attempt(button, async () => { await save(change); toast('Profile saved.'); return true; });
  /** Saves a form and forgets its drafts, unless saving failed. */
  const submit = async (change, button) => {
    const kept = { ...draft };
    for (const key of Object.keys(change)) delete draft[key];
    if (!await store(change, button)) draft = kept;
  };
  const file = h('input', { type: 'file', accept: 'image/*', hidden: true, 'aria-label': 'Picture', onchange: () => {
    const chosen = file.files[0];
    file.value = '';
    if (chosen) attempt(upload, async () => { await save({ picture: await squarePicture(chosen) }); toast('Picture saved.'); });
  } });
  const upload = h('button', { onclick: () => file.click() }, me.photo ? 'Change Picture' : 'Upload a Picture');
  const drawings = h('div', { class: 'avatars', role: 'group', 'aria-label': 'Avatar', hidden: true }, AVATARS.map(([key, title]) =>
    h('button', { 'aria-pressed': String(key === me.avatar && !me.photo), 'aria-label': title, title, onclick: e => store({ avatar: key, ...(me.photo && { picture: null }) }, e.currentTarget) }, avatar({ avatar: key, name: title }))));
  const choose = h('button', { 'aria-expanded': 'false', onclick: () => { drawings.hidden = !drawings.hidden; choose.setAttribute('aria-expanded', String(!drawings.hidden)); } }, 'Choose an Avatar');
  const field = (name, title, el) => {
    Object.assign(el, { name, value: draft[name] ?? me[name] ?? '' });
    el.addEventListener('input', () => { draft[name] = el.value; });
    return title ? h('label', {}, h('span', {}, title), el) : el;
  };
  page.append(
    h('div', { class: 'card' }, h('div', { class: 'person' }, avatar(me, 'large'), h('div', {}, h('h2', {}, me.name), studies(me), statusBadge(me),
        h('div', { class: 'row' }, upload, file, choose, me.photo && h('button', { class: 'quiet', onclick: e => store({ picture: null }, e.currentTarget) }, 'Remove Picture')))),
      drawings, about(me), numbers),
    h('form', { class: 'card', onsubmit: e => { e.preventDefault(); submit({ status: e.target.elements.status.value.trim() || null }, e.submitter); } }, h('h3', {}, 'Status'),
      h('div', { class: 'row' }, field('status', '', h('input', { maxlength: '60', 'aria-label': 'Status', placeholder: 'What are you up to?' })), h('button', { class: 'primary' }, 'Save'),
        me.status && h('button', { type: 'button', class: 'quiet', onclick: e => submit({ status: null }, e.currentTarget) }, 'Clear')),
      h('div', { class: 'chips', role: 'group', 'aria-label': 'Ideas' }, STATUS_IDEAS.map(idea => h('button', { type: 'button', 'aria-pressed': String(idea === me.status), onclick: e => submit({ status: idea }, e.currentTarget) }, idea)))),
    h('form', { class: 'card', onsubmit: e => {
      e.preventDefault();
      const f = e.target.elements;
      submit({ name: f.name.value.trim(), program: f.program.value.trim() || null, year: f.year.value || null, bio: f.bio.value.trim() || null }, e.submitter);
    } }, h('h3', {}, 'About you'),
      field('name', 'Name', h('input', { required: true, minlength: '2', maxlength: '40', autocomplete: 'nickname' })),
      h('div', { class: 'pair' }, field('program', 'Program', h('input', { minlength: '2', maxlength: '60', placeholder: 'Medical Sciences' })),
        field('year', 'Year', h('select', {}, h('option', { value: '' }, 'Not set'), YEARS.map(([key, title]) => h('option', { value: key }, title))))),
      field('bio', 'About', h('textarea', { rows: '2', maxlength: '160', placeholder: 'What should classmates know about you?' })),
      h('div', { class: 'row end' }, h('button', { class: 'primary' }, 'Save'))));
  attempt(null, async () => { const p = await backend.call('get_profile', { who: me.id }); numbers.replaceChildren(...[roles(p)].filter(Boolean), facts(p), h('p', { class: 'muted' }, since(p))); });
  return page;
}
