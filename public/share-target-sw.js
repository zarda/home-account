/**
 * Catches the share target's POST and routes a tap on the reminders its
 * registration raises; every other request passes through untouched, and
 * docs/share-import.md gives the reason for each. The database name, store
 * names, version and row shape are duplicated in
 * src/app/core/services/share-stash.store.ts, which a worker cannot import:
 * change them together, since a worker pinned at an older version than the
 * database cannot open it and that share is lost with error=1.
 */
const SHARE_STASH_DB = 'homeaccount-share-intake';
const SHARE_STASH_STORE = 'pending';
const SHARE_STASH_SESSION_STORE = 'session';
const SHARE_STASH_VERSION = 2;
const SHARE_TARGET_PATH = '/share-target';
const WIZARD_URL = '/import/file?source=share';
const NOTIFICATION_ROUTE_MESSAGE = 'notification-route';

/**
 * A copy of safeAppRoute in src/app/core/utils/notification-route.utils.ts,
 * which a worker cannot import; src/app/share-target-sw.spec.ts holds the two
 * to the same answers. `//host` is protocol-relative, a URL parser reads `\`
 * as `/`, and it drops tabs and newlines before parsing, so `/\t/host` would
 * open `//host`; every other control character is refused with them.
 */
const CONTROL_CHARACTER = /\p{Cc}/u;

function safeAppRoute(candidate) {
  if (typeof candidate !== 'string') return null;
  if (!candidate.startsWith('/') || candidate.startsWith('//')) return null;
  if (candidate.includes('\\')) return null;
  if (CONTROL_CHARACTER.test(candidate)) return null;
  return candidate;
}

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'POST' || url.pathname !== SHARE_TARGET_PATH) {
    return;
  }
  event.respondWith(handleShare(event.request));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data;
  const route = safeAppRoute(data && data.route) || '/';
  event.waitUntil(focusOrOpen(route));
});

async function focusOrOpen(route) {
  const windowClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const target = windowClients[0];
  if (target) {
    try {
      await target.focus();
      target.postMessage({ type: NOTIFICATION_ROUTE_MESSAGE, route });
      return;
    } catch {
    }
  }
  return self.clients.openWindow(route);
}

async function handleShare(request) {
  try {
    const formData = await request.formData();
    const files = formData.getAll('files').filter((entry) => entry instanceof File);
    await stashFiles(files);
    return Response.redirect(WIZARD_URL, 303);
  } catch {
    return Response.redirect(WIZARD_URL + '&error=1', 303);
  }
}

function openStash() {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(SHARE_STASH_DB, SHARE_STASH_VERSION);
    open.onupgradeneeded = (event) => {
      const db = open.result;
      if (!db.objectStoreNames.contains(SHARE_STASH_STORE)) {
        db.createObjectStore(SHARE_STASH_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(SHARE_STASH_SESSION_STORE)) {
        db.createObjectStore(SHARE_STASH_SESSION_STORE, { keyPath: 'id' });
      }
      if (event.oldVersion > 0 && event.oldVersion < 2) {
        open.transaction.objectStore(SHARE_STASH_STORE).clear();
      }
    };
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
}

async function stashFiles(files) {
  if (files.length === 0) return;
  const db = await openStash();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction([SHARE_STASH_STORE, SHARE_STASH_SESSION_STORE], 'readwrite');
      const sessionGet = tx.objectStore(SHARE_STASH_SESSION_STORE).get('current');
      sessionGet.onsuccess = () => {
        const owner = sessionGet.result && sessionGet.result.userId;
        const store = tx.objectStore(SHARE_STASH_STORE);
        for (let i = 0; i < files.length; i += 1) {
          const file = files[i];
          const row = {
            id: 'share-' + Date.now() + '-' + i,
            name: file.name,
            type: file.type,
            blob: file,
            receivedAt: Date.now()
          };
          if (owner) row.userId = owner;
          store.put(row);
        }
      };
      tx.oncomplete = () => resolve(undefined);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
