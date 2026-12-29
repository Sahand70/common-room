import { avatar, AVATARS, YEARS } from './profile.js';
import { h, ask, attempt, confirmFirst, toast, when } from './ui.js';

const GENDERS = [['woman', 'Woman', 'Women'], ['man', 'Man', 'Men'], ['nonbinary', 'Nonbinary', 'Nonbinary people']];
const SEEKING = [['serious', 'Something serious'], ['casual', 'Something casual'], ['unsure', 'Not sure yet']];
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const studies = p => [p.program, YEARS.find(([k]) => k === p.year)?.[1]].filter(Boolean).join(', ');

/** The dating corner. `state` keeps what's open while the page is redrawn. Returns the page and a way to stop it. */
export function moonlight({ backend, me, state, editProfile }) {
  let self = me; // How you look in here: your Moonlight name and drawing.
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
        if (!f.get('avatar')) throw new Error('Choose a drawing.');
        if (!f.get('gender')) throw new Error('Choose who you are.');
        if (!wants.length) throw new Error('Choose who you want to meet.');
        if (!f.get('seeking')) throw new Error('Choose what you\'re looking for.');
        await call('save_moonlight', { name: f.get('name').trim(), avatar: f.get('avatar'), show_profile: f.has('show'), born: mine?.born ?? f.get('born'), gender: f.get('gender'), wants, seeking: f.get('seeking'), about: f.get('about').trim() || null,
          from_age: Number(f.get('from')), to_age: Number(f.get('to')), avoid_classmates: f.has('avoid') });
        await done();
      });
    } },
      !mine && [h('h2', {}, 'Moonlight'),
        h('label', {}, h('span', {}, 'Birthday'), h('input', { type: 'date', name: 'born', required: true, max: local, min: '1928-01-01' }))],
      h('label', {}, h('span', {}, 'Moonlight name'), h('input', { name: 'name', required: true, minlength: '2', maxlength: '24', autocomplete: 'off', placeholder: 'Not your real one', value: mine?.name ?? '' })),
      group('Drawing', h('div', { class: 'chips drawings' }, AVATARS.map(([k, title]) => h('label', { class: 'chip', title }, h('input', { type: 'radio', name: 'avatar', value: k, 'aria-label': title, checked: k === mine?.avatar }), h('span', {}, avatar({ avatar: k, name: title })))))),
      group('I am', chips('gender', 'radio', GENDERS, [mine?.gender])),
      group('I want to meet', chips('wants', 'checkbox', GENDERS.map(([k, , many]) => [k, many]), mine?.wants ?? [])),
      group('Aged', h('div', { class: 'row ages' }, age('from', mine?.from_age ?? 18, 'Youngest'), 'to', age('to', mine?.to_age ?? 30, 'Oldest'))),
      group('Looking for', chips('seeking', 'radio', SEEKING, [mine?.seeking])),
      h('label', {}, h('span', {}, 'About you'), h('textarea', { name: 'about', rows: '3', maxlength: '300', placeholder: 'What should they know?' }, mine?.about ?? '')),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'show', checked: mine?.show_profile ?? false }), h('span', {}, 'Show my real picture, program and year on my card')),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'avoid', checked: mine?.avoid_classmates ?? false }), h('span', {}, 'Keep me and people in my courses apart')),
      !mine && h('label', { class: 'check' }, h('input', { type: 'checkbox', required: true }), h('span', {}, 'I\'m 18 or older, and people who fit can see my Moonlight name, drawing, age and what I wrote here')),
      h('div', { class: 'row end' }, h('button', { class: 'primary' }, mine ? 'Save' : 'Join Moonlight')));
  }

  async function settings(body, mine) {
    body.replaceChildren(
      h('div', { class: 'card' }, h('div', { class: 'person' }, avatar(self, 'medium'), h('div', {}, h('h3', {}, self.name), editProfile && mine.show_profile && h('button', { class: 'quiet left', onclick: editProfile }, me.photo ? 'Change Picture' : 'Add a Picture'))),
        mine.paused && h('p', { class: 'muted' }, 'You\'re hidden. Your matches can still write to you.'),
        h('div', { class: 'row' }, h('button', { onclick: e => attempt(e.currentTarget, async () => { await call('pause_moonlight', { paused: !mine.paused }); toast(mine.paused ? 'You\'re back.' : 'You\'re hidden.'); await open(); }) }, mine.paused ? 'Show Me Again' : 'Hide Me for Now'),
          h('button', { class: 'quiet', onclick: () => confirmFirst('Leave Moonlight?', 'You disappear from Moonlight now, and can\'t get your matches back. Your chats are deleted within days.', 'Leave', async () => { await call('leave_moonlight'); state.tab = 'meet'; state.chat = null; await open(); }) }, 'Leave Moonlight'))),
      form(mine, async () => { toast('Saved.'); await open(); }));
  }

  // -------------------------------------------------------------- ten minutes with somebody at random

  const clock = seconds => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  const MOON = () => h('img', { class: 'moon', src: 'avatars/moon.svg', alt: '' });
  const stopLooking = async () => { if (state.looking) { state.looking = false; await call('stop_looking').catch(() => {}); } };

  async function meet(body, mine) {
    if (mine.paused) return hidden(body);
    let shown, ends = 0, chatting, turn = 0, asking = 0, ticks = 0;
    const time = h('strong', { class: 'clock', role: 'timer' });
    const next = button => attempt(button, async () => { if (state.meet) await call('move_on', { match: state.meet }); await call('meet_someone'); state.looking = true; state.meet = null; await look(); });
    const card = (...inner) => body.replaceChildren(h('div', { class: 'card empty' }, inner));
    const draw = now => {
      const p = now.person, name = p?.name;
      if (now.state === 'idle') return card(MOON(), h('h2', {}, 'Ten minutes with someone new'), h('p', { class: 'muted' }, 'They only see your Moonlight name.'), h('button', { class: 'primary', onclick: e => next(e.currentTarget) }, 'Find Someone'));
      if (now.state === 'waiting') return card(h('img', { class: 'moon drifting', src: 'avatars/moon.svg', alt: '' }), h('h2', { role: 'status' }, 'Looking for someone'), h('p', { class: 'muted' }, 'Keep this page open.'), h('button', { onclick: e => attempt(e.currentTarget, async () => { await stopLooking(); await look(); }) }, 'Stop'));
      if (now.state === 'over') return card(avatar(p, 'large'), h('h2', { role: 'status' }, now.moved_on ? `${name} moved on` : 'Time\'s up'), h('div', { class: 'row' }, h('button', { class: 'quiet', onclick: () => { state.meet = null; look(); } }, 'Stop'), h('button', { class: 'primary', onclick: e => next(e.currentTarget) }, 'Next Person')));
      if (chatting?.match !== now.match) chatting = { match: now.match, ...talk(now.match, name, `Say hi to ${name}.`, () => look()) };
      const up = now.state === 'deciding';
      const keep = h('button', { class: up && !now.keeping ? 'primary' : '', 'aria-pressed': String(now.keeping), onclick: e => attempt(e.currentTarget, async () => { await call('keep_talking', { match: now.match, keep: !now.keeping }); await look(); }) }, now.keeping ? '✓ Keep Talking' : 'Keep Talking');
      const footer = h('footer', { class: 'row spread' }, h('span', { class: 'muted', role: 'status' }, now.keeping ? `If ${name} wants to as well, you stay matched.` : up ? `Keep talking to ${name}?` : ''),
        h('div', { class: 'row' }, keep, h('button', { onclick: e => next(e.currentTarget) }, 'Next Person')));
      // The messages and what's being written stay where they are when only the buttons change.
      const old = body.querySelector('.whisper');
      if (old?.dataset.match === now.match) { old.querySelector('footer').replaceWith(footer); chatting.composer.hidden = up; }
      else {
        body.replaceChildren(h('div', { class: 'card whisper', 'data-match': now.match }, h('header', { class: 'row spread' }, h('div', { class: 'row' }, avatar(p), h('strong', {}, name)),
          h('div', { class: 'row' }, time, reportButton(name, reason => call('report_match', { match: now.match, reason }), async () => { state.meet = null; await look(); }))), chatting.list, chatting.composer, footer));
        chatting.composer.hidden = up;
        if (!up) chatting.composer.querySelector('textarea').focus({ preventScroll: true });
      }
    };
    const tell = () => { const left = Math.max(0, Math.round((ends - Date.now()) / 1000)); time.textContent = clock(left); time.classList.toggle('soon', left <= 60); return left; };
    async function look() {
      const asked = ++turn; // Only the latest answer counts.
      asking++;
      try {
        const now = await call('moonlight_now', { match: state.meet ?? null });
        if (gone || state.tab !== 'meet' || asked !== turn) return;
        state.looking = now.state === 'waiting';
        if (now.state === 'kept') {
          state.meet = null;
          celebrate({ match: now.match, person: now.person }, true);
          return draw({ state: 'idle' });
        }
        state.meet = now.match ?? null;
        ends = Date.now() + (now.left ?? 0) * 1000;
        const { left, newest, ...rest } = now, key = JSON.stringify(rest);
        if (key !== shown) { shown = key; draw(now); }
        if (['talking', 'deciding'].includes(now.state)) { tell(); if (chatting.newest !== newest) { await chatting.load(); chatting.newest = newest; } }
      } finally { asking--; }
    }
    await look();
    every(1, async () => { if (!asking && (tell() === 0 && time.isConnected && !body.querySelector('.composer')?.hidden || ++ticks % 3 === 0)) await look(); });
  }

  // -------------------------------------------------------------- swiping

  const facts = p => [
    h('h2', {}, [p.name, p.age].filter(Boolean).join(', ')), studies(p) && h('p', { class: 'muted' }, studies(p)),
    p.about && h('p', { class: 'body' }, p.about),
    p.seeking && h('span', { class: 'badge' }, SEEKING.find(([k]) => k === p.seeking)[1])];
  /** `send` files the report: about a chat, or about a card. */
  const reportButton = (name, send, after) => h('button', { type: 'button', class: 'quiet', onclick: () => ask({ title: `Report ${name}`, intro: 'Only the person who runs the Common Room sees this. You won\'t see each other here again.',
    fields: [{ name: 'reason', label: 'What happened?', type: 'textarea', max: 500 }], action: 'Report', save: async v => { await send(v.reason); toast('Thanks. You won\'t see them again.'); await after(); } }) }, 'Report');

  const hidden = body => body.replaceChildren(h('div', { class: 'card empty' }, h('h2', {}, 'You\'re hidden'), h('p', { class: 'muted' }, 'Nobody new sees you, and you don\'t see them.'),
    h('button', { class: 'primary', onclick: e => attempt(e.currentTarget, async () => { await call('pause_moonlight', { paused: false }); await open(); }) }, 'Show Me Again')));

  async function discover(body, mine) {
    if (mine.paused) return hidden(body);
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
      h('div', { class: 'face' }, avatar(p, 'huge'), h('span', { class: 'stamp yes', 'aria-hidden': 'true' }, 'Like'), h('span', { class: 'stamp no', 'aria-hidden': 'true' }, 'Pass')), h('div', { class: 'facts-of' }, facts(p), !behind && reportButton(p.name, reason => call('report_person', { who: p.id, reason }), async () => { state.people = state.people?.filter(x => x.id !== p.id); await open(); })));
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

  function celebrate({ match, person }, talked) {
    const dialog = h('dialog', { class: 'matched', 'aria-label': 'It\'s a match' }, h('div', { class: 'pairing' }, avatar(self, 'large'), avatar(person, 'large')), h('h2', {}, 'It\'s a match'), h('p', { class: 'muted' }, talked ? `You and ${person.name} both want to keep talking.` : `You and ${person.name} like each other.`),
      h('div', { class: 'row' }, h('button', { onclick: () => dialog.close() }, talked ? 'Meet Someone Else' : 'Keep Looking'), h('button', { class: 'primary', onclick: () => { dialog.close(); state.tab = 'matches'; state.chat = match; open(); } }, talked ? 'Keep Talking' : 'Say Hi')));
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
        h('span', {}, h('strong', {}, m.person.name), h('small', {}, m.last ? (m.mine ? 'You: ' : '') + m.last : m.over ? 'Over' : 'New match. Say hi.')), m.unread && h('span', { class: 'dot', role: 'img', 'aria-label': 'New' })))))
        : h('div', { class: 'card empty' }, h('h2', {}, 'No matches yet'), h('p', { class: 'muted' }, 'When you both want to keep talking, or like each other, they show up here.')));
    };
    await load();
    every(10, load);
  }

  /** The messages of one chat and the box to write in. `over` runs when it turns out to have ended. */
  function talk(match, name, first, over) {
    const list = h('div', { class: 'messages', 'aria-live': 'polite', tabindex: '0', 'aria-label': `Messages with ${name}` });
    const text = h('textarea', { rows: '1', maxlength: '1000', placeholder: `Write to ${name}`, 'aria-label': `Write to ${name}`, oninput: () => { state.draft = { match, text: text.value }; },
      onkeydown: e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send.click(); } } }, state.draft?.match === match ? state.draft.text : '');
    const send = h('button', { class: 'primary', onclick: () => text.value.trim() && attempt(send, async () => {
      try { await call('send_match_message', { match, body: text.value }); } catch (e) { if (!/over|Time's up/.test(e.message)) throw e; return over(); }
      text.value = ''; state.draft = null; await load(); list.scrollTop = list.scrollHeight; }) }, 'Send');
    let last;
    const load = async () => {
      let messages;
      try { messages = await call('list_match_messages', { match }); } catch (e) { if (!/over/.test(e.message)) throw e; return over(); }
      const now = JSON.stringify(messages);
      if (now === last) return;
      const atEnd = list.scrollHeight - list.scrollTop - list.clientHeight < 60 || last === undefined;
      last = now;
      list.replaceChildren(...(messages.length ? messages.map(x => h('p', { class: 'bubble' + (x.mine ? ' mine' : ''), title: when(x.at) }, x.body)) : [h('p', { class: 'muted first' }, first)]));
      if (atEnd) list.scrollTop = list.scrollHeight;
    };
    return { list, composer: h('div', { class: 'composer' }, text, send), load };
  }

  async function chat(body) {
    const m = (await call('list_matches')).find(x => x.id === state.chat);
    if (!m) { state.chat = null; return matches(body); }
    const p = m.person, back = async () => { state.chat = null; await open(); };
    const { list, composer, load } = talk(m.id, p.name, `You matched ${when(m.at)}. Say hi.`, () => { if (!gone && state.chat === m.id) return open(); });
    const end = m.over ? ['Remove', 'Remove this chat?', 'You won\'t see it any more.'] : ['Unmatch', `Unmatch ${p.name}?`, 'The chat ends, and you won\'t see each other here again. They can still read it for two days.'];
    body.replaceChildren(h('div', { class: 'card whisper' },
      h('header', { class: 'row spread' }, h('div', { class: 'row' }, h('button', { class: 'quiet', onclick: back }, '← Matches'), h('button', { class: 'quiet name row', disabled: !p.id, onclick: () => {
        const dialog = h('dialog', { 'aria-label': p.name }, h('div', { class: 'about-match' }, avatar(p, 'large'), facts(p)), h('form', { method: 'dialog' }, h('div', { class: 'row end' }, h('button', {}, 'Close'))));
        dialog.addEventListener('close', () => dialog.remove()); document.body.append(dialog); dialog.showModal();
      } }, avatar(p), p.name)),
        h('div', { class: 'row' }, h('button', { class: 'quiet', onclick: () => confirmFirst(end[1], end[2], end[0], async () => { await call('unmatch', { match: m.id }); await back(); }) }, end[0]), reportButton(p.name, reason => call('report_match', { match: m.id, reason }), back))),
      list, m.over ? h('p', { class: 'muted ended' }, 'This chat is over. It\'s deleted within days.') : composer));
    await load();
    list.scrollTop = list.scrollHeight;
    count();
    if (!m.over) every(4, load);
  }

  // -------------------------------------------------------------- reports, for the admin

  async function reports(body) {
    const list = await call('list_match_reports');
    const done = (r, remove) => async () => { await call('resolve_match_report', { report: r.id, remove }); await open(); return true; };
    body.replaceChildren(...(list.length ? list.map(r => h('div', { class: 'card' }, h('h3', {}, r.name), r.evidence.name && h('small', {}, `${r.evidence.name} in Moonlight`), h('p', { class: 'body' }, r.reason), h('small', {}, when(r.at)),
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
    const turn = ++latest;
    if (state.tab !== 'meet') await stopLooking();
    const mine = await call('get_moonlight');
    if (gone || turn !== latest) return;
    if (mine) self = { name: mine.name, avatar: mine.avatar, photo: mine.show_profile ? me.photo : null };
    if (!mine && !(me.is_admin && state.tab === 'reports')) {
      const body = form(null, async () => { state.tab = 'meet'; state.people = null; await open(); });
      return page.replaceChildren(body, ...(me.is_admin ? [h('button', { class: 'quiet', onclick: () => { state.tab = 'reports'; open(); } }, 'Reports')] : []));
    }
    if (state.tab !== 'discover') state.people = null; // What you change in Settings counts straight away.
    badge = h('span', { class: 'count-dot', hidden: true });
    const tabs = [['meet', 'Meet'], ['discover', 'Discover'], ['matches', 'Matches'], ['settings', 'Settings'], ...(me.is_admin ? [['reports', 'Reports']] : [])];
    const body = h('div', { class: 'view' });
    page.replaceChildren(h('div', { role: 'tablist', class: 'tabs', 'aria-label': 'Moonlight' }, tabs.map(([k, label]) => h('button', { role: 'tab', 'aria-selected': String(k === state.tab), onclick: () => { state.tab = k; state.chat = null; open(); } }, label, k === 'matches' && badge))), body);
    if (mine) count();
    await attempt(null, () => ({ meet, discover, matches: state.chat ? chat : matches, settings, reports })[state.tab](body, mine));
  }
  state.tab ??= 'meet';
  attempt(null, open);
  return { page, stop: () => { gone = true; stopLooking(); clearInterval(timer); document.removeEventListener('keydown', key); } };
}
