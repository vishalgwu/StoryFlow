import { validateSession, restoreSession } from './session.js';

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

export function saveSession(db, session) {
  const safe = validateSession(session);
  return new Promise((resolve, reject) => {
    const tx = db.transaction('projects', 'readwrite');
    const store = tx.objectStore('projects');
    const request = store.get(libraryKey);
    let failure;
    request.onsuccess = () => {
      try {
        const library = validateLibrary(request.result);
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
      } catch (error) { failure = error; tx.abort(); }
    };
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error || new Error('Save transaction failed.'));
    tx.onabort = () => reject(failure || tx.error || new Error('Save aborted.'));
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
