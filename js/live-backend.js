import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from '../config.js';
import { newID } from './ui.js';

const LIBRARY = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.121.0/dist/umd/supabase.min.js';
const LIBRARY_HASH = 'sha384-xPlYsSCG/gQjLwknZeAPdZpraBh7KIZ+GVbdBo3yzz8sCINvO7Kj215CUGYANena';

export async function liveBackend() {
  await new Promise((done, failed) => {
    const s = document.createElement('script');
    Object.assign(s, { src: LIBRARY, integrity: LIBRARY_HASH, crossOrigin: 'anonymous', onload: done, onerror: () => failed(new Error('The page couldn\'t load. Check your connection.')) });
    document.head.append(s);
  });
  const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
  const must = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
  return {
    isDemo: false,
    call: async (name, args) => must(await db.rpc(name, args)),
    signedIn: async () => Boolean(must(await db.auth.getSession()).session),
    sendCode: async email => { must(await db.auth.signInWithOtp({ email })); },
    checkCode: async (email, token) => { must(await db.auth.verifyOtp({ email, token, type: 'email' })); },
    signOut: async () => { await db.auth.signOut(); },
    async upload(course, file, labels) {
      const me = must(await db.auth.getUser()).user.id, path = `${course}/${me}/${newID()}`, type = mimeOf(file);
      must(await db.storage.from('resources').upload(path, file, { contentType: type }));
      try { await this.call('add_resource', { course, path, file_name: file.name.slice(-160), mime: type, bytes: file.size, ...labels }); }
      catch (e) { await db.storage.from('resources').remove([path]); throw e; }
    },
    download: async r => must(await db.storage.from('resources').createSignedUrl(r.path, 60, { download: r.file_name })).signedUrl,
    async removeFile(r) { must(await db.storage.from('resources').remove([r.path])); await this.call('remove_post', { target_type: 'resource', target_id: r.id }); },
    picture: async path => must(await db.storage.from('avatars').download(path)),
    async savePicture(me, picture) {
      const stored = db.storage.from('avatars');
      const tidy = async keep => {
        const old = must(await stored.list(me.id)).map(f => `${me.id}/${f.name}`).filter(p => p !== keep);
        if (old.length) must(await stored.remove(old));
      };
      let photo = null;
      if (picture) {
        await tidy(me.photo); // Leftovers from an upload that was cut short.
        photo = `${me.id}/${newID()}`;
        must(await stored.upload(photo, picture, { contentType: 'image/jpeg' }));
      }
      const now = await this.call('update_profile', { changes: { photo } });
      await tidy(photo).catch(() => {}); // Tried again with the next picture.
      return now;
    },
    async clearProfile(person) {
      if (person.photo) must(await db.storage.from('avatars').remove([person.photo]));
      await this.call('clear_profile', { who: person.id });
    },
    watch(course, changed) {
      const channel = db.channel('course-' + course);
      for (const table of ['messages', 'questions', 'answers', 'resources', 'tips'])
        channel.on('postgres_changes', { event: '*', schema: 'public', table, filter: `course_id=eq.${course}` }, () => changed(table));
      channel.subscribe();
      // Deletions, and files that change from hidden to shared, don't always reach everyone live.
      const slow = setInterval(() => { if (!document.hidden) changed('all'); }, 30000);
      return () => { clearInterval(slow); db.removeChannel(channel); };
    },
  };
}

export function mimeOf(file) {
  if (/\.(md|markdown)$/i.test(file.name)) return 'text/markdown';
  return file.type;
}
