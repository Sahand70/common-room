import { avatar, YEARS } from './profile.js';
import { h, ask, attempt, confirmFirst, toast, when } from './ui.js';

const GENDERS = [['woman', 'Woman', 'Women'], ['man', 'Man', 'Men'], ['nonbinary', 'Nonbinary', 'Nonbinary people']];
const SEEKING = [['serious', 'Something serious'], ['casual', 'Something casual'], ['unsure', 'Not sure yet']];
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const studies = p => [p.program, YEARS.find(([k]) => k === p.year)?.[1]].filter(Boolean).join(', ');

/** The dating corner. `state` keeps what's open while the page is redrawn. Returns the page and a way to stop it. */
export function moonlight({ backend, me, state, editProfile }) {
  const page = h('section', { class: 'view moonlight' });
  let timer, gone = false, keys = () => {};
  const call = (name, args = {}) => backend.call(name, args);
  const every = (seconds, work) => { clearInterval(timer); timer = setInterval(() => { if (!document.hidden && !gone) work().catch(() => {}); }, seconds * 1000); };
  const key = e => { if (!document.querySelector('dialog[open]') && !e.target.closest('input, textarea, select')) keys(e); };
  document.addEventListener('keydown', key);

  // -------------------------------------------------------------- joining and settings

  function form(mine, done) {
    const chips = (name, type, list, chosen) => h('div', { class: 'chips' }, list.map(([k, label]) => h('label', { class: 'chip' }, h('input', { type, name, value: k, checked: chosen.includes(k) }), h('span', {}, label))));
    const group = (title, inner) => h('fieldset', {}, h('legend', {}, title), inner);
    const age = (name, value, label) => h('input', { type: 'number', name, min: '18', max: '99', required: true, value: String(value), 'aria-label': label });
    const latest = new Date(); latest.setFullYear(latest.getFullYear() - 18);
    const local = new Date(latest - latest.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    return h('form', { class: 'card', onsubmit: e => {
      e.preventDefault();
      const f = new FormData(e.target), wants = f.getAll('wants');
      attempt(e.submitter, async () => {
        if (!f.get('gender')) throw new Error('Choose who you are.');
        if (!wants.length) throw new Error('Choose who you want to meet.');
        if (!f.get('seeking')) throw new Error('Choose what you\'re looking for.');
        await call('save_moonlight', { born: mine?.born ?? f.get('born'), gender: f.get('gender'), wants, seeking: f.get('seeking'), about: f.get('about').trim() || null,
          from_age: Number(f.get('from')), to_age: Number(f.get('to')), avoid_classmates: f.has('avoid') });
        await done();
      });
    } },
      !mine && [h('h2', {}, 'Moonlight'), h('p', { class: 'muted' }, 'Meet someone at Western. A like stays secret unless they like you back.'),
        h('label', {}, h('span', {}, 'Birthday'), h('input', { type: 'date', name: 'born', required: true, max: local, min: '1928-01-01' }))],
      group('I am', chips('gender', 'radio', GENDERS, [mine?.gender])),
      group('I want to meet', chips('wants', 'checkbox', GENDERS.map(([k, , many]) => [k, many]), mine?.wants ?? [])),
      group('Aged', h('div', { class: 'row ages' }, age('from', mine?.from_age ?? 18, 'Youngest'), 'to', age('to', mine?.to_age ?? 30, 'Oldest'))),
      group('Looking for', chips('seeking', 'radio', SEEKING, [mine?.seeking])),
      h('label', {}, h('span', {}, 'About you'), h('textarea', { name: 'about', rows: '3', maxlength: '300', placeholder: 'What should they know?' }, mine?.about ?? '')),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'avoid', checked: mine?.avoid_classmates ?? false }), h('span', {}, 'Keep me and people in my courses apart')),
      !mine && h('label', { class: 'check' }, h('input', { type: 'checkbox', required: true }), h('span', {}, 'I\'m 18 or older, and people who fit can see my name, picture, age, program and year')),
      h('div', { class: 'row end' }, h('button', { class: 'primary' }, mine ? 'Save' : 'Join Moonlight')));
  }

  async function settings(body, mine) {
    body.replaceChildren(
      h('div', { class: 'card' }, h('div', { class: 'person' }, avatar(me, 'medium'), h('div', {}, h('h3', {}, me.name), editProfile && h('button', { class: 'quiet left', onclick: editProfile }, me.photo ? 'Change Picture' : 'Add a Picture'))),
        mine.paused && h('p', { class: 'muted' }, 'You\'re hidden. Your matches can still write to you.'),
        h('div', { class: 'row' }, h('button', { onclick: e => attempt(e.currentTarget, async () => { await call('pause_moonlight', { paused: !mine.paused }); toast(mine.paused ? 'You\'re back.' : 'You\'re hidden.'); await open(); }) }, mine.paused ? 'Show Me Again' : 'Hide Me for Now'),
          h('button', { class: 'quiet', onclick: () => confirmFirst('Leave Moonlight?', 'Your likes, matches and chats here are deleted for good.', 'Leave', async () => { await call('leave_moonlight'); state.tab = 'discover'; state.chat = null; await open(); }) }, 'Leave Moonlight'))),
      form(mine, async () => { toast('Saved.'); await open(); }));
  }

  // -------------------------------------------------------------- swiping

  const facts = p => [
    h('h2', {}, `${p.name}, ${p.age}`), studies(p) && h('p', { class: 'muted' }, studies(p)),
    p.courses.length > 0 && h('p', {}, `You both take ${p.courses.join(' and ')}`), p.about && h('p', { class: 'body' }, p.about),
    h('span', { class: 'badge' }, SEEKING.find(([k]) => k === p.seeking)[1])];
  const more = p => h('button', { type: 'button', class: 'quiet', onclick: () => report(p, async () => { state.people = state.people?.filter(x => x.id !== p.id); state.chat = null; await open(); }) }, 'Report');
  const report = (p, after) => ask({ title: `Report ${p.name}`, intro: 'Only the person who runs the Common Room sees this. You won\'t see each other here again.', fields: [{ name: 'reason', label: 'What happened?', type: 'textarea', max: 500 }], action: 'Report',
    save: async v => { await call('report_match', { who: p.id, reason: v.reason }); toast('Thanks. You won\'t see them again.'); await after(); } });

  async function discover(body, mine) {
    if (mine.paused) return body.replaceChildren(h('div', { class: 'card empty' }, h('h2', {}, 'You\'re hidden'), h('p', { class: 'muted' }, 'Nobody new sees you, and you don\'t see them.'),
      h('button', { class: 'primary', onclick: e => attempt(e.currentTarget, async () => { await call('pause_moonlight', { paused: false }); await open(); }) }, 'Show Me Again')));
    if (!state.people?.length) state.people = await call('next_people');
    if (gone) return;
    const deck = h('div', { class: 'deck' }), buttons = h('div', { class: 'choices' });
    let busy = false;
    const draw = () => {
      const [top, next] = state.people;
      if (!top) {
        every(30, async () => { state.people = await call('next_people'); if (state.people.length && !gone && state.tab === 'discover') { clearInterval(timer); draw(); } });
        return body.replaceChildren(h('div', { class: 'card empty' }, h('img', { class: 'moon', src: 'avatars/moon.svg', alt: '' }), h('h2', {}, 'That\'s everyone for now'), h('p', { class: 'muted' }, 'New people show up here as they join.')));
      }
      const card = person(top);
      deck.replaceChildren(...(next ? [person(next, true)] : []), card);
      buttons.replaceChildren(
        h('button', { class: 'choice', 'aria-label': `Pass on ${top.name}`, title: 'Pass', onclick: () => choose(false) }, '✕'),
        h('button', { class: 'choice like', 'aria-label': `Like ${top.name}`, title: 'Like', onclick: () => choose(true) }, '♥'));
      if (!deck.isConnected) body.replaceChildren(deck, buttons);
      drag(card);
    };
    const person = (p, behind) => h('article', { class: 'card swipe' + (behind ? ' behind' : ''), 'aria-hidden': behind && 'true', inert: Boolean(behind) },
      h('div', { class: 'face' }, avatar(p, 'huge'), h('span', { class: 'stamp yes', 'aria-hidden': 'true' }, 'Like'), h('span', { class: 'stamp no', 'aria-hidden': 'true' }, 'Pass')), h('div', { class: 'facts-of' }, facts(p), !behind && more(p)));
    const choose = async liked => {
      if (busy || !state.people.length) return;
      busy = true;
      const card = deck.lastElementChild, p = state.people[0];
      card.classList.add(liked ? 'yes' : 'no');
      if (!calm.matches) { card.classList.add('leaving'); card.style.transform = `translateX(${liked ? 130 : -130}%) rotate(${liked ? 18 : -18}deg)`; }
      try {
        const [match] = await Promise.all([call('swipe', { who: p.id, liked }), new Promise(r => setTimeout(r, calm.matches ? 0 : 280))]);
        state.people.shift();
        if (match) celebrate(match);
      } catch (e) {
        toast(e.message, true);
        if (/available/.test(e.message)) state.people.shift(); // They left or changed their mind. Anything else can be tried again.
      }
      if (!state.people.length) state.people = await call('next_people').catch(() => []);
      busy = false;
      if (!gone && state.tab === 'discover') draw();
    };
    const drag = card => {
      let from = null, x = 0;
      const lean = () => { card.style.transform = x ? `translateX(${x}px) rotate(${x / 18}deg)` : ''; card.classList.toggle('yes', x > 50); card.classList.toggle('no', x < -50); };
      card.addEventListener('pointerdown', e => { if (e.button || busy || e.target.closest('button')) return; from = e.clientX; card.setPointerCapture(e.pointerId); card.classList.add('held'); });
      card.addEventListener('pointermove', e => { if (from !== null) { x = e.clientX - from; lean(); } });
      const drop = e => { if (from === null) return; from = null; card.classList.remove('held'); if (e.type === 'pointerup' && Math.abs(x) > 110) choose(x > 0); else { x = 0; lean(); } };
      card.addEventListener('pointerup', drop); card.addEventListener('pointercancel', drop);
    };
    keys = e => { if (e.key === 'ArrowRight') choose(true); if (e.key === 'ArrowLeft') choose(false); };
    draw();
  }

  function celebrate({ match, person }) {
    const dialog = h('dialog', { class: 'matched', 'aria-label': 'It\'s a match' }, h('div', { class: 'pairing' }, avatar(me, 'large'), avatar(person, 'large')), h('h2', {}, 'It\'s a match'), h('p', { class: 'muted' }, `You and ${person.name} like each other.`),
      h('div', { class: 'row' }, h('button', { onclick: () => dialog.close() }, 'Keep Looking'), h('button', { class: 'primary', onclick: () => { dialog.close(); state.tab = 'matches'; state.chat = match; open(); } }, 'Say Hi')));
    dialog.addEventListener('close', () => dialog.remove());
    document.body.append(dialog);
    dialog.showModal();
    count();
  }

  // -------------------------------------------------------------- matches

  async function matches(body) {
    let last;
    const load = async () => {
      const list = await call('list_matches'), now = JSON.stringify(list);
      if (gone || state.tab !== 'matches' || state.chat || now === last) return;
      last = now;
      mark(list);
      body.replaceChildren(list.length ? h('ul', { class: 'card people' }, list.map(m => h('li', {}, h('button', { class: 'match', onclick: () => { state.chat = m.id; open(); } }, avatar(m.person, 'medium'),
        h('span', {}, h('strong', {}, m.person.name), h('small', {}, m.last ? (m.mine ? 'You: ' : '') + m.last : 'New match. Say hi.')), m.unread && h('span', { class: 'dot', role: 'img', 'aria-label': 'New' })))))
        : h('div', { class: 'card empty' }, h('h2', {}, 'No matches yet'), h('p', { class: 'muted' }, 'When you both like each other, you can talk here.')));
    };
    await load();
    every(10, load);
  }

  async function chat(body) {
    const m = (await call('list_matches')).find(x => x.id === state.chat);
    if (!m) { state.chat = null; return matches(body); }
    const p = m.person, talk = h('div', { class: 'messages', 'aria-live': 'polite', tabindex: '0', 'aria-label': `Messages with ${p.name}` });
    const back = () => { state.chat = null; open(); };
    const text = h('textarea', { rows: '1', maxlength: '1000', placeholder: `Write to ${p.name}`, 'aria-label': `Write to ${p.name}`, oninput: () => { state.draft = { match: m.id, text: text.value }; },
      onkeydown: e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send.click(); } } }, state.draft?.match === m.id ? state.draft.text : '');
    const send = h('button', { class: 'primary', onclick: () => text.value.trim() && attempt(send, async () => { await call('send_match_message', { match: m.id, body: text.value }); text.value = ''; state.draft = null; await load(); talk.scrollTop = talk.scrollHeight; }) }, 'Send');
    let last;
    const load = async () => {
      let list;
      try { list = await call('list_match_messages', { match: m.id }); }
      catch (e) { if (!/over/.test(e.message)) throw e; if (state.chat === m.id && !gone) { toast(e.message); back(); } return; }
      const now = JSON.stringify(list);
      if (now === last) return;
      const atEnd = talk.scrollHeight - talk.scrollTop - talk.clientHeight < 60 || last === undefined;
      last = now;
      talk.replaceChildren(...(list.length ? list.map(x => h('p', { class: 'bubble' + (x.mine ? ' mine' : ''), title: when(x.at) }, x.body)) : [h('p', { class: 'muted first' }, `You matched ${when(m.at)}. Say hi.`)]));
      if (atEnd) talk.scrollTop = talk.scrollHeight;
    };
    body.replaceChildren(h('div', { class: 'card whisper' },
      h('header', { class: 'row spread' }, h('div', { class: 'row' }, h('button', { class: 'quiet', onclick: back }, '← Matches'), h('button', { class: 'quiet name row', onclick: () => {
        const dialog = h('dialog', { 'aria-label': p.name }, h('div', { class: 'about-match' }, avatar(p, 'large'), facts(p)), h('form', { method: 'dialog' }, h('div', { class: 'row end' }, h('button', {}, 'Close'))));
        dialog.addEventListener('close', () => dialog.remove()); document.body.append(dialog); dialog.showModal();
      } }, avatar(p), p.name)),
        h('div', { class: 'row' }, h('button', { class: 'quiet', onclick: () => confirmFirst(`Unmatch ${p.name}?`, 'The chat is deleted for both of you, and you won\'t see each other here again.', 'Unmatch', async () => { await call('unmatch', { who: p.id }); state.chat = null; await open(); }) }, 'Unmatch'), more(p))),
      talk, h('div', { class: 'composer' }, text, send)));
    await load();
    talk.scrollTop = talk.scrollHeight;
    count();
    every(4, load);
  }

  // -------------------------------------------------------------- reports, for the admin

  async function reports(body) {
    const list = await call('list_match_reports');
    const done = (r, remove) => async () => { await call('resolve_match_report', { report: r.id, remove }); await open(); return true; };
    body.replaceChildren(...(list.length ? list.map(r => h('div', { class: 'card' }, h('h3', {}, r.name), h('p', { class: 'body' }, r.reason), h('small', {}, when(r.at)),
      r.evidence.about && h('p', { class: 'muted body' }, r.evidence.about), r.evidence.messages.length > 0 && h('details', {}, h('summary', {}, 'Their chat'), r.evidence.messages.map(m => h('p', { class: 'bubble' + (m.theirs ? '' : ' mine') }, m.body))),
      h('div', { class: 'row end' }, h('button', { onclick: e => attempt(e.currentTarget, done(r, false)) }, 'Nothing Wrong'), h('button', { class: 'primary', onclick: () => confirmFirst(`Remove ${r.name} from Moonlight?`, 'For good. Their courses aren\'t affected.', 'Remove', done(r, true)) }, 'Remove from Moonlight')))) : [h('div', { class: 'card empty' }, h('p', { class: 'muted' }, 'Nothing has been reported.'))]));
  }

  // -------------------------------------------------------------- the page

  let badge;
  const mark = list => { const n = list.filter(m => m.unread).length; badge?.replaceChildren(...(n ? [String(n)] : [])); if (badge) badge.hidden = !n; };
  const count = async () => { const list = await call('list_matches').catch(() => null); if (list) mark(list); };
  let latest = 0;
  async function open() {
    clearInterval(timer); keys = () => {};
    const turn = ++latest, mine = await call('get_moonlight');
    if (gone || turn !== latest) return;
    if (!mine && !(me.is_admin && state.tab === 'reports')) {
      const body = form(null, async () => { state.tab = 'discover'; state.people = null; await open(); });
      return page.replaceChildren(body, ...(me.is_admin ? [h('button', { class: 'quiet', onclick: () => { state.tab = 'reports'; open(); } }, 'Reports')] : []));
    }
    if (state.tab !== 'discover') state.people = null; // What you change in Settings counts straight away.
    badge = h('span', { class: 'count-dot', hidden: true });
    const tabs = [['discover', 'Discover'], ['matches', 'Matches'], ['settings', 'Settings'], ...(me.is_admin ? [['reports', 'Reports']] : [])];
    const body = h('div', { class: 'view' });
    page.replaceChildren(h('div', { role: 'tablist', class: 'tabs', 'aria-label': 'Moonlight' }, tabs.map(([k, label]) => h('button', { role: 'tab', 'aria-selected': String(k === state.tab), onclick: () => { state.tab = k; state.chat = null; open(); } }, label, k === 'matches' && badge))), body);
    if (mine) count();
    await attempt(null, () => ({ discover, matches: state.chat ? chat : matches, settings, reports })[state.tab](body, mine));
  }
  state.tab ??= 'discover';
  attempt(null, open);
  return { page, stop: () => { gone = true; clearInterval(timer); document.removeEventListener('keydown', key); } };
}
