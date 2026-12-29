import { h, attempt, toast } from './ui.js';

export const AVATARS = [['whale', 'Whale'], ['moon', 'Melting moon'], ['eye', 'Eye'], ['tower', 'Tower'], ['tree', 'Floating tree'], ['planet', 'Planet'], ['door', 'Door to the stars'], ['zipper', 'Zipper'], ['bird', 'Bird'], ['owl', 'Owl']];
export const STATUSES = [['studying', 'Studying'], ['helping', 'Free to help'], ['group', 'Looking for a study group'], ['break', 'On a break']];
const label = (list, key) => list.find(([k]) => k === key)?.[1];

/** The person's drawing, or their first letter until they pick one. */
export const avatar = (person, kind = '') => label(AVATARS, person.avatar)
  ? h('img', { class: `avatar ${kind}`, src: `avatars/${person.avatar}.svg`, alt: '' })
  : h('span', { class: `avatar ${kind}`, 'aria-hidden': 'true' }, [...person.name][0]?.toUpperCase() ?? '?');

export const statusBadge = person => label(STATUSES, person.status) && h('span', { class: 'badge' }, label(STATUSES, person.status));

const facts = p => h('dl', { class: 'facts' }, [['Messages', p.messages], ['Answers', p.answers], ['Solved a question', p.solved], ['Files shared', p.files]].map(([name, n]) => h('div', {}, h('dt', {}, name), h('dd', {}, String(n)))));
const since = p => `Joined ${new Date(p.since).toLocaleDateString([], { month: 'long', year: 'numeric' })}`;

/** A classmate's profile, in a dialog. */
export async function showProfile(backend, who) {
  const p = who && await attempt(null, () => backend.call('get_profile', { who }));
  if (!p?.id) return;
  const dialog = h('dialog', { 'aria-label': p.name }, h('div', { class: 'person' }, avatar(p, 'large'), h('div', {}, h('h2', {}, p.name), statusBadge(p), h('p', { class: 'muted' }, since(p)))),
    h('p', { class: 'muted' }, p.courses.join(', ')), facts(p), h('form', { method: 'dialog' }, h('div', { class: 'row end' }, h('button', {}, 'Close'))));
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}

/** Your own profile page. `save` gets the new name, avatar and status. */
export function myProfile({ backend, me, save }) {
  const page = h('section', { class: 'view' });
  const store = async (change, button) => { if (await attempt(button, () => save({ name: me.name, avatar: me.avatar, status: me.status, ...change }))) toast('Profile saved.'); };
  const name = h('input', { value: me.name, required: true, minlength: '2', maxlength: '40', autocomplete: 'nickname', 'aria-label': 'Display name' });
  const numbers = h('div', {});
  page.append(
    h('div', { class: 'card' }, h('div', { class: 'person' }, avatar(me, 'large'), h('div', {}, h('h2', {}, me.name), statusBadge(me))), numbers),
    h('div', { class: 'card' }, h('h3', {}, 'Avatar'), h('div', { class: 'avatars', role: 'group', 'aria-label': 'Avatar' }, AVATARS.map(([key, title]) =>
      h('button', { 'aria-pressed': String(key === me.avatar), 'aria-label': title, title, onclick: e => store({ avatar: key }, e.currentTarget) }, avatar({ avatar: key, name: title }))))),
    h('div', { class: 'card' }, h('h3', {}, 'Status'), h('div', { class: 'chips', role: 'group', 'aria-label': 'Status' }, STATUSES.map(([key, title]) =>
      h('button', { 'aria-pressed': String(key === me.status), onclick: e => store({ status: key === me.status ? null : key }, e.currentTarget) }, title)))),
    h('form', { class: 'card', onsubmit: e => { e.preventDefault(); store({ name: name.value.trim() }, e.submitter); } }, h('h3', {}, 'Display name'), h('div', { class: 'row' }, name, h('button', { class: 'primary' }, 'Save'))));
  attempt(null, async () => { const p = await backend.call('get_profile', { who: me.id }); numbers.replaceChildren(facts(p), h('p', { class: 'muted' }, since(p))); });
  return page;
}
