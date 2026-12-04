// Freeze recorder (her report of 1 December: "massive performance problems" on the phone, "including freezing and
// locking", unchanged after 10.0.75). It keeps each slow frame the browser reports (100 ms or more), with the scripts
// that ran in it, and each extension event handler that took 50 ms or more, and sends them to her image desk once a
// minute when the desk's address is set, so the causes on her own phone can be read. Nothing is shown to her.
import { ctx } from './st.js';

const SLOW_FRAME_MS = 100;
const SLOW_HANDLER_MS = 50;
const SEND_MS = 60 * 1000;
const KEEP = 400;
const rows = [];
let started = false;
let sending = false;

const short = url => String(url || '').replace(/^.*\/(third-party\/roleplay-instructions\/|scripts\/|lib\/)/, '$1').slice(0, 120);
const add = row => { rows.push({ at: Date.now(), ...row }); if (rows.length > KEEP) rows.splice(0, rows.length - KEEP); };

/** Time one event handler: its first synchronous run and, when it returns a promise, the time until it settles. */
export function timed(name, fn) {
    // V8 keeps the registration stack until we read it. Only a slow unnamed chat listener needs its source line.
    const registered = name === 'CHAT_CHANGED' && !fn.name ? new Error() : null;
    const handlerName = () => {
        if (!registered) return fn.name || '';
        const frames = String(registered.stack || '').matchAll(/\/(src\/[\w./-]+\.js|index\.js)(?:\?[^\s():]*)?:(\d+):\d+/g);
        for (const [, file, line] of frames) {
            if (file !== 'src/st.js' && file !== 'src/perf.js') return file + ':' + line;
        }
        return '';
    };
    return function (...args) {
        const t0 = performance.now();
        let out;
        try { out = fn.apply(this, args); }
        finally {
            const sync = performance.now() - t0;
            if (out && typeof out.then === 'function') {
                const finished = () => { const all = performance.now() - t0; if (sync >= SLOW_HANDLER_MS || all >= 1000) add({ kind: 'handler', event: name, fn: handlerName(), sync: Math.round(sync), total: Math.round(all) }); };
                out.then(finished, finished);
            } else if (sync >= SLOW_HANDLER_MS) add({ kind: 'handler', event: name, fn: handlerName(), sync: Math.round(sync) });
        }
        return out;
    };
}

function watchFrames() {
    if (typeof PerformanceObserver === 'undefined') return;
    const types = PerformanceObserver.supportedEntryTypes || [];
    if (types.includes('long-animation-frame')) {
        new PerformanceObserver(list => {
            for (const e of list.getEntries()) {
                if (e.duration < SLOW_FRAME_MS) continue;
                add({ kind: 'frame', ms: Math.round(e.duration), blocking: Math.round(e.blockingDuration || 0),
                    scripts: (e.scripts || []).filter(s => s.duration >= 10).sort((a, b) => b.duration - a.duration).slice(0, 8)
                        .map(s => ({ ms: Math.round(s.duration), fn: s.sourceFunctionName || '', src: short(s.sourceURL), invoker: String(s.invoker || '').slice(0, 80) })) });
            }
        }).observe({ type: 'long-animation-frame', buffered: true });
    } else if (types.includes('longtask')) {
        new PerformanceObserver(list => { for (const e of list.getEntries()) if (e.duration >= SLOW_FRAME_MS) add({ kind: 'task', ms: Math.round(e.duration) }); }).observe({ type: 'longtask', buffered: true });
    }
}

async function send(address, version) {
    if (sending || !rows.length || !address) return;
    const base = /^https?:\/\//.test(address) ? address.replace(/\/+$/, '') : `http://${address.replace(/\/+$/, '')}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), SEND_MS);
    sending = true;
    const batch = rows.splice(0, rows.length);
    try {
        const res = await fetch(`${base}/api/desk/perf`, { method: 'POST', signal: controller.signal, headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ device: navigator.userAgent.replace(/^.*?\(([^)]*)\).*$/, '$1'), version, chatLength: (ctx().chat || []).length, rows: batch }) });
        if (!res.ok) throw new Error(String(res.status));
    } catch {
        const available = KEEP - rows.length;
        if (available > 0) rows.unshift(...batch.slice(-available));
    } finally {
        clearTimeout(timeout);
        sending = false;
    }
}

/** Start once: watch slow frames and send what was kept every minute to the desk named by address(). */
export function startPerfRecorder({ address }) {
    if (started) return;
    started = true;
    try { watchFrames(); } catch { /* a browser without these reports records handlers only */ }
    let version = '';
    fetch(new URL('../manifest.json', import.meta.url)).then(r => r.json()).then(m => { version = String(m.version || ''); }).catch(() => {});
    setInterval(() => { send(address(), version).catch(() => {}); }, SEND_MS);
}
