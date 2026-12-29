import { SUPABASE_URL, EMAIL_DOMAIN } from '../config.js';
import { h, ask, attempt, plural, toast } from './ui.js';
import { avatar, myProfile, pictureOf, showPicturesFrom, statusBadge } from './profile.js';
import { fromBase64, toBase64 } from './picture.js';
import { chat, questions, resources, guide, moderation } from './views.js';
import { crew } from './crew.js';
import { moonlight } from './moonlight.js';

const root = document.getElementById('app');
const TABS = { chat: ['Chat', chat], questions: ['Questions', questions], resources: ['Resource Centre', resources], guide: ['Course Guide', guide], crew: ['Crew', crew], moderation: ['Reports', moderation] };
const app = { backend: null, me: null, courses: [], course: null, tab: 'chat', place: 'course', moonlight: {}, roles: new Map(), stop: () => {} };

// Mustang shows this site inside itself and keeps its own Profile page in step through these two.
// A picture that couldn't be fetched is left out of the message, which Mustang takes as "no news".
async function tellMustang() {
  const out = window.webkit?.messageHandlers?.profile, me = app.me;
  if (!out) return;
  if (!me) return out.postMessage(null);
  const news = Object.fromEntries(['name', 'avatar', 'status', 'program', 'year', 'bio'].map(k => [k, me[k] ?? null]));
  try { news.picture = me.photo ? await toBase64(await pictureOf(me.photo)) : null; } catch {}
  if (app.me === me) out.postMessage(news);
}
/** `changes` holds only what changed: name, avatar, status, program, year, bio, and picture (a JPEG, or null for none). */
async function saveProfile({ picture, ...changes }) {
  if (picture !== undefined) app.me = await app.backend.savePicture(app.me, picture);
  if (Object.keys(changes).length) app.me = await app.backend.call('update_profile', { changes });
  await tellMustang();
}
window.commonRoom = {
  knowsDetails: true,
  /** Mustang has its own menu, so it says which part to show: 'moonlight', or 'courses' for the rest. */
  open(part) {
    const place = part === 'moonlight' ? 'moonlight' : app.place === 'moonlight' ? 'course' : app.place;
    if (place === app.place && app.inMustang) return;
    app.inMustang = true;
    app.place = place;
    if (document.querySelector('.shell')) layout();
  },
  async saveProfile({ picture, ...changes }) {
    if (picture !== undefined) {
      const now = app.me.photo ? await toBase64(await pictureOf(app.me.photo)) : null;
      if (picture !== now) changes.picture = picture && fromBase64(picture);
    }
    await saveProfile(changes);
    // Redrawing would lose what's being written. The profile page keeps its own drafts.
    if (![...document.querySelectorAll('main textarea:not([name=bio]), dialog')].some(el => el.value || el.open)) layout();
  },
};

async function start() {
  try {
    app.backend = SUPABASE_URL && !new URLSearchParams(location.search).has('demo') ? await (await import('./live-backend.js')).liveBackend() : await (await import('./demo-backend.js')).demoBackend();
    showPicturesFrom(app.backend);
    await enter();
  } catch (e) {
    console.error(e);
    root.replaceChildren(h('div', { class: 'gate card' }, h('h1', {}, 'The Common Room couldn\'t open'), h('p', {}, e.message), h('button', { class: 'primary', onclick: () => location.reload() }, 'Try Again')));
  }
}

async function enter() {
  if (!await app.backend.signedIn()) { app.me = null; tellMustang(); return signIn(); }
  app.me = await app.backend.call('me', {});
  tellMustang();
  if (!app.me) return chooseName();
  await refreshCourses();
  layout();
}

// ---------------------------------------------------------------- signing in

function gate(title, intro, label, input, action, submit, extra) {
  const go = h('button', { class: 'primary' }, action);
  root.replaceChildren(h('form', { class: 'gate card', onsubmit: e => { e.preventDefault(); attempt(go, () => submit(input.value.trim())); } },
    h('h1', {}, title), h('p', { class: 'muted' }, intro), h('label', {}, h('span', {}, label), input), go, extra));
  input.focus();
}

function signIn() {
  gate('Common Room', 'Chat, questions, shared notes and course guides, for each of your courses.', 'Western email',
    h('input', { type: 'email', required: true, autocomplete: 'email', placeholder: `you@${EMAIL_DOMAIN}` }), 'Email Me a Code', async email => {
      if (!email.toLowerCase().endsWith('@' + EMAIL_DOMAIN)) throw new Error(`Use your @${EMAIL_DOMAIN} email address.`);
      await app.backend.sendCode(email);
      gate('Check your email', `We sent a code to ${email}. It can take a minute, and may land in Junk.`, 'Code',
        h('input', { required: true, inputmode: 'numeric', autocomplete: 'one-time-code' }), 'Sign In',
        async code => { await app.backend.checkCode(email, code); await enter(); },
        h('button', { type: 'button', class: 'quiet', onclick: signIn }, 'Use a different email'));
    }, h('small', {}, 'Run by students. Not an official Western University site.'));
}

function chooseName() {
  gate('What should classmates call you?', 'Only people in your courses see this name. Your email is never shown.', 'Display name',
    h('input', { required: true, minlength: '2', maxlength: '40', autocomplete: 'nickname' }), 'Continue',
    async name => { await app.backend.call('save_profile', { name }); await enter(); });
}

// ---------------------------------------------------------------- the page

async function refreshCourses() {
  app.courses = (await app.backend.call('my_courses', {})).map((c, i) => ({ ...c, slot: i % 8 }));
  app.course = app.courses.find(c => c.id === app.course?.id) ?? app.courses[0] ?? null;
}

function layout() {
  app.stop();
  const { course, backend } = app;
  root.replaceChildren(
    ...(backend.isDemo ? [demoBar()] : []),
    h('div', { class: 'shell' + (app.inMustang && app.place === 'moonlight' ? ' alone' : '') },
      h('nav', { 'aria-label': 'Your courses' },
        h('h1', { class: 'brand' }, 'Common Room'),
        h('ul', {}, app.courses.map(c => h('li', {}, h('button', { class: `course slot${c.slot}`, 'aria-current': c.id === course?.id && app.place === 'course' && 'page', onclick: () => { app.course = c; app.place = 'course'; if (app.tab === 'moderation' && !c.moderator) app.tab = 'chat'; layout(); } },
          h('span', { class: 'dot' }), h('span', {}, h('strong', {}, c.code), h('small', {}, c.name)))))),
        h('button', { class: 'join', onclick: joinCourse }, 'Join a Course'),
        !app.inMustang && h('button', { class: 'course moon-link', 'aria-current': app.place === 'moonlight' && 'page', onclick: () => { app.place = 'moonlight'; layout(); } }, h('img', { src: 'avatars/moon.svg', alt: '' }), h('strong', {}, 'Moonlight')),
        h('div', { class: 'who' }, h('button', { class: 'course', 'aria-label': `Your profile, ${app.me.name}`, 'aria-current': app.place === 'profile' && 'page', onclick: () => { app.place = 'profile'; layout(); } },
            avatar(app.me), h('span', {}, h('strong', {}, app.me.name), statusBadge(app.me) || h('small', {}, 'Profile'))),
          !backend.isDemo && h('button', { class: 'quiet', onclick: async () => { await backend.signOut(); app.stop(); app.me = null; app.place = 'course'; app.moonlight = {}; tellMustang(); signIn(); } }, 'Sign Out'))),
      h('main', {}, app.place === 'moonlight' ? moonlightPage() : app.place === 'profile' ? myProfile({ backend, me: app.me, save: async changes => { await saveProfile(changes); layout(); } }) : course ? coursePage(course) : h('div', { class: 'card empty' }, h('h2', {}, 'Join your first course'), h('p', { class: 'muted' }, 'Search for a course code. If nobody has added it yet, you can.'), h('button', { class: 'primary', onclick: joinCourse }, 'Join a Course')))));
}

function moonlightPage() {
  requestAnimationFrame(() => document.querySelector('.moon-link')?.scrollIntoView({ inline: 'center', block: 'nearest' })); // On a phone the menu scrolls.
  if (app.moonlight.of !== app.me.id) app.moonlight = { of: app.me.id };
  const { page, stop } = moonlight({ backend: app.backend, me: app.me, state: app.moonlight, editProfile: !app.inMustang && (() => { app.place = 'profile'; layout(); }) });
  app.stop = () => { stop(); app.stop = () => {}; };
  return page;
}

function coursePage(course) {
  const body = h('section', { class: 'view' });
  const tabs = Object.entries(TABS).filter(([k]) => k !== 'moderation' || course.moderator);
  const buttons = tabs.map(([key, [label]]) => h('button', { role: 'tab', 'aria-selected': String(key === app.tab), onclick: () => { app.tab = key; layout(); } }, label));
  requestAnimationFrame(() => buttons.find(b => b.ariaSelected === 'true')?.scrollIntoView({ inline: 'center', block: 'nearest' })); // On a phone the row of tabs scrolls.
  // Who has which role, for the badges beside names. Kept between tabs, so only a course's first page waits for it.
  const context = { backend: app.backend, me: app.me, course, body, roles: app.roles.get(course.id),
    async loadCrew() {
      const people = await app.backend.call('list_crew', { course: course.id }).catch(() => null);
      if (people) app.roles.set(course.id, context.roles = new Map(people.filter(p => p.role).map(p => [p.id, p.role])));
      context.roles ??= new Map();
    } };
  let queued, left = false, show = () => {};
  const start = () => { if (!left) show = TABS[app.tab][1](context); };
  const known = Boolean(context.roles), team = context.loadCrew();
  if (known) start(); else team.then(start);
  const refresh = table => { if (table === 'all') context.loadCrew(); show(table); };
  const unwatch = app.backend.watch(course.id, table => { clearTimeout(queued); queued = setTimeout(() => refresh(table), 80); });
  app.stop = () => { left = true; clearTimeout(queued); unwatch(); app.stop = () => {}; };
  return [
    h('header', { class: `course-head slot${course.slot}` }, h('div', {}, h('h2', {}, course.code), h('p', { class: 'muted' }, `${course.name}, ${plural(course.members, 'member')}`)),
      h('button', { class: 'quiet', onclick: () => ask({ title: `Leave ${course.code}?`, intro: 'Your posts and files stay. You can join again at any time.', fields: [], action: 'Leave', save: async () => { await app.backend.call('leave_course', { course: course.id }); app.course = null; app.tab = 'chat'; await refreshCourses(); layout(); } }) }, 'Leave Course')),
    h('div', { role: 'tablist', class: 'tabs', 'aria-label': course.code }, buttons), body];
}

function demoBar() {
  const pick = h('select', { 'aria-label': 'Pretend student', onchange: async e => { app.roles.clear(); app.backend.become(e.target.value); app.course = null; if (app.place !== 'moonlight') app.place = 'course'; app.tab = 'chat'; await enter(); } },
    app.backend.people.map(p => h('option', { value: p }, p)));
  pick.value = app.backend.current();
  return h('div', { class: 'demo' }, h('span', {}, 'Demo with pretend students. Nothing here is real, saved or shared.'), h('label', {}, 'You are ', pick));
}

function joinCourse() {
  const results = h('div', { class: 'results', 'aria-live': 'polite' });
  const code = h('input', { required: true, placeholder: 'BIOLOGY 2382B', autocomplete: 'off' });
  const dialog = h('dialog', { 'aria-label': 'Join a course' });
  const join = async (args, button) => {
    const id = await attempt(button, () => app.backend.call('join_course', args));
    if (!id) return;
    dialog.close();
    await refreshCourses();
    app.course = app.courses.find(c => c.id === id); app.tab = 'chat'; app.place = 'course';
    layout();
    toast(`You joined ${app.course.code}.`);
  };
  let latest = 0;
  code.addEventListener('input', async () => {
    const q = code.value.trim(), mine = ++latest;
    if (q.length < 2) return results.replaceChildren();
    const found = await app.backend.call('find_courses', { q }).catch(() => []);
    if (mine !== latest) return;
    const tidy = q.toUpperCase().replace(/^([A-Z]{2,10})[\s_-]*([0-9]{4}[A-Z]?)$/, '$1 $2'), isCode = /^[A-Z]{2,10} [0-9]{4}[A-Z]?$/.test(tidy);
    const name = h('input', { placeholder: 'Course name', maxlength: '80', 'aria-label': 'Course name' });
    results.replaceChildren(
      ...found.map(c => h('button', { type: 'button', class: 'result', onclick: e => join({ code: c.code }, e.currentTarget) }, h('strong', {}, c.code), ` ${c.name}`, h('small', {}, plural(c.members, 'member')))),
      ...(isCode && !found.some(c => c.code === tidy) && !app.courses.some(c => c.code === tidy)
        ? [h('p', { class: 'muted' }, `${tidy} isn't here yet. Add it and you'll be its first moderator.`), h('div', { class: 'row' }, name, h('button', { type: 'button', onclick: e => join({ code: tidy, name: name.value }, e.currentTarget) }, 'Add Course'))]
        : found.length ? [] : [h('p', { class: 'muted' }, 'No other course matches. Type a full code, such as CHEM 2223B, to add one.')]));
  });
  dialog.append(h('form', { onsubmit: e => { e.preventDefault(); results.querySelector('button')?.click(); } }, h('h2', {}, 'Join a course'), h('label', {}, h('span', {}, 'Course code or name'), code), results,
    h('div', { class: 'row end' }, h('button', { type: 'button', onclick: () => dialog.close() }, 'Close'))));
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}

start();
