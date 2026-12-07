// A plain log of every request the extension makes to the AI: what was asked, what came back, and why it failed.
// Kept on this device only (browser storage). Nothing in it is sent anywhere.
const STORE = 'roleplay_instructions_log';
const MAX = 120;      // entries kept
const CLIP = 6000;    // characters kept of each prompt and answer
// B64: what came back can hold each unusable answer of a route chain (up to 4,000 characters each, routing.js), so the
// cause of "could not be used" can be read; it keeps more than the prompt.
const GOT_CLIP = 16000;

let entries = null;
const listeners = new Set();

// Writing the whole log costs a stringify and a storage write of up to ~2.6 MB, and every request adds an entry and
// updates it. The in-memory list is always current; the write waits for the burst to stop, and a page that closes
// first flushes through pagehide or a hidden tab.
const WRITE_DELAY_MS = 400;
let writeTimer = 0;
let writePending = false;

// B71: an entry still open ("Running") whose request cannot still be in flight is closed: after a reload every saved open
// entry (its page is gone, and with it the request), and while the page runs any entry with no word for STALE_MS, which is
// longer than any route's time limit. "Capture, replies 1 to 3 RUNNING" from 1:23 PM stayed open for hours before.
export const STALE_MS = 30 * 60 * 1000;
export const STOPPED_RELOAD = 'Stopped: the page closed or reloaded before this request finished.';
export const STOPPED_STALE = 'Stopped: no word from this request for 30 minutes.';
const isOpen = entry => entry && entry.ok === null && !entry.status && !(entry.result && !entry.sent);
const close = (entry, result) => Object.assign(entry, { ok: false, status: 'Stopped', result });

function load() {
    if (entries) return entries;
    try {
        const saved = JSON.parse(globalThis.localStorage?.getItem(STORE) || '[]');
        entries = Array.isArray(saved) ? saved : [];
    } catch { entries = []; }
    let closed = 0;
    for (const entry of entries) if (isOpen(entry)) { close(entry, STOPPED_RELOAD); closed += 1; }
    if (closed) writeNow();
    return entries;
}

/** Close the open entries with no word for STALE_MS. Returns how many it closed. */
export function closeStaleLog(now = Date.now()) {
    let closed = 0;
    for (const entry of load()) if (isOpen(entry) && now - (entry.updated || entry.time || 0) > STALE_MS) { close(entry, STOPPED_STALE); closed += 1; }
    if (closed) save();
    return closed;
}

/** Test hook: read the log from storage again, as a reload does. A pending write lands first so nothing is lost. */
export function reloadLog() { if (writePending) writeNow(); entries = null; return load(); }

/** Write the whole log now, once. */
function writeNow() {
    if (writeTimer) { clearTimeout(writeTimer); writeTimer = 0; }
    writePending = false;
    try { globalThis.localStorage?.setItem(STORE, JSON.stringify(entries)); }
    catch {
        // Storage is full: keep the newer half and try once more.
        entries = entries.slice(-Math.floor(MAX / 2));
        try { globalThis.localStorage?.setItem(STORE, JSON.stringify(entries)); } catch { /* the log stays in memory only */ }
    }
}

/** Tell the open log pages at once; write storage once the burst of changes stops. */
function save({ now = false } = {}) {
    if (now) writeNow();
    else {
        writePending = true;
        if (!writeTimer) {
            writeTimer = setTimeout(writeNow, WRITE_DELAY_MS);
            writeTimer?.unref?.();
        }
    }
    for (const fn of listeners) { try { fn(); } catch { /* a listener must not break logging */ } }
}

function flushLog() { if (writePending) writeNow(); }
try {
    globalThis.addEventListener?.('pagehide', flushLog);
    globalThis.addEventListener?.('visibilitychange', () => { if (globalThis.document?.visibilityState === 'hidden') flushLog(); });
} catch { /* no page here */ }

const clip = (s, max = CLIP) => {
    const t = String(s ?? '');
    return t.length > max ? `${t.slice(0, max)}\n[${t.length - max} more characters are left out of the log]` : t;
};

/**
 * Add one entry and return it. The caller may change it afterwards and call update().
 * what: plain name of the job. ok: true, false, or null while it is still running.
 */
export function addLog({ what, ok = null, status = '', result = '', details = [], sent = '', got = '', reply }) {
    load();
    const entry = { time: Date.now(), what: String(what), ok, status, result: String(result), details: details.map(String), sent: clip(sent), got: clip(got, GOT_CLIP),
        ...(reply && {reply}) };
    entries.push(entry);
    if (entries.length > MAX) entries.splice(0, entries.length - MAX);
    save();
    return entry;
}

/** Save changes made to an entry returned by addLog. */
export function updateLog(entry, patch = {}) {
    if (!entry) return;
    if ('got' in patch) patch.got = clip(patch.got, GOT_CLIP);
    if (patch.details) entry.details.push(...patch.details.map(String));
    for (const [k, v] of Object.entries(patch)) { if (k !== 'details') entry[k] = v; }
    entry.updated = Date.now();
    save();
}

/** Newest first. An open entry with no word for 30 minutes reads as stopped. */
export function logEntries() { closeStaleLog(); return [...load()].reverse(); }

export function clearLog() { entries = []; save({ now: true }); }

export function onLog(fn) { listeners.add(fn); return () => listeners.delete(fn); }

const stamp = (t) => { try { return new Date(t).toLocaleString(); } catch { return String(t); } };
export const logStatus = entry => entry.status || (entry.ok===true ? 'Worked' : entry.ok===false ? 'Failed' :
    entry.result && !entry.sent ? 'Recorded' : 'Running');

/** The whole log as plain text, newest first, for copying or saving. */
export function logText() {
    return logEntries().map(e => [
        `${stamp(e.time)}  ${e.what}  ${logStatus(e)}`,
        e.result ? `Result: ${e.result}` : '',
        ...e.details.map(d => `- ${d}`),
        e.sent ? `--- What was sent ---\n${e.sent}` : '',
        e.got ? `--- What came back ---\n${e.got}` : '',
    ].filter(Boolean).join('\n')).join('\n\n==========\n\n');
}

export const logTime = stamp;
