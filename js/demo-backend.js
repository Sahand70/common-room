// The whole site with pretend students, in this page only. Nothing is sent anywhere.
import { openDatabase } from './demo-database.js';
import { mimeOf } from './live-backend.js';
import { newID } from './ui.js';

export async function demoBackend() {
  const { db, as, call, addUser } = await openDatabase();
  const people = {}, files = new Map(), watchers = new Set();
  for (const name of ['Maya', 'Sam', 'Lee']) {
    people[name] = await addUser(`${name.toLowerCase()}@uwo.ca`);
    await call(people[name], 'save_profile', { name: `${name} (demo)` });
    await call(people[name], 'edit_profile', { name: `${name} (demo)`, ...{ Maya: { avatar: 'owl', status: 'helping' }, Sam: { avatar: 'whale' }, Lee: {} }[name] });
  }
  let me = people.Sam;
  const tell = table => watchers.forEach(w => w(table));

  const store = async (uid, course, name, mime, blob, labels) => {
    const path = `${course}/${uid}/${newID()}`;
    await as(uid, tx => tx.query(`insert into storage.objects (bucket_id, name) values ('resources', $1)`, [path]));
    files.set(path, blob);
    try { return await call(uid, 'add_resource', { course, path, file_name: name, mime, bytes: blob.size, ...labels }); }
    catch (e) { files.delete(path); await as(uid, tx => tx.query('delete from storage.objects where name = $1', [path])); throw e; }
  };

  // Something to look at
  const chem = await call(people.Maya, 'join_course', { code: 'CHEM 2223B', name: 'Organic Chemistry II' });
  for (const p of ['Sam', 'Lee']) await call(people[p], 'join_course', { code: 'CHEM 2223B' });
  await new Promise(r => setTimeout(r, 5)); // so the two courses keep their order
  const bio = await call(people.Sam, 'join_course', { code: 'BIOLOGY 2382B', name: 'Cell Biology' });
  await call(people.Maya, 'join_course', { code: 'BIOLOGY 2382B' });
  await call(people.Lee, 'join_course', { code: 'PHYSIOL 2130', name: 'Human Physiology' });
  const room = async (course, name) => (await call(me, 'list_channels', { course })).find(c => c.name === name).id;
  const say = async (who, channel, body) => call(people[who], 'send_message', { channel, body });
  const general = await room(chem, 'general'), groups = await room(chem, 'study-groups');
  await say('Maya', general, 'Welcome to CHEM 2223B! Introduce yourself and say what you\'re worried about.');
  await say('Lee', general, 'Hi all. Mechanisms, mostly mechanisms.');
  await say('Sam', general, 'Same here. I\'m putting my Chapter 1 notes in the Resource Centre tonight.');
  await say('Lee', groups, 'Anyone want to meet Thursdays at Taylor Library?');
  await say('Sam', await room(bio, 'general'), 'First one here. Lab section 004, anyone?');
  const q = await call(people.Sam, 'ask_question', { course: chem, title: 'How do I tell if a reaction goes SN1 or SN2?', body: 'I keep mixing up when the solvent matters and when the substrate matters.' });
  const a = await call(people.Maya, 'answer_question', { question: q, body: 'Start with the substrate. Methyl and primary go SN2, tertiary goes SN1. For secondary, a strong nucleophile in a polar aprotic solvent points to SN2.' });
  await call(people.Lee, 'answer_question', { question: q, body: 'Draw the carbocation. If it looks unhappy, it isn\'t SN1.' });
  await call(people.Lee, 'toggle_vote', { answer: a });
  await call(people.Sam, 'accept_answer', { answer: a });
  await call(people.Lee, 'ask_question', { course: chem, title: 'Do we need our own model kit for labs?', body: '' });
  const sample = new Blob(['Sample file for the demo.'], { type: 'text/plain' });
  for (const [who, name, kind, title, topic, approve] of [
    ['Sam', 'ch1 notes.txt', 'notes', 'Chapter 1 alkene notes', 'Alkenes', true],
    ['Lee', 'sn1sn2.txt', 'summary', 'SN1 vs SN2 on one page', 'Substitution', true],
    ['Maya', 'practice.txt', 'practice', 'Alkene practice problems', 'Alkenes', false],
    ['Lee', 'lab2.txt', 'notes', 'Lab 2 write-up tips', 'Labs', false]]) {
    const id = await store(people[who], chem, name, 'text/plain', sample, { prof_released: false, kind, title, topic });
    if (approve) await call(people.Maya, 'sort_by_hand', { resource: id, kind, title, topic });
  }
  for (const [who, section, body] of [
    ['Maya', 'tests', 'Sample tip: what the tests focus on and how long they feel.'],
    ['Lee', 'tests', 'Sample tip: how much is multiple choice and how much is written.'],
    ['Lee', 'professor', 'Sample tip: how the professor explains things and answers questions.'],
    ['Maya', 'tips', 'Sample tip: what helped you the most.']]) await call(people[who], 'add_tip', { course: chem, section, body });

  return {
    isDemo: true,
    people: Object.keys(people),
    current: () => Object.keys(people).find(n => people[n] === me),
    become: name => { me = people[name]; },
    call: async (name, args) => { const v = await call(me, name, args); if (!/^(list|get|my|find|me)/.test(name)) setTimeout(tell, 0, 'all'); return v; },
    signedIn: async () => true,
    signOut: async () => {},
    async upload(course, file, labels) {
      await store(me, course, file.name, mimeOf(file), file, labels);
      tell('resources');
    },
    download: async r => URL.createObjectURL(files.get(r.path)),
    async removeFile(r) {
      await as(me, tx => tx.query('delete from storage.objects where name = $1', [r.path]));
      await this.call('remove_post', { target_type: 'resource', target_id: r.id });
    },
    watch(course, changed) { watchers.add(changed); return () => watchers.delete(changed); },
  };
}
