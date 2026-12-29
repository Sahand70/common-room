import { avatar, showProfile, YEARS } from './profile.js';
import { h, ask, attempt, confirmFirst, plural, toast } from './ui.js';

export const ROLES = { captain: 'Captain', navigator: 'Navigator' };
const RANKS = [[500, 'Kraken'], [250, 'Moonwalker'], [100, 'Stargazer'], [25, 'Sailor'], [0, 'Deckhand']];
const EARN = [['+2', 'answer a question'], ['+3', 'it helps a classmate'], ['+15', 'it solves the question']];
const rank = marka => RANKS.find(([from]) => marka >= from)[1];
const year = p => YEARS.find(([k]) => k === p.year)?.[1];

export const marka = n => h('span', { class: 'marka', title: `${n} marka` }, h('img', { src: 'marka.svg', alt: '' }), h('b', {}, String(n)), h('span', { class: 'word' }, ' marka'));
/** Shown beside a captain's or navigator's name. */
export const roleBadge = role => ROLES[role] && h('span', { class: `role ${role}` }, ROLES[role]);

export function crew(ctx) {
  const { backend, course, body, me } = ctx;
  let last;
  const change = async (who, role, done) => { await backend.call('set_role', { course: course.id, who: who.id, role }); toast(done); await ctx.loadCrew(); await load(); };
  const describe = p => [p.name, year(p) ?? 'no year set', `${p.marka} marka`].join(', ');

  const pick = (people, role) => {
    const title = role === 'captain' ? 'Choose a captain' : 'Add a navigator';
    const level = course.code.match(/ (\d)/)?.[1];
    const found = people.filter(p => p.role !== role && (role === 'captain' ? p.above : p.role !== 'captain'))
      .sort((a, b) => role === 'navigator' ? (b.year === level) - (a.year === level) : 0); // Same year first, then by marka.
    if (!found.length) return ask({ title, intro: role === 'captain' ? 'Nobody here is in a year above this course yet. Classmates set their year on their profile.' : 'There is nobody left to add yet.', fields: [], action: 'OK', save: async () => true });
    ask({ title, fields: [{ name: 'who', label: role === 'captain' ? 'From an upper year' : 'Strong in this course', type: 'select', options: found.map(p => [p.id, describe(p)]) }], action: role === 'captain' ? 'Make Captain' : 'Add',
      save: async v => { const p = found.find(x => x.id === v.who); await change(p, role, `${p.name} is now ${role === 'captain' ? 'the captain' : 'a navigator'}.`); } });
  };
  const person = p => h('button', { class: 'quiet name', onclick: () => showProfile(backend, p.id, me) }, p.name);
  const stepDown = p => {
    const self = p.id === me.id, label = self ? 'Step Down' : 'Remove';
    return (self || course.moderator) && h('button', { class: 'quiet', onclick: () => confirmFirst(self ? 'Step down?' : `Remove ${p.name} as ${p.role}?`, self ? 'You keep your marka.' : 'They keep their marka.', label,
      () => change(p, null, self ? 'You stepped down.' : `${p.name} is no longer ${p.role}.`)) }, label);
  };

  const load = async () => {
    const people = await backend.call('list_crew', { course: course.id });
    if (JSON.stringify(people) === last) return;
    last = JSON.stringify(people);
    const captain = people.find(p => p.role === 'captain'), navigators = people.filter(p => p.role === 'navigator'), mine = people.find(p => p.id === me.id);
    // Everyone in the top 20, and yourself wherever you are.
    const ranked = people.filter((p, i) => i < 20 || p === mine);
    body.replaceChildren(
      h('div', { class: 'card captain-card' }, captain
        ? [h('div', { class: 'person' }, avatar(captain, 'large'), h('div', {}, roleBadge('captain'), h('h2', {}, person(captain)), h('p', { class: 'muted' }, [captain.program, year(captain)].filter(Boolean).join(', ')),
            h('div', { class: 'row' }, marka(captain.marka), course.moderator && h('button', { class: 'quiet', onclick: () => pick(people, 'captain') }, 'Change'), stepDown(captain))))]
        : h('div', { class: 'row spread' }, h('div', {}, roleBadge('captain'), h('p', { class: 'muted' }, 'This course has no captain yet.')), course.moderator && h('button', { class: 'primary', onclick: () => pick(people, 'captain') }, 'Choose a Captain'))),
      h('div', { class: 'card' }, h('div', { class: 'row spread' }, h('h3', {}, 'Navigators'), course.moderator && navigators.length < 5 && h('button', { onclick: () => pick(people, 'navigator') }, 'Add a Navigator')),
        navigators.length ? h('ul', { class: 'team' }, navigators.map(p => h('li', {}, avatar(p, 'medium'), person(p), h('small', {}, year(p) ?? ''), marka(p.marka), stepDown(p)))) : h('p', { class: 'muted' }, 'No navigators yet.')),
      h('div', { class: 'card' }, h('h3', {}, 'Ranking'),
        h('ul', { class: 'earn' }, EARN.map(([n, how]) => h('li', {}, h('b', {}, n), ` ${how}`))),
        h('ol', { class: 'ranking' }, ranked.map(p => h('li', { class: p === mine ? 'mine' : '' }, h('span', { class: 'place' }, String(p.place)), avatar(p), h('span', {}, person(p), ' ', roleBadge(p.role), h('small', {}, `${rank(p.marka)}, ${plural(p.answers, 'answer')}`)), marka(p.marka))))));
  };
  attempt(null, load);
  return () => attempt(null, load);
}
