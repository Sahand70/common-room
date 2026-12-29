import { avatar, showProfile } from './profile.js';
import { roleBadge } from './crew.js';
import { h, ask, attempt, confirmFirst, plural, size, toast, when } from './ui.js';

// Each view fills `body` and returns a function that refreshes it when something changes in the course.

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Who posted it and when. The name opens their profile. */
const byline = ({ backend, me, roles }, item, more = '') => h('small', { class: 'by' }, avatar(item.author, 'tiny'), h('button', { type: 'button', class: 'quiet', disabled: !item.author.id, onclick: () => showProfile(backend, item.author.id, me) }, item.author.name), ' ', roleBadge(roles.get(item.author.id)), ` ${when(item.at)}${more}`);

function postMenu({ backend, me, course }, type, item, done) {
  const mine = item.author.id === me.id;
  return h('span', { class: 'post-menu' },
    !mine && h('button', { class: 'quiet', onclick: () => ask({ title: 'Report this to the moderators', fields: [{ name: 'reason', label: 'What\'s wrong with it?', max: 500 }], action: 'Report',
      save: async v => { await backend.call('report', { target_type: type, target_id: String(item.id), reason: v.reason }); toast('Thanks. A moderator will look at it.'); } }) }, 'Report'),
    (mine || course.moderator) && h('button', { class: 'quiet', onclick: () => confirmFirst('Delete this?', 'It can\'t be brought back.', 'Delete', async () => {
      if (type === 'resource') await backend.removeFile(item); else await backend.call('remove_post', { target_type: type, target_id: String(item.id) });
      done?.();
    }) }, 'Delete'));
}

// ---------------------------------------------------------------- chat

export function chat(ctx) {
  const { backend, course, body, me } = ctx;
  let channels = [], channel = null, shown = [], older = [], oldest = null;
  const rail = h('div', { class: 'channels' }), about = h('p', { class: 'muted about' }), list = h('div', { class: 'messages', role: 'log', tabindex: '0', 'aria-label': 'Messages' });
  const input = h('textarea', { rows: '1', maxlength: '4000', 'aria-label': 'Message', placeholder: 'Write a message' }), send = h('button', { class: 'primary' }, 'Send');
  const composer = h('form', { class: 'composer', onsubmit: async e => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    if (await attempt(send, () => backend.call('send_message', { channel: channel.id, body: text }))) { input.value = ''; await load(true); }
    input.focus();
  } }, input, send);
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); composer.requestSubmit(); } });
  body.append(h('div', { class: 'chat card' }, rail, h('div', { class: 'talk' }, about, list, composer)));

  const drawChannels = () => rail.replaceChildren(...channels.map(c => h('button', { 'aria-current': c.id === channel.id && 'true', onclick: () => { channel = c; shown = []; older = []; oldest = null; drawChannels(); load(true); } }, '# ' + c.name)),
    ...(course.moderator ? [h('button', { class: 'quiet', onclick: () => ask({ title: 'Add a channel', fields: [{ name: 'name', label: 'Name', placeholder: 'tutorial-004', max: 24 }, { name: 'about', label: 'What it\'s for', required: false, max: 100 }], action: 'Add', save: async v => { await backend.call('add_channel', { course: course.id, ...v }); await loadChannels(); } }) }, 'Add Channel')] : []));

  const draw = (toEnd, fresh) => {
    about.textContent = channel.about;
    const all = [...older, ...shown];
    const rows = all.map((m, i) => {
      const prev = all[i - 1], joined = prev && prev.author.id === m.author.id && new Date(m.at) - new Date(prev.at) < 300000;
      return h('article', { class: (joined ? 'joined' : '') + (m.author.id === me.id ? ' mine' : '') + (fresh.has(m.id) ? ' new' : '') },
        !joined && h('header', {}, avatar(m.author), h('button', { class: 'quiet', disabled: !m.author.id, onclick: () => showProfile(backend, m.author.id, me) }, h('strong', {}, m.author.name)), roleBadge(ctx.roles.get(m.author.id)), h('time', {}, when(m.at))), h('div', { class: 'line' }, h('p', {}, m.body), postMenu(ctx, 'message', m, () => { older = older.filter(o => o.id !== m.id); load(); })));
    });
    const more = (older.length ? oldest : shown.length === 50) && h('button', { class: 'quiet', onclick: async e => {
      const batch = await attempt(e.currentTarget, () => backend.call('list_messages', { channel: channel.id, before: all[0].id }));
      if (!batch) return;
      const from = list.scrollHeight;
      older = [...batch, ...older]; oldest = batch.length === 50; draw(false, new Set());
      list.scrollTop = list.scrollHeight - from;
    } }, 'Show Earlier Messages');
    list.replaceChildren(...[more].filter(Boolean), ...(rows.length ? rows : [h('p', { class: 'muted empty' }, 'No messages yet. Say hello.')]));
    if (toEnd) list.scrollTop = list.scrollHeight;
  };
  const load = async toEnd => {
    const asked = channel, next = await backend.call('list_messages', { channel: channel.id }).catch(() => null);
    if (!next || asked !== channel || (same(next, shown) && !toEnd)) return;
    const known = new Set(shown.map(m => m.id)), first = !shown.length, nearEnd = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
    // Messages that slid past the newest 50 stay on screen.
    if (older.length || nearEnd === false) older = [...older, ...shown.filter(m => next.length === 50 && m.id < next[0].id && !older.some(o => o.id === m.id))];
    shown = next;
    draw(toEnd || nearEnd, first ? new Set() : new Set(next.filter(m => !known.has(m.id)).map(m => m.id)));
  };
  const loadChannels = async () => { channels = await backend.call('list_channels', { course: course.id }); channel = channels.find(c => c.id === channel?.id) ?? channels[0]; drawChannels(); };
  attempt(null, async () => { await loadChannels(); await load(true); });
  return () => channel && load();
}

// ---------------------------------------------------------------- questions

export function questions(ctx) {
  const { backend, course, body, me } = ctx;
  let open = null, last;
  const loadList = async force => {
    const items = await backend.call('list_questions', { course: course.id });
    if (open || (!force && same(items, last))) return;
    last = items;
    body.replaceChildren(
      h('div', { class: 'row end' }, h('button', { class: 'primary', onclick: askOne }, 'Ask a Question')),
      ...(items.length ? items.map((q, i) => h('button', { class: `card question rise r${Math.min(i, 6)}`, onclick: () => { open = q.id; loadOne(true); } },
        h('span', { class: 'count' + (q.solved ? ' solved' : '') }, h('b', {}, String(q.answers)), Number(q.answers) === 1 ? 'answer' : 'answers', q.solved && h('small', {}, '✓ Solved')),
        h('span', {}, h('strong', {}, q.title), h('small', { class: 'by' }, avatar(q.author, 'tiny'), `${q.author.name}, ${when(q.at)}`)))) : [h('div', { class: 'card empty' }, h('p', { class: 'muted' }, 'No questions yet. Yours could be the first.'))]));
  };
  const askOne = () => ask({ title: 'Ask your classmates', fields: [{ name: 'title', label: 'Question', placeholder: 'One clear sentence', max: 160 }, { name: 'body', label: 'Details', type: 'textarea', required: false, max: 6000 }], action: 'Ask',
    save: async v => { open = await backend.call('ask_question', { course: course.id, ...v }); await loadOne(true); } });
  let lastOne;
  const back = () => { open = null; lastOne = null; loadList(true); };
  const loadOne = async force => {
    const asked = open, q = await backend.call('get_question', { question: asked });
    if (open !== asked) return;
    if (!q) return back();
    if (!force && same(q, lastOne)) return;
    lastOne = q;
    const draft = body.querySelector('.answer-form textarea')?.value ?? '';
    const input = h('textarea', { rows: '4', maxlength: '6000', required: true, placeholder: 'Explain it the way you\'d want it explained', 'aria-label': 'Your answer' });
    input.value = force ? '' : draft;
    const go = h('button', { class: 'primary' }, 'Post Answer');
    const act = (name, id) => e => attempt(e.currentTarget, async () => { await backend.call(name, { answer: id }); await loadOne(); });
    // The person who asked, the captain, or a navigator while nobody has chosen yet. Never about your own answer.
    const role = ctx.roles.get(me.id), own = a => a?.author.id === me.id;
    const canChoose = (q, a) => q.author.id === me.id || !own(a) && !own(q.answers.find(x => x.id === q.accepted)) && (role === 'captain' || role === 'navigator' && !q.accepted);
    body.replaceChildren(
      h('button', { class: 'quiet', onclick: back }, '← All questions'),
      h('article', { class: 'card' }, h('h3', {}, q.title), q.body && h('p', { class: 'body' }, q.body), h('footer', {}, byline(ctx, q), postMenu(ctx, 'question', q, back))),
      h('h4', {}, plural(q.answers.length, 'answer')),
      ...q.answers.map(a => h('article', { class: 'card answer' + (a.id === q.accepted ? ' accepted' : '') },
        h('button', { class: 'vote', 'aria-pressed': String(a.voted), disabled: a.author.id === me.id, title: a.author.id === me.id ? 'Your own answer' : 'This helped', 'aria-label': `This helped, ${plural(a.votes, 'vote')}`, onclick: act('toggle_vote', a.id) }, '▲', h('b', {}, String(a.votes))),
        h('div', {}, a.id === q.accepted && h('span', { class: 'badge good' }, '✓ This solved it'), h('p', { class: 'body' }, a.body),
          h('footer', {}, byline(ctx, a), canChoose(q, a) && h('button', { class: 'quiet', onclick: act('accept_answer', a.id) }, a.id === q.accepted ? 'Unmark' : 'This Solved It'), postMenu(ctx, 'answer', a, () => loadOne()))))),
      h('form', { class: 'card answer-form', onsubmit: async e => { e.preventDefault(); if (await attempt(go, () => backend.call('answer_question', { question: q.id, body: input.value }))) { input.value = ''; await loadOne(true); } } },
        h('label', {}, h('span', {}, 'Your answer'), input), h('div', { class: 'row end' }, go)));
  };
  attempt(null, () => loadList(true));
  return () => attempt(null, () => open ? loadOne() : loadList());
}

// ---------------------------------------------------------------- resource centre

const KINDS = [['notes', 'Notes'], ['summary', 'Summaries'], ['practice', 'Practice'], ['test', 'Released tests'], ['syllabus', 'Course outlines'], ['other', 'Other']];
const UPLOAD_KINDS = KINDS.map(([k, label]) => [k, { notes: 'Notes', summary: 'Summary', practice: 'Practice questions I made', test: 'A test my professor released', syllabus: 'Course outline' }[k] ?? label]);
const TYPES = '.pdf,.png,.jpg,.jpeg,.txt,.md';

export function resources(ctx) {
  const { backend, course, body } = ctx;
  let items = [], kind = 'all', last;
  const load = async () => { items = await backend.call('list_resources', { course: course.id }); if (!same(items, last)) { last = items; draw(); } };
  const upload = () => ask({ title: `Share a file with ${course.code}`, action: 'Upload',
    intro: 'PDF, photo or text file, up to 10 MB. Don\'t upload tests, quizzes, exams or graded work your professor hasn\'t released: at Western, sharing them can be an academic offence.',
    fields: [{ name: 'file', label: 'File', type: 'file', accept: TYPES }, { name: 'kind', label: 'What is it?', type: 'select', options: UPLOAD_KINDS },
      { name: 'title', label: 'Title', placeholder: 'Chapter 3 summary', max: 120 }, { name: 'topic', label: 'Topic', placeholder: 'Alkenes', max: 60 },
      { name: 'prof_released', type: 'checkbox', label: 'If it\'s a test: my professor released it for students to share' }],
    save: async ({ file, ...labels }) => {
      if (file.size > 10485760) throw new Error('That file is over 10 MB.');
      if (!file.size) throw new Error('That file is empty.');
      await backend.upload(course.id, file, labels); await load();
      toast(course.moderator ? 'Shared with the course.' : 'Uploaded. A moderator will check it, then everyone can see it.');
    } });
  const download = r => async e => { const url = await attempt(e.currentTarget, () => backend.download(r)); if (url) { const a = h('a', { href: url, download: r.file_name }); document.body.append(a); a.click(); a.remove(); } };
  const approve = r => async e => { if (await attempt(e.currentTarget, () => backend.call('sort_by_hand', { resource: r.id, kind: r.kind, title: r.title ?? r.file_name, topic: r.topic || 'General' }))) { await load(); toast('Shared with the course.'); } };
  const sortByHand = r => ask({ title: 'Change the labels', intro: `Download "${r.file_name}" and look at it first. Saving shares it with the whole course.`, action: 'Save and Share',
    fields: [{ name: 'kind', label: 'Kind', type: 'select', options: KINDS, value: r.kind ?? 'notes' }, { name: 'title', label: 'Title', value: r.title ?? r.file_name.replace(/\.[^.]+$/, ''), max: 120 }, { name: 'topic', label: 'Topic', value: r.topic ?? '', max: 60 }],
    save: async v => { await backend.call('sort_by_hand', { resource: r.id, ...v }); await load(); } });
  const card = (r, i) => h('article', { class: `card file rise r${Math.min(i, 6)}` }, h('span', { class: 'kind' }, r.mime === 'application/pdf' ? 'PDF' : r.mime.startsWith('image/') ? 'IMG' : 'TXT'),
    h('div', {}, h('strong', {}, r.title ?? r.file_name),
      r.status === 'sorting' && h('span', { class: 'badge' }, course.moderator ? 'Download it to check it, then approve it' : 'Waiting for a moderator to check it'), r.status === 'held' && h('span', { class: 'badge warn' }, `Hidden: ${r.held_reason}. A moderator will check it.`),
      h('footer', {}, byline(ctx, r, `, ${size(r.bytes)}`), h('button', { class: 'quiet', onclick: download(r) }, 'Download'),
        course.moderator && r.status !== 'ready' && [r.kind && h('button', { class: 'quiet', onclick: approve(r) }, 'Approve'), h('button', { class: 'quiet', onclick: () => sortByHand(r) }, 'Change Labels')], postMenu(ctx, 'resource', r, load))));
  const draw = () => {
    const ready = items.filter(r => r.status === 'ready'), waiting = items.filter(r => r.status !== 'ready'), chosen = ready.filter(r => kind === 'all' || r.kind === kind);
    const topics = [...new Set(chosen.map(r => r.topic || 'General'))].sort();
    body.replaceChildren(
      h('div', { class: 'row spread' }, h('div', { class: 'chips', role: 'group', 'aria-label': 'Kind of file' }, [['all', 'Everything'], ...KINDS].map(([k, label]) => { const n = k === 'all' ? ready.length : ready.filter(r => r.kind === k).length; return (n || k === 'all') ? h('button', { 'aria-pressed': String(k === kind), onclick: () => { kind = k; draw(); } }, `${label} ${n}`) : null; })),
        h('button', { class: 'primary', onclick: upload }, 'Share a File')),
      ...(waiting.length ? [h('h4', {}, course.moderator ? 'Waiting for a decision' : 'Yours, not shared yet'), ...waiting.map(card)] : []),
      ...topics.flatMap(t => [h('h4', {}, t), ...chosen.filter(r => (r.topic || 'General') === t).map(card)]),
      ...(ready.length || waiting.length ? [] : [h('div', { class: 'card empty' }, h('p', { class: 'muted' }, 'Nothing shared yet. Notes, summaries and practice questions are all welcome.'))]));
  };
  attempt(null, load);
  return () => attempt(null, load);
}

// ---------------------------------------------------------------- course guide, written by classmates

const PARTS = [['tests', 'What the tests are like', 'Format, length, what they focus on'], ['professor', 'How the professor teaches', 'How they explain, mark and answer questions'],
  ['workload', 'Workload', 'Hours a week, labs, assignments'], ['tips', 'What worked', 'What you\'d do again, or do differently']];

export function guide(ctx) {
  const { backend, course, body } = ctx;
  let last;
  const add = section => ask({ title: `Add a tip for ${course.code}`, action: 'Post Tip',
    intro: 'Say which year and professor you had. Keep it about the course and the teaching, not anyone\'s private life, and don\'t share questions from a test.',
    fields: [{ name: 'section', label: 'About', type: 'select', options: PARTS.map(([k, title]) => [k, title]), value: section },
      { name: 'body', label: 'Your tip', type: 'textarea', max: 600 }],
    save: async v => { if (v.body.length < 5) throw new Error('Write a few more words.'); await backend.call('add_tip', { course: course.id, ...v }); await load(); } });
  const load = async () => {
    const tips = await backend.call('list_tips', { course: course.id });
    if (last && same(tips, last)) return;
    last = tips;
    body.replaceChildren(
      h('div', { class: 'row spread' }, h('p', { class: 'muted' }, 'Classmates\' opinions'), h('button', { class: 'primary', onclick: () => add('tests') }, 'Add a Tip')),
      ...PARTS.map(([key, title, hint], i) => { const mine = tips.filter(t => t.section === key); return h('div', { class: `card rise r${i}` }, h('h3', {}, title),
        mine.length ? h('ul', { class: 'points' }, mine.map(t => h('li', {}, h('p', { class: 'body' }, t.body), h('footer', {}, byline(ctx, t), postMenu(ctx, 'tip', t, load)))))
          : h('p', { class: 'muted' }, `${hint}. `, h('button', { class: 'quiet', onclick: () => add(key) }, 'Write the first tip'))); }));
  };
  attempt(null, load);
  return () => attempt(null, load);
}

// ---------------------------------------------------------------- reports, for moderators

export function moderation(ctx) {
  const { backend, course, body, me } = ctx;
  let last;
  const load = async () => {
    const items = await backend.call('list_reports', { course: course.id });
    if (last && same(items, last)) return;
    last = items;
    body.replaceChildren(...(items.length ? items.map(r => h('article', { class: 'card' }, h('span', { class: 'badge warn' }, `Reported ${r.target_type === 'resource' ? 'file' : r.target_type}`), h('p', { class: 'body' }, r.about || 'Already deleted'), h('p', { class: 'muted' }, `Reason: ${r.reason}`),
      h('div', { class: 'row' }, h('button', { onclick: e => attempt(e.currentTarget, async () => { await backend.call('dismiss_report', { report: r.id }); await load(); }) }, 'Keep It'),
        r.target_type === 'profile' ? [h('button', { onclick: () => showProfile(backend, r.target_id, me) }, 'See Profile'),
          h('button', { class: 'quiet', onclick: () => confirmFirst('Clear this profile?', 'This removes their picture, status, program and the line about them. Their name and posts stay.', 'Clear', async () => { await backend.clearProfile(await backend.call('get_profile', { who: r.target_id }) ?? { id: r.target_id }); await load(); }) }, 'Clear Profile')] :
        h('button', { class: 'quiet', onclick: () => confirmFirst('Delete this?', 'It can\'t be brought back.', 'Delete', async () => {
          const file = r.target_type === 'resource' && (await backend.call('list_resources', { course: course.id })).find(f => f.id === r.target_id);
          if (file) await backend.removeFile(file); else await backend.call('remove_post', { target_type: r.target_type, target_id: r.target_id });
          await load();
        }) }, 'Delete It')))) : [h('div', { class: 'card empty' }, h('p', { class: 'muted' }, 'Nothing has been reported.'))]));
  };
  attempt(null, load);
  return () => attempt(null, load);
}
