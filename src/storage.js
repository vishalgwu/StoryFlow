import { validateSession, restoreSession } from './session.js';
import { sessionStoryId, referencedStoryIds, cleanDeletedStories } from './story-cleanup.js';

const libraryKey = 'story-library';
function validateLibrary(value = []) {
  if (!Array.isArray(value) || value.length > 50 || new Set(value.map(s => s?.id)).size !== value.length || value.some(s => !s || typeof s.id !== 'string' || !s.id || s.id.length > 100 || typeof s.title !== 'string' || s.title.length > 200 || typeof s.updatedAt !== 'string' || !Number.isFinite(Date.parse(s.updatedAt)))) throw new Error('Saved story library is unreadable. Existing stories have been preserved.');
  return value;
}

export function openStorage() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('storyflow', 1);
    let expired = false;
    const timeout = setTimeout(() => { expired = true; reject(new Error('Browser storage did not open. Retry after closing other tabs.')); }, 5000);
    request.onupgradeneeded = () => request.result.createObjectStore('projects');
    request.onerror = () => { clearTimeout(timeout); reject(request.error || new Error('Could not open browser storage.')); };
    request.onblocked = () => { clearTimeout(timeout); expired = true; reject(new Error('Storage upgrade blocked. Close other StoryFlow tabs.')); };
    request.onsuccess = () => {
      clearTimeout(timeout);
      if (expired) { request.result.close(); return; }
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
  });
}

export function saveSession(db, session, { restoreDeleted = false } = {}) {
  let safe = validateSession(session);
  return new Promise((resolve, reject) => {
    const tx = db.transaction('projects', 'readwrite');
    const store = tx.objectStore('projects');
    const request = store.get(libraryKey);
    let failure;
    request.onsuccess = () => {
      try {
        const library = validateLibrary(request.result);
        const ids = referencedStoryIds(safe), deleted = new Set();
        let pending = ids.length;
        for (const id of ids) {
          const marker = store.get(`deleted:${id}`);
          marker.onsuccess = () => {
            if (marker.result === true) deleted.add(id);
            if (--pending) return;
            try {
              const ownId = sessionStoryId(safe);
              if (deleted.has(ownId) && !restoreDeleted) throw new Error('This story was deleted. Reload to open the current story, or explicitly import an exported backup.');
              if (restoreDeleted) { deleted.delete(ownId); store.delete(`deleted:${ownId}`); }
              if (deleted.size) safe = validateSession(cleanDeletedStories(safe, deleted));
              write(library);
            } catch (error) { failure = error; tx.abort(); }
          };
        }
      } catch (error) { failure = error; tx.abort(); }
    };
    function write(library) {
      const workspace = safe.workspace;
      const projectId = workspace?.id || safe.project.id;
      const branch = workspace?.branches.find(b => b.id === workspace.activeBranchId);
      const title = workspace ? workspace.revisions.find(r => r.id === branch.headRevisionId).title : safe.project.title;
      const index = library.findIndex(s => s.id === projectId);
      if (index < 0 && library.length >= 50) throw new Error('This browser already holds 50 stories. Export backups before continuing in a separate browser profile.');
      const entry = { id: projectId, title, updatedAt: new Date().toISOString() };
      if (index < 0) library.push(entry); else library[index] = entry;
      store.put(safe, `story:${projectId}`);
      store.put(library, libraryKey);
      store.put(safe, 'active');
    }
    tx.oncomplete = () => resolve(safe);
    tx.onerror = () => reject(tx.error || new Error('Save transaction failed.'));
    tx.onabort = () => reject(failure || tx.error || new Error('Save aborted.'));
  });
}

// All rows, recovery references, the library and active pointer change together.
// A content-free ID marker prevents an old queued checkpoint resurrecting a story.
export function deleteStory(db, id, { expectedActiveId, fallbackSession }) {
  validateSession(fallbackSession);
  return new Promise((resolve, reject) => {
    const tx = db.transaction('projects', 'readwrite'), store = tx.objectStore('projects');
    let failure, result;
    const libraryRequest = store.get(libraryKey);
    libraryRequest.onsuccess = () => {
      try {
        const library = validateLibrary(libraryRequest.result);
        if (!library.some(s => s.id === id)) throw new Error('This story is no longer in the library. Reload before deleting.');
        const deleted = new Set([id]);
        const remaining = library.filter(s => s.id !== id);
        const replacementId = expectedActiveId !== id ? expectedActiveId : [...remaining].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id))[0]?.id;
        const active = store.get('active');
        active.onsuccess = () => {
          try {
            if (sessionStoryId(active.result) !== expectedActiveId) throw new Error('The active story changed. Reload before deleting.');
            if (!replacementId) return prepare(fallbackSession);
            const replacement = store.get(`story:${replacementId}`);
            replacement.onsuccess = () => prepare(replacement.result);
          } catch (error) { failure = error; tx.abort(); }
        };
        function prepare(record) {
          try {
            result = record;
            if (!result || (replacementId && sessionStoryId(result) !== replacementId)) throw new Error('The replacement story could not be opened. Nothing was deleted.');
            result = cleanDeletedStories(result, deleted);
            restoreSession(result);
            // Walk one checkpoint at a time; do not materialize the entire library.
            const cursor = store.openCursor();
            cursor.onsuccess = () => {
              try {
                const row = cursor.result;
                if (!row) { finish(); return; }
                const key = row.key, record = row.value;
                if (typeof key !== 'string' || !key.startsWith('story:')) { row.continue(); return; }
                if (key === `story:${id}`) { store.delete(key); row.continue(); return; }
                if (!referencedStoryIds(record).includes(id)) { row.continue(); return; }
                if (key !== `story:${sessionStoryId(record)}`) throw new Error('A saved story has an inconsistent identifier. Nothing was deleted.');
                const cleaned = cleanDeletedStories(record, deleted);
                restoreSession(cleaned); store.put(cleaned, key); row.continue();
              } catch (error) { failure = error; tx.abort(); }
            };
          } catch (error) { failure = error; tx.abort(); }
        }
        function finish() {
          const nextId = sessionStoryId(result);
          if (!replacementId) {
            const w = result.workspace, branch = w.branches.find(b => b.id === w.activeBranchId);
            remaining.push({ id: nextId, title: w.revisions.find(r => r.id === branch.headRevisionId).title, updatedAt: new Date().toISOString() });
          }
          store.put(result, `story:${nextId}`); store.put(result, 'active');
          store.put(remaining, libraryKey); store.put(true, `deleted:${id}`);
        }
      } catch (error) { failure = error; tx.abort(); }
    };
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(failure || tx.error || new Error('Story deletion failed. Nothing was deleted.'));
    tx.onabort = () => reject(failure || tx.error || new Error('Story deletion aborted. Nothing was deleted.'));
  });
}

export function listStories(db) {
  return readRecord(db, libraryKey).then(value => structuredClone(validateLibrary(value)));
}
export async function loadStory(db, id) {
  const record = await readRecord(db, `story:${id}`);
  if (!record || (record.workspace?.id || record.project?.id) !== id) throw new Error('This saved story could not be opened. The current story has not been replaced.');
  return restoreSession(record);
}
function readRecord(db, key) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('projects'), request = tx.objectStore('projects').get(key);
    let result;
    request.onsuccess = () => { result = request.result; };
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error || request.error || new Error('Could not read saved stories.'));
    tx.onabort = () => reject(tx.error || new Error('Reading saved stories was aborted.'));
  });
}

export function loadSession(db) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('projects');
    const request = tx.objectStore('projects').get('active');
    let result;
    request.onsuccess = () => { result = request.result; };
    tx.oncomplete = () => {
      try { resolve(result === undefined ? null : restoreSession(result)); }
      catch (error) { reject(error); }
    };
    tx.onerror = () => reject(tx.error || request.error || new Error('Restore transaction failed.'));
    tx.onabort = () => reject(tx.error || new Error('Restore aborted.'));
  });
}
