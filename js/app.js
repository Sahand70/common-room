import { SUPABASE_URL, EMAIL_DOMAIN } from '../config.js';
import { h, ask, attempt, plural, toast } from './ui.js';
import { avatar, myProfile, statusBadge } from './profile.js';
import { chat, questions, resources, guide, moderation } from './views.js';

const root = document.getElementById('app');
const TABS = { chat: ['Chat', chat], questions: ['Questions', questions], resources: ['Resource Centre', resources], guide: ['Course Guide', guide], moderation: ['Reports', moderation] };
const app = { backend: null, me: null, courses: [], course: null, tab: 'chat', profile: false, stop: () => {} };

// Study Timer shows this site inside itself and keeps its own Profile page in step through these two.
const tellStudyTimer = () => window.webkit?.messageHandlers?.profile?.postMessage(app.me && { name: app.me.name, avatar: app.me.avatar ?? null, status: app.me.status ?? null });
const saveProfile = async v => { app.me = await app.backend.call('edit_profile', v); tellStudyTimer(); layout(); };
window.commonRoom = {
  async saveProfile(v) {
    const writing = [...document.querySelectorAll('main textarea, dialog')].some(el => el.value || el.open);
    if (!writing) return saveProfile(v);
    app.me = await app.backend.call('edit_profile', v); // Redrawing would lose what's being written.
    tellStudyTimer();
  },
};

async function start() {
  try {
    app.backend = SUPABASE_URL && !new URLSearchParams(location.search).has('demo') ? await (await import('./live-backend.js')).liveBackend() : await (await import('./demo-backend.js')).demoBackend();
    await enter();
  } catch (e) {
    console.error(e);
    root.replaceChildren(h('div', { class: 'gate card' }, h('h1', {}, 'The Common Room couldn\'t open'), h('p', {}, e.message), h('button', { class: 'primary', onclick: () => location.reload() }, 'Try Again')));
  }
}

async function enter() {
  if (!await app.backend.signedIn()) { app.me = null; tellStudyTimer(); return signIn(); }
  app.me = await app.backend.call('me', {});
  tellStudyTimer();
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
    h('div', { class: 'shell' },
      h('nav', { 'aria-label': 'Your courses' },
        h('h1', { class: 'brand' }, 'Common Room'),
        h('ul', {}, app.courses.map(c => h('li', {}, h('button', { class: `course slot${c.slot}`, 'aria-current': c.id === course?.id && !app.profile && 'page', onclick: () => { app.course = c; app.profile = false; if (app.tab === 'moderation' && !c.moderator) app.tab = 'chat'; layout(); } },
          h('span', { class: 'dot' }), h('span', {}, h('strong', {}, c.code), h('small', {}, c.name)))))),
        h('button', { class: 'join', onclick: joinCourse }, 'Join a Course'),
        h('div', { class: 'who' }, h('button', { class: 'course', 'aria-label': `Your profile, ${app.me.name}`, 'aria-current': app.profile && 'page', onclick: () => { app.profile = true; layout(); } },
            avatar(app.me), h('span', {}, h('strong', {}, app.me.name), statusBadge(app.me) || h('small', {}, 'Profile'))),
          !backend.isDemo && h('button', { class: 'quiet', onclick: async () => { await backend.signOut(); app.stop(); app.me = null; app.profile = false; tellStudyTimer(); signIn(); } }, 'Sign Out'))),
      h('main', {}, app.profile ? myProfile({ backend, me: app.me, save: saveProfile }) : course ? coursePage(course) : h('div', { class: 'card empty' }, h('h2', {}, 'Join your first course'), h('p', { class: 'muted' }, 'Search for a course code. If nobody has added it yet, you can.'), h('button', { class: 'primary', onclick: joinCourse }, 'Join a Course')))));
}

function coursePage(course) {
  const body = h('section', { class: 'view' });
  const tabs = Object.entries(TABS).filter(([k]) => k !== 'moderation' || course.moderator);
  const buttons = tabs.map(([key, [label]]) => h('button', { role: 'tab', 'aria-selected': String(key === app.tab), onclick: () => { app.tab = key; layout(); } }, label));
  const context = { backend: app.backend, me: app.me, course, body };
  const refresh = TABS[app.tab][1](context);
  let queued;
  const unwatch = app.backend.watch(course.id, table => { clearTimeout(queued); queued = setTimeout(() => refresh(table), 80); });
  app.stop = () => { clearTimeout(queued); unwatch(); app.stop = () => {}; };
  return [
    h('header', { class: `course-head slot${course.slot}` }, h('div', {}, h('h2', {}, course.code), h('p', { class: 'muted' }, `${course.name}, ${plural(course.members, 'member')}`)),
      h('button', { class: 'quiet', onclick: () => ask({ title: `Leave ${course.code}?`, intro: 'Your posts and files stay. You can join again at any time.', fields: [], action: 'Leave', save: async () => { await app.backend.call('leave_course', { course: course.id }); app.course = null; app.tab = 'chat'; await refreshCourses(); layout(); } }) }, 'Leave Course')),
    h('div', { role: 'tablist', class: 'tabs', 'aria-label': course.code }, buttons), body];
}

function demoBar() {
  const pick = h('select', { 'aria-label': 'Pretend student', onchange: async e => { app.backend.become(e.target.value); app.course = null; app.profile = false; app.tab = 'chat'; await enter(); } },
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
    app.course = app.courses.find(c => c.id === id); app.tab = 'chat'; app.profile = false;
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
