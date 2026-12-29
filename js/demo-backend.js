// The whole site with pretend students, in this page only. Nothing is sent anywhere.
import { openDatabase } from './demo-database.js';
import { mimeOf } from './live-backend.js';
import { newID } from './ui.js';

export let demo; // The walkthrough uses it to move the clock.
export async function demoBackend() {
  const { db, as, call, addUser } = await openDatabase();
  const people = {}, files = new Map(), watchers = new Set();
  for (const name of ['Maya', 'Sam', 'Lee']) {
    people[name] = await addUser(`${name.toLowerCase()}@uwo.ca`);
    await call(people[name], 'save_profile', { name: `${name} (demo)` });
    await call(people[name], 'update_profile', { changes: { Maya: { avatar: 'owl', status: 'Free to help', program: 'Medical Sciences', year: '3', bio: 'Happy to explain mechanisms.' }, Sam: { avatar: 'whale', program: 'Biology', year: '2' }, Lee: { program: 'Chemistry', year: '4' } }[name] });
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

  await call(people.Maya, 'set_role', { course: chem, who: people.Lee, role: 'captain' });
  await call(people.Maya, 'set_role', { course: chem, who: people.Sam, role: 'navigator' });

  // Moonlight, with a few people who aren't in the student menu. Two of them already like Sam.
  const moonOf = async id => (await db.query('select moon_id from private.moonlight where user_id = $1', [id])).rows[0].moon_id;
  const joins = (who, name, avatar, born, gender, wants, seeking, about, show_profile = false) => call(who, 'save_moonlight', { name, avatar, show_profile, born, gender, wants, seeking, about, from_age: 18, to_age: 35, avoid_classmates: false });
  await joins(people.Sam, 'Comet', 'whale', '2006-04-12', 'man', ['woman', 'man', 'nonbinary'], 'unsure', 'Will trade lab notes for coffee.');
  await joins(people.Maya, 'Night Owl', 'owl', '2005-09-30', 'woman', ['man', 'nonbinary'], 'serious', 'Night owl. Knows every quiet corner of Weldon.');
  for (const [name, moon, born, gender, avatar, program, year, seeking, about] of [
    ['Noor', 'Orbit', '2005-02-18', 'nonbinary', 'planet', 'Astronomy', '3', 'casual', 'Meet me at the Cronyn Observatory.'],
    ['Theo', 'Low Strings', '2004-07-03', 'man', 'tree', 'Music', '4', 'serious', 'I play cello on the hill when it\'s warm.'],
    ['Ivy', 'Mapless', '2006-01-25', 'woman', 'bird', 'Geography', '2', 'unsure', 'Looking for someone to get lost with. I bring the map.']]) {
    const id = await addUser(`${name.toLowerCase()}@uwo.ca`);
    await call(id, 'save_profile', { name: `${name} (demo)` });
    await call(id, 'update_profile', { changes: { avatar, program, year } });
    await joins(id, moon, avatar, born, gender, ['woman', 'man', 'nonbinary'], seeking, about, name === 'Theo');
    if (name === 'Noor') await call(id, 'swipe', { who: await moonOf(people.Sam), liked: true });
  }
  await call(people.Maya, 'swipe', { who: await moonOf(people.Sam), liked: true });

  return demo = {
    isDemo: true,
    /** For the walkthrough: moves the ten-minute chats closer to their end. */
    skip: minutes => db.query('update private.matches set ends_at = ends_at - make_interval(mins => $1) where ends_at is not null', [minutes]),
    people: Object.keys(people),
    current: () => Object.keys(people).find(n => people[n] === me),
    become: name => { me = people[name]; },
    call: async (name, args) => { const v = await call(me, name, args); if (!/^(list|get|my|find|me$|moonlight_now)/.test(name)) setTimeout(tell, 0, 'all'); return v; },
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
    picture: async path => {
      if (!await as(me, async tx => (await tx.query(`select 1 from storage.objects where bucket_id = 'avatars' and name = $1`, [path])).rows.length)) throw new Error('No such picture.');
      return files.get(path);
    },
    async savePicture(person, picture) {
      let photo = null;
      if (picture) {
        photo = `${person.id}/${newID()}`;
        await as(me, tx => tx.query(`insert into storage.objects (bucket_id, name) values ('avatars', $1)`, [photo]));
        files.set(photo, picture);
      }
      const now = await this.call('update_profile', { changes: { photo } });
      await as(me, tx => tx.query(`delete from storage.objects where bucket_id = 'avatars' and split_part(name, '/', 1) = $1 and name is distinct from $2`, [person.id, photo]));
      return now;
    },
    async clearProfile(person) {
      await as(me, tx => tx.query(`delete from storage.objects where bucket_id = 'avatars' and name = $1`, [person.photo]));
      await this.call('clear_profile', { who: person.id });
    },
    watch(course, changed) { watchers.add(changed); return () => watchers.delete(changed); },
  };
}
