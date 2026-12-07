// Setup, Connections, Background jobs: each job in src/routing.js JOBS with its chain of routes, Up and Down to reorder,
// Reset to the recommended chain, and Test per route. Test checks status or sends a short completion to
// check quota and reasoning. The Spend page reads the route log and keeps no probes of its own.
// B64 (her 28 November rulings): she adds and removes any route for any job, a follower can take its own copy of the
// chain it follows, and the desktop's Test checks the job's model is on the desktop and offers to download it when it is
// missing. A failed local route says why as far as RI can tell (routing.js diagnoseLocal).
import { h, howItWorks } from './dom.js';
import { settings } from '../store.js';
import { askFull, clearEffortFloor, ctx, downloadOllamaModel, effortFloorFor, effortKey, hasModel, ollamaLoaded, probeStatus, profileDetails, wholeSentences } from '../st.js';
import { JOBS, LOCAL_OLLAMA_URL, LOCAL_TRUST_MS, MODEL_ROUTES, RECOMMENDED_CHAINS, ROUTES, addRouteToChain, addableRoutes, chainFor, desktopHost, detectLocalOllama, diagnoseLocal, followedJob,
    localOllamaProbe, localOllamaTrusted, mainCostClass, meterCall, noteRouteTested, onLocalOllama, profileCostClass, recommendedModel, removeRouteFromChain, resolveRoute, routeDownUntil, routeHealth, setJobChain, untilText, useOwnChain } from '../routing.js';
import { costClassOf, routeName } from './connections-spend.js';
import { lastAnswer, onRouteLog } from '../route-log.js';
import { whenText } from '../job-activity.js';
import { recordRequest } from '../request-stats.js';
import { catalogCost } from '../spend.js';
import { connectionKey, connectionLimit, connectionName, jobBusyChoice, mainConnectionKey, setConnectionLimit, setJobBusyChoice } from '../connection-queue.js';

const hint = text => h('p', { class: 'ri-help' }, text);

const COST_WORDS = { local: 'Local', plan: 'Plan', free: 'Free', paid: 'Paid' };
import { JOB_NOTES, TIER_NOTES } from './job-notes.js';
const took = ms => (ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`);
const sameChain = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const savedChain = jobId => { const chain = settings().routing?.chains?.[jobId]; return Array.isArray(chain) ? chain : null; };
const recommendedFor = jobId => RECOMMENDED_CHAINS[jobId] || RECOMMENDED_CHAINS[JOBS[jobId]?.chain] || [{ route: 'main' }];
const profileOf = id => profileDetails().find(p => p.id === String(id)) || null;

/** How one step bills: a saved profile by its source and address, a named route by its kind (the Main API follows the chat). */
export function entryCost(entry) {
    if (entry?.profileId) { const p = profileOf(entry.profileId); return p ? profileCostClass(p) : 'paid'; }
    return costClassOf(entry?.route);
}

/** The name of one step on the page. */
export function entryLabel(entry) {
    if (entry?.profileId) { const p = profileOf(entry.profileId); return p ? `Saved profile: ${p.name}` : 'Saved profile, not on this device'; }
    return ROUTES[entry?.route]?.label || String(entry?.route || '');
}

/** The models a route lists on this device, from one status request (no prompt is sent). [] when it lists none here. */
export async function listRouteModels(option, { timeoutMs = 8000 } = {}) {
    const target = option?.profileId ? resolveRoute({ route: 'override', profileId: option.profileId }) : resolveRoute({ route: option?.route });
    if (!target || target.kind === 'phone') return [];
    const body = target.kind === 'main' ? { chat_completion_source: String(ctx().chatCompletionSettings?.chat_completion_source || '') }
        : target.kind === 'profile' && target.api === 'custom' || target.local ? { chat_completion_source: 'custom', custom_url: String(target.url) }
            : { chat_completion_source: target.api || target.source || ROUTES[option.route]?.source || '' };
    if (!body.chat_completion_source) return [];
    const probe = await probeStatus(body, { timeoutMs });
    return probe.ok ? [...new Set(probe.models)].sort((a, b) => a.localeCompare(b)) : [];
}

/**
 * Test a local server the way a job finds it: one status request through SillyTavern lists its models (Ollama answers
 * /v1/models). Then the step's model is looked for in that list, and /api/ps, asked from this device when it can reach
 * it, says whether the model is loaded now. Returns { ok, ms, text, missing?, url? }.
 */
async function testLocal(entry, target, { probeMs, clock }) {
    const started = clock();
    const probe = await probeStatus({ chat_completion_source: 'custom', custom_url: String(target.url) }, { timeoutMs: probeMs, clock });
    const ms = clock() - started;
    if (!probe.ok) {
        const diagnosis = diagnoseLocal(probe.kind, target.url);
        return { ok: false, ms, kind: probe.kind, text: probe.kind === 'silent' ? `No answer in ${took(ms)}. ${diagnosis}` : diagnosis };
    }
    const model = String(entry.model || profileOf(target.profileId)?.model || '').trim();
    if (!model) return { ok: true, ms, text: `Answered in ${took(ms)}. Healthy.` };
    if (!probe.models.length) return { ok: true, ms, text: `Answered in ${took(ms)}. Healthy, but the server listed no models, so RI cannot check for ${model}.` };
    if (!hasModel(probe.models, model)) return { ok: false, ms, kind: 'missing', missing: model, url: target.url, text: `The desktop answered in ${took(ms)}, but ${model} is not on it.` };
    const loaded = await ollamaLoaded(target.url, model);
    const state = loaded === true ? ', loaded now' : loaded === false ? ', not loaded now (the first job loads it)' : '';
    return { ok: true, ms, text: `Answered in ${took(ms)}. Healthy: ${model} is on the desktop${state}.` };
}

/** What Test says for the on-phone model on a device that has none (her desktop TauriTavern, for one). */
export const PHONE_SETUP_LINE = 'The on-phone model runs only inside the app on your phone, after Gemma 4 E2B downloads there (On-phone model, below). This device has no copy, so judgment calls here skip it.';

function completionRoute(entry, target) {
    if (target.kind === 'main') return {};
    if (target.kind === 'profile') return { profileId: target.profileId, model: entry.model || '' };
    return { source: target.source, model: entry.model || '', ...(target.local ? { customUrl: target.url } : {}) };
}

const floorText = floor => floor === 'default' ? 'This model uses its own reasoning setting.' : `This model needs reasoning at ${floor} or higher.`;
const routeEffortKey = (entry, target) => target && target.kind !== 'phone' ? effortKey(completionRoute(entry, target)) : '';

/** A short completion checks quota and which reasoning setting the model accepts. */
async function testCompletion(entry, options, { clock, timeoutMs, floorKey, paid = false }) {
    const started = clock();
    const controller = new AbortController();
    let expire;
    const expired = new Promise((_, reject) => { expire = reject; });
    expired.catch(() => {});
    const timer = setTimeout(() => { const why = new Error('timed out'); controller.abort(why); expire(why); }, timeoutMs);
    const model = options.model || entry.model || '';
    const user = 'Reply with OK.';
    const stat = res => recordRequest({ job: 'routeTest', route: entry.route, model, usage: res?.usage || null,
        inChars: user.length, outChars: String(res?.raw ?? '').length, ok: !!res });
    const send = () => {
        clearEffortFloor(floorKey);
        return Promise.race([askFull({ user, tokens: 1, signal: controller.signal, ...options, effort: 'none', floorKey,
            onEffortRetry: () => stat(null) }), expired]);
    };
    try {
        if (paid) {
            await meterCall({ cost: 'paid', route: entry.route, model, job: 'routeTest', chars: user.length, profileId: options.profileId,
                estimate: catalogCost(entry.price, Math.ceil(user.length / 4), 1) ?? 0, signal: controller.signal, label: 'Route test' }, send);
        } else {
            stat(await send());
        }
        const ms = clock() - started;
        return { ok: true, ms, text: `Answered a one-token request in ${took(ms)}. Healthy.` };
    } catch (error) {
        const ms = clock() - started;
        if (!paid) stat(null);
        const reason = controller.signal.aborted ? `no answer within ${took(timeoutMs)}` : wholeSentences(String(error?.message || error), 600).replace(/[.\s]+$/, '');
        return { ok: false, ms, text: `A one-token request failed after ${took(ms)}: ${reason}. Unhealthy.` };
    } finally { clearTimeout(timer); }
}

/**
 * B72: how Test reaches the Main API when its chat connection is on a plan or free source: { source, model } for NanoGPT
 * (the plan), an OpenRouter free model or its free router, or Google AI Studio (RI's free-tier route; a key on a paid
 * tier pays a fraction of a cent for one token), else null and Test keeps the free status check. The model must be known
 * and SillyTavern must offer a direct request, or the one token would go through her chat preset.
 */
export function mainTestPlan() {
    const host = ctx();
    if (String(host.mainApi || host.main_api || '') !== 'openai') return null;
    const source = String(host.chatCompletionSettings?.chat_completion_source || '');
    let model = '';
    try { model = String(host.getChatCompletionModel?.() || ''); } catch { /* no model read */ }
    if (!model || typeof host.ChatCompletionService?.processRequest !== 'function') return null;
    const plan = mainCostClass() === 'plan' || source === 'makersuite' || (source === 'openrouter' && (model === 'openrouter/free' || /:free$/i.test(model)));
    return plan ? { source, model } : null;
}

const NOT_SET_UP = 'Not set up on this device. Save a connection for it in SillyTavern.';
const bareUrl = url => String(url || '').replace(/\/v1$/, '');

/**
 * B71: what a desktop row says on a desktop host with no saved desktop connection, read from the last look for Ollama
 * on this computer: the address found, why the look failed, or that it is looking. '' elsewhere (a phone, a browser host).
 * target: the row's resolved route, when it has one.
 */
export function localDesktopLine(target, { testing = false } = {}) {
    if (target?.local) return `Found Ollama on this computer at ${bareUrl(target.url)}, with no saved connection. Jobs send to it.`;
    if (target || !desktopHost()) return '';
    const probe = localOllamaProbe();
    // B72: TauriTavern sends nothing to a local address until she trusts it once in its own window, so until a look has
    // answered here the row names that one step, and while Test waits it says what the wait is for.
    const trusted = localOllamaTrusted();
    if (!trusted && testing) return `Waiting for your answer in TauriTavern's Allow custom endpoint window for ${bareUrl(LOCAL_OLLAMA_URL)}, up to ${Math.round(LOCAL_TRUST_MS / 60000)} minutes. Choose Trust & Connect.`;
    if (!trusted && (!probe || probe.kind === 'untrusted')) return TRUST_STEP;
    if (!probe) return 'Looking for Ollama on this computer.';
    if (probe.ok) return `Found Ollama on this computer at ${bareUrl(probe.url)}, but this SillyTavern cannot send to it without a saved connection. Save a Custom connection for ${bareUrl(probe.url)} in SillyTavern.`;
    if (probe.kind === 'cancelled') return `TauriTavern's Allow custom endpoint window was cancelled, so it sent nothing to ${bareUrl(probe.url)}. Tap Test, then choose Trust & Connect.`;
    const why = probe.kind === 'refused' ? `it answered with an error${probe.message ? ` (${probe.message})` : ''}` : `no answer${probe.message ? ` (${probe.message})` : ''}`;
    // A look before she trusted the address that got no answer was most likely waiting on the window.
    if (!probe.trusted && probe.kind !== 'refused') return `Looked for Ollama on this computer at ${bareUrl(probe.url)}: ${why}. TauriTavern sends nothing there until you choose Trust & Connect in its Allow custom endpoint window; if you cannot see the window, look for it on the taskbar, then tap Test again.`;
    return `Looked for Ollama on this computer at ${bareUrl(probe.url)}: ${why}. Start Ollama there, or save a connection for the desktop in SillyTavern.`;
}

/** B72: the one step that lets the desktop app use its own Ollama: trust the address once, through Test. */
export const TRUST_STEP = `Jobs can use Ollama on this computer at ${bareUrl(LOCAL_OLLAMA_URL)} once TauriTavern trusts that address. Tap Test, then choose Trust & Connect in TauriTavern's Allow custom endpoint window.`;

/**
 * A local Test checks whether the route lists the model. Plan and free routes send a short completion to check quota.
 * A saved reasoning floor also calls for a completion so Test can start again at off. Paid completions use the spend meter.
 */
export async function testRoute(entry, { probeMs = 4000, clock = Date.now, completionMs = 20000, trustMs = LOCAL_TRUST_MS } = {}) {
    let target = resolveRoute(entry);
    if (!target && entry?.route === 'phone') return { ok: false, ms: 0, text: PHONE_SETUP_LINE };
    // B70: on a desktop host with no saved desktop connection, Test looks for Ollama on this computer first. B72: before
    // TauriTavern trusts the address, the look waits up to trustMs for her answer in its window.
    if (!target && entry?.route === 'desktop' && !entry.profileId && desktopHost()) {
        await detectLocalOllama({ force: true, timeoutMs: probeMs, trustMs, clock });
        target = resolveRoute(entry);
    }
    if (!target) return { ok: false, ms: 0, text: (entry?.route === 'desktop' && !entry.profileId && localDesktopLine(null)) || NOT_SET_UP };
    if (target.kind === 'phone') return { ok: true, ms: 0, text: 'On the phone. Nothing to ask over the network.' };
    const floorKey = routeEffortKey(entry, target);
    const options = completionRoute(entry, target);
    const check = { clock, timeoutMs: completionMs, floorKey };
    const knownFloor = effortFloorFor(floorKey);
    const cost = target.kind === 'main' ? mainCostClass() : entryCost(entry);
    if (target.local || target.kind === 'profile' && target.api === 'custom') {
        const result = await testLocal(entry, target, { probeMs, clock });
        const found = target.local ? `Found Ollama on this computer at ${bareUrl(target.url)}, with no saved connection. ` : '';
        if (!knownFloor || !result.ok) return { ...result, text: `${found}${result.text}` };
        const tested = await testCompletion(entry, options, { ...check, paid: cost === 'paid' });
        return { ...tested, ms: result.ms + tested.ms, text: `${found}${result.text} ${tested.text}` };
    }
    const started = clock();
    if (target.kind !== 'main' && (cost === 'plan' || cost === 'free')) return testCompletion(entry, options, check);
    let source;
    if (target.kind === 'main') {
        source = String(ctx().chatCompletionSettings?.chat_completion_source || '');
        if (!source) return { ok: true, ms: 0, text: 'The Main API is your chat connection. Nothing to ask here.' };
        // B72: the Main API on a plan or free source sends the plan routes' one-token request to the same source and model,
        // so a used-up quota shows; its model list answered Healthy while NanoGPT refused every completion for the week.
        const main = mainTestPlan();
        if (main) return testCompletion(entry, main, check);
    } else source = target.api || target.source || ROUTES[entry.route]?.source || '';
    if (knownFloor) return testCompletion(entry, options, { ...check, paid: cost === 'paid' });
    const up = (await probeStatus({ chat_completion_source: source }, { timeoutMs: probeMs, clock })).ok;
    const ms = clock() - started;
    return up ? { ok: true, ms, text: `Answered in ${took(ms)}. Healthy.` } : { ok: false, ms, text: `No answer in ${took(ms)}. Unhealthy.` };
}

const pullLine = model => `On the desktop, run: ollama pull ${model}`;

/** Download a missing model through SillyTavern's Ollama route, then Test again. One request per tap. */
async function download(jobId, index, entry, result, ui, redraw) {
    const key = `${jobId}:${index}`;
    if (ui.busy.has(key)) return;
    ui.busy.add(key);
    ui.results.set(key, { ...result, downloading: Date.now() });
    redraw();
    const pulled = await downloadOllamaModel(result.url, result.missing);
    if (pulled.ok) {
        const again = await testRoute(entry).catch(error => ({ ok: false, ms: 0, text: `Test failed: ${wholeSentences(String(error?.message || error), 300)}` }));
        noteRouteTested(entry, again.ok);
        ui.results.set(key, { ...again, text: `Downloaded ${result.missing}. Tested again: ${again.text}` });
    } else if (pulled.missing) {
        ui.results.set(key, { ok: false, ms: 0, text: `This SillyTavern has no model download route (TauriTavern 2.5.0 and later have one). ${pullLine(result.missing)}` });
    } else {
        ui.results.set(key, { ok: false, ms: 0, text: `The desktop could not download ${result.missing} (${pulled.message}). ${pullLine(result.missing)}` });
    }
    ui.busy.delete(key);
    ui.focus = `${jobId}:${index}:test`;
    redraw();
}

function resultView(jobId, index, entry, result, ui, redraw) {
    if (!result) return null;
    const key = `${jobId}:${index}`;
    if (result.downloading) {
        const seconds = h('span', { class: 'ri-job-elapsed' }, '0 s');
        const tick = setInterval(() => {
            if (!seconds.isConnected) { clearInterval(tick); return; }
            seconds.textContent = `${Math.round((Date.now() - result.downloading) / 1000)} s`;
        }, 1000);
        return h('div', { class: 'ri-job-result', role: 'status', 'data-ok': 'false', 'data-downloading': 'true' },
            `Downloading ${result.missing} on the desktop; a large model takes several minutes, so keep this page open. Waited `, seconds, '.');
    }
    const pull = result.missing && !ui.busy.has(key) ? h('button', { type: 'button', class: 'ri-btn ri-job-download', 'aria-label': `Download ${result.missing} to the desktop`,
        onclick: () => download(jobId, index, entry, result, ui, redraw) }, `Download ${result.missing}`) : null;
    return h('div', { class: `ri-job-result${result.ok ? '' : ' ri-spend-down'}`, role: 'status', 'data-ok': String(result.ok), ...(result.kind ? { 'data-kind': result.kind } : {}) },
        h('span', {}, result.text), pull);
}

function routeRow(jobId, chain, index, ui, redraw, followed) {
    const entry = chain[index];
    const label = entryLabel(entry);
    const cost = entryCost(entry);
    const key = `${jobId}:${index}`;
    const result = ui.results.get(key);
    const move = delta => {
        const next = chain.map(item => ({ ...item }));
        [next[index], next[index + delta]] = [next[index + delta], next[index]];
        setJobChain(jobId, next);
        ui.focus = `${jobId}:${index + delta}:${delta < 0 ? 'up' : 'down'}`;
        ui.results.clear();
        ui.messages.delete(jobId);
        redraw();
    };
    const mover = (name, delta, off) => h('button', { type: 'button', class: 'ri-btn ri-btn-ghost ri-job-move', 'data-move': name, 'aria-label': `Move ${label} ${name} in ${JOBS[jobId].label}`, disabled: off, onclick: () => move(delta) }, name === 'up' ? 'Up' : 'Down');
    const test = h('button', { type: 'button', class: 'ri-btn ri-btn-ghost ri-job-test', 'aria-label': `Test ${label} for ${JOBS[jobId].label}`, disabled: ui.busy.has(key), onclick: async () => {
        if (ui.busy.has(key)) return;
        ui.busy.add(key);
        redraw();
        const outcome = await testRoute(entry).catch(error => ({ ok: false, ms: 0, text: `Test failed: ${wholeSentences(String(error?.message || error), 300)}` }));
        noteRouteTested(entry, outcome.ok);
        ui.busy.delete(key);
        ui.results.set(key, outcome);
        ui.focus = `${jobId}:${index}:test`;
        redraw();
    } }, ui.busy.has(key) ? 'Testing' : 'Test');
    const remove = h('button', { type: 'button', class: 'ri-btn ri-btn-ghost ri-job-remove', 'aria-label': `Remove ${label} from ${JOBS[jobId].label}`, disabled: ui.busy.has(key), onclick: () => {
        const done = removeRouteFromChain(jobId, index);
        ui.results.clear();
        if (!done.ok) ui.messages.set(jobId, done.problem);
        else ui.messages.set(jobId, `Removed ${label}.`);
        ui.focus = done.ok ? `${jobId}:${Math.min(index, done.chain.length - 1)}:remove` : `${jobId}:${index}:remove`;
        redraw();
    } }, 'Remove');
    const target = (() => { try { return resolveRoute(entry); } catch { return null; } })();
    const floor = effortFloorFor(routeEffortKey(entry, target));
    const health = routeHealth()[target?.profileId ? `${entry.route}:${target.profileId}` : entry.route];
    // B70: the same time the Spend page shows, read from one place.
    const downUntil = routeDownUntil(entry.profileId ? `override:${entry.profileId}` : entry.route);
    // B71: a desktop row names the Ollama found on this computer (or why the look failed) before any Test. B72: while
    // Test waits for TauriTavern's trust window, the row says so.
    const testing = ui.busy.has(key);
    const localLine = (!result || testing) && entry.route === 'desktop' && !entry.profileId ? localDesktopLine(target, { testing }) : '';
    return h('li', { class: 'ri-job-route', 'data-route': entry.route, 'data-index': String(index), ...(entry.profileId ? { 'data-profile': entry.profileId } : {}) },
        h('div', { class: 'ri-job-route-head' }, h('span', { class: 'ri-job-n' }, `${index + 1}.`), h('span', { class: 'ri-spend-route' }, label),
            h('span', { class: 'ri-spend-kind', 'data-cost': cost }, COST_WORDS[cost] || cost)),
        entry.model ? h('div', { class: 'ri-spend-fact ri-job-model' }, entry.model) : null,
        downUntil ? h('div', { class: 'ri-spend-chip ri-spend-down' }, `Skipped until ${untilText(downUntil)}`) : null,
        downUntil && health?.diagnosis ? h('div', { class: 'ri-job-diag ri-spend-down' }, health.diagnosis) : null,
        floor ? h('p', { class: 'ri-help ri-job-effort' }, floorText(floor)) : null,
        h('div', { class: 'ri-job-actions' }, ...(followed ? [test] : [mover('up', -1, index === 0), mover('down', 1, index === chain.length - 1), test, remove])),
        localLine ? h('p', { class: `ri-help ri-job-local${target ? '' : ' ri-spend-down'}`, 'data-local': target ? 'found' : 'missing' }, localLine) : null,
        resultView(jobId, index, entry, result, ui, redraw));
}

// The Add a route control: a native select (a sheet on her phone), then the model with the recommended one filled in and
// the route's own list as suggestions, then Add.
function addBox(jobId, ui, redraw) {
    const options = addableRoutes(jobId);
    const pick = ui.adding.get(jobId);
    const chosen = pick && options.find(item => item.key === pick.key);
    const select = h('select', { class: 'ri-input ri-job-add-route', 'aria-label': `Add a route to ${JOBS[jobId].label}`, disabled: !options.length },
        h('option', { value: '' }, options.length ? 'Add a route' : 'Every route is in this chain'),
        options.map(item => h('option', { value: item.key, selected: chosen?.key === item.key }, item.label)));
    select.addEventListener('change', () => {
        const option = options.find(item => item.key === select.value);
        if (!option) ui.adding.delete(jobId);
        else ui.adding.set(jobId, { key: option.key, model: MODEL_ROUTES.includes(option.route) ? recommendedModel(jobId, option.route) : '' });
        ui.messages.delete(jobId);
        ui.focus = `${jobId}:add:${option && MODEL_ROUTES.includes(option.route) ? 'model' : 'go'}`;
        redraw();
    });
    const parts = [h('label', { class: 'ri-job-add-field' }, h('span', { class: 'ri-job-add-name' }, 'Add a route'), select)];
    if (chosen) {
        if (MODEL_ROUTES.includes(chosen.route)) {
            const listId = `ri-job-models-${jobId}`;
            const list = h('datalist', { id: listId }, (ui.models.get(chosen.key) || []).map(id => h('option', { value: id })));
            const model = h('input', { type: 'text', class: 'ri-input ri-job-add-model', list: listId, value: pick.model, autocomplete: 'off', spellcheck: 'false',
                'aria-label': `Model for ${chosen.label}`, oninput: () => { pick.model = model.value; } });
            const listed = ui.models.get(chosen.key);
            const note = h('p', { class: 'ri-help ri-job-add-note' }, listed === undefined ? 'Asking the route for its models.'
                : listed.length ? `${listed.length} ${listed.length === 1 ? 'model' : 'models'} listed by this route. The recommended one is filled in.`
                    : 'This route gave no list on this device. The recommended model is filled in; type another to change it.');
            if (listed === undefined && !ui.listing.has(chosen.key)) {
                ui.listing.add(chosen.key);
                listRouteModels(chosen).catch(() => []).then(ids => {
                    ui.listing.delete(chosen.key);
                    ui.models.set(chosen.key, ids);
                    // Fill the open field in place, so typing in it is not interrupted.
                    if (!list.isConnected) return;
                    list.replaceChildren(...ids.map(id => h('option', { value: id })));
                    note.textContent = ids.length ? `${ids.length} ${ids.length === 1 ? 'model' : 'models'} listed by this route. The recommended one is filled in.`
                        : 'This route gave no list on this device. The recommended model is filled in; type another to change it.';
                });
            }
            parts.push(h('label', { class: 'ri-job-add-field' }, h('span', { class: 'ri-job-add-name' }, 'Model'), model), list, note);
        } else if (chosen.profileId) parts.push(hint('A saved profile uses its own model.'));
        else if (chosen.route === 'main') parts.push(hint('The Main API uses your chat connection and its model.'));
        const add = h('button', { type: 'button', class: 'ri-btn ri-job-add-go', 'aria-label': `Add ${chosen.label} to ${JOBS[jobId].label}`, onclick: () => {
            const done = addRouteToChain(jobId, chosen, pick.model);
            if (done.ok) {
                ui.adding.delete(jobId);
                ui.results.clear();
                ui.messages.set(jobId, `Added ${chosen.label} as route ${done.chain.length}.`);
                ui.focus = `${jobId}:${done.chain.length - 1}:test`;
            } else {
                ui.messages.set(jobId, done.problem);
                ui.focus = `${jobId}:add:go`;
            }
            redraw();
        } }, 'Add');
        const cancel = h('button', { type: 'button', class: 'ri-btn ri-btn-ghost ri-job-add-cancel', onclick: () => {
            ui.adding.delete(jobId);
            ui.messages.delete(jobId);
            ui.focus = `${jobId}:add:route`;
            redraw();
        } }, 'Cancel');
        parts.push(h('div', { class: 'ri-job-actions' }, add, cancel));
    }
    return h('div', { class: 'ri-job-add' }, ...parts);
}

/** B66: the job's last successful run on this device, with its time, route and chat (src/route-log.js). */
export function lastRunText(jobId, now = Date.now()) {
    const last = lastAnswer(jobId);
    if (!last) return 'No successful run on this device yet.';
    const chat = last.chatId ? `, chat ${last.chatId.length > 40 ? `${last.chatId.slice(0, 39)}…` : last.chatId}` : '';
    return `Last answered ${whenText(last.at, now)} on ${routeName(last.route, last.profileId)}${last.model ? ` (${last.model})` : ''}${chat}.`;
}
const lastRunView = jobId => h('p', { class: 'ri-help ri-job-last', 'data-last-job': jobId }, lastRunText(jobId));

/**
 * The warnings a job's card shows, read from its chain as it is now, so a Remove, Add, move or Reset that changes the
 * chain changes them. paidAhead: a paid route before a free, local or plan one; the Main API, always the last resort,
 * does not count as the later route (on a NanoGPT chat it reads as a plan, which made the recommended order warn, B66).
 * The recommended order never warns. allPaid: every route is paid.
 */
export function chainWarnings(jobId) {
    const chain = chainFor(jobId);
    const followed = followedJob(jobId);
    const costs = chain.map(entryCost);
    const recommended = sameChain(chain, recommendedFor(jobId));
    const paidAhead = !followed && !recommended && costs.some((cost, i) => cost === 'paid'
        && chain.slice(i + 1).some((later, j) => later.route !== 'main' && ['free', 'local', 'plan'].includes(costs[i + 1 + j])));
    return { paidAhead, allPaid: !followed && costs.every(cost => cost === 'paid') };
}

/** B67: the line under a job's busy choice, for the choice it has now. */
export function busyHint(jobId, choice = jobBusyChoice(jobId)) {
    if (choice === 'next') return jobId === 'judgment' ? 'Recommended: a judgment call has a 1 s limit, so it uses the next route at once.' : 'It uses the next route at once. A job with only one route still waits.';
    return jobId === 'judgment' ? 'It waits for the desktop until its 1 s limit runs out.' : 'Recommended: it waits its turn on that connection. Time in line never counts toward its time limit.';
}

// B67: per job, what happens when its connection is busy with another request: wait in its queue, or use the next route.
function busyField(jobId) {
    const choice = jobBusyChoice(jobId);
    const note = h('p', { class: 'ri-help ri-job-busy-note' }, busyHint(jobId, choice));
    const select = h('select', { class: 'ri-input ri-job-busy', 'aria-label': `${JOBS[jobId].label}: when the connection is busy` },
        h('option', { value: 'wait', selected: choice === 'wait' }, 'Wait in its queue'),
        h('option', { value: 'next', selected: choice === 'next' }, 'Use the next route'));
    select.addEventListener('change', () => {
        setJobBusyChoice(jobId, select.value);
        note.textContent = busyHint(jobId, select.value);
    });
    return h('div', { class: 'ri-job-busy-box' }, h('label', { class: 'ri-job-add-field' }, h('span', { class: 'ri-job-add-name' }, 'When the connection is busy'), select), note);
}

/**
 * B67: the connections the jobs use on this device, each with how many requests it takes at once. One is recommended: a
 * desktop model server answers one request at a time, and a free tier refuses a burst.
 */
export function connectionsInUse() {
    const keys = new Map([[mainConnectionKey(), new Set(['Main API'])]]);
    for (const jobId of Object.keys(JOBS)) {
        for (const entry of chainFor(jobId)) {
            let target = null;
            try { target = resolveRoute(entry); } catch { /* not set up here */ }
            const key = connectionKey(entry, target);
            if (!key) continue;
            if (!keys.has(key)) keys.set(key, new Set());
            keys.get(key).add(entryLabel(entry));
        }
    }
    // Routes that reach the same server share its line, so the row names each of them.
    return [...keys].map(([key, routes]) => ({ key, route: [...routes].join(', '), name: connectionName(key), limit: connectionLimit(key) }));
}

export function connectionsSection() {
    const rows = connectionsInUse().map(item => {
        const select = h('select', { class: 'ri-input ri-conn-limit', 'aria-label': `Requests at once on ${item.name}` },
            [1, 2, 3, 4].map(n => h('option', { value: String(n), selected: item.limit === n }, n === 1 ? '1 (recommended)' : String(n))));
        select.addEventListener('change', () => setConnectionLimit(item.key, Number(select.value)));
        return h('li', { class: 'ri-conn', 'data-connection': item.key },
            h('div', { class: 'ri-job-route-head' }, h('span', { class: 'ri-spend-route' }, item.route)),
            h('div', { class: 'ri-spend-fact' }, item.name),
            h('label', { class: 'ri-job-add-field' }, h('span', { class: 'ri-job-add-name' }, 'Requests at once'), select));
    });
    return h('div', { class: 'ri-conns' }, h('h4', { class: 'ri-spend-head' }, 'Connections and their queues'),
        hint(['Each connection sends one request at a time and keeps the rest in line: your chat reply first, then tapped actions, judgment calls, capture, then the longer jobs.',
            howItWorks('A desktop model server answers one request at a time, so a second request only waits there, and a free tier can refuse a burst with a rate limit. Raise the number only for a connection that serves several requests at once. When a provider says how long to wait after a rate limit, the connection rests that long and sends again; with no wait stated it rests 30 s, then 60 s, and a third rate limit in a row skips the route for 10 minutes.')]),
        h('ul', { class: 'ri-conn-list' }, rows));
}

function jobCard(jobId, ui, redraw) {
    const job = JOBS[jobId];
    const chain = chainFor(jobId);
    const followed = followedJob(jobId);
    const own = !followed && !!savedChain(jobId);
    const { paidAhead, allPaid } = chainWarnings(jobId);
    const leader = job.chain ? JOBS[job.chain]?.label || job.chain : '';
    const reset = h('button', { type: 'button', class: 'ri-btn ri-btn-ghost ri-job-reset', 'aria-label': `Reset ${job.label} to the recommended routes`, onclick: () => {
        setJobChain(jobId, null);
        ui.results.clear();
        ui.adding.delete(jobId);
        ui.messages.delete(jobId);
        ui.focus = `${jobId}:0:reset`;
        redraw();
    } }, 'Reset to recommended');
    const takeOwn = followed ? h('button', { type: 'button', class: 'ri-btn ri-btn-ghost ri-job-own', 'aria-label': `Edit routes for ${job.label}`, onclick: () => {
        useOwnChain(jobId);
        ui.results.clear();
        ui.messages.set(jobId, `${job.label} now has a separate list, copied from ${leader}. Changes here leave ${leader} as it is.`);
        ui.focus = `${jobId}:add:route`;
        redraw();
    } }, 'Edit routes') : null;
    const line = followed ? `Uses the same routes as ${JOBS[followed]?.label || followed}. Change them there, or tap Edit routes to give this job a separate list.`
        : own && job.chain ? `A separate list. Reset goes back to the ${leader} routes.`
            : own && !sameChain(chain, recommendedFor(jobId)) ? 'Your order. Reset restores the recommended routes.' : 'Recommended order.';
    const message = ui.messages.get(jobId);
    return h('li', { class: 'ri-job', 'data-job': jobId },
        h('div', { class: 'ri-job-head' }, h('span', { class: 'ri-spend-route' }, job.label), h('span', { class: 'ri-spend-kind' }, TIER_NOTES[job.tier] || '')),
        JOB_NOTES[jobId] ? h('p', { class: 'ri-help ri-job-what' }, JOB_NOTES[jobId]) : null,
        h('p', { class: `ri-help ri-job-order${followed ? ' ri-job-follows' : ''}` }, line),
        lastRunView(jobId),
        busyField(jobId),
        h('ol', { class: 'ri-job-chain', 'aria-label': `Routes for ${job.label}, tried in order` }, chain.map((_, index) => routeRow(jobId, chain, index, ui, redraw, followed))),
        paidAhead ? h('p', { class: 'ri-help ri-job-warn' }, 'A paid route comes before a free one. Paid calls count toward your monthly ceiling.') : null,
        allPaid ? h('p', { class: 'ri-help ri-job-warn ri-job-allpaid' }, 'Every route here is paid; jobs wait at the ceiling.') : null,
        message ? h('p', { class: 'ri-help ri-job-msg', role: 'status' }, message) : null,
        followed ? takeOwn : addBox(jobId, ui, redraw),
        // B71: Reset shows only when it would change something: an order other than the recommended one, or a job's own
        // copy of the chain it would follow again.
        own && (job.chain || !sameChain(chain, recommendedFor(jobId))) ? reset : null);
}

/** The jobs list. It reads JOBS each time it draws, so a job added in src/routing.js appears with no change here. */
export function jobsSection() {
    const ui = { results: new Map(), busy: new Set(), focus: '', adding: new Map(), models: new Map(), listing: new Set(), messages: new Map() };
    const list = h('ul', { class: 'ri-job-list', id: 'ri-job-list' });
    // B67: the connections the chains use, drawn again with the jobs, so an added or removed route shows its connection.
    const conns = h('div', { class: 'ri-conns-wrap' });
    const redraw = () => {
        list.replaceChildren(...Object.keys(JOBS).map(id => jobCard(id, ui, redraw)));
        conns.replaceChildren(connectionsSection());
        if (!ui.focus) return;
        const [job, index, what] = ui.focus.split(':');
        ui.focus = '';
        const card = list.querySelector(`[data-job="${job}"]`);
        if (index === 'add') {
            const pick = { model: '.ri-job-add-model', go: '.ri-job-add-go', route: '.ri-job-add-route' }[what];
            (card?.querySelector(pick) || card?.querySelector('.ri-job-add-route') || card?.querySelector('.ri-job-test'))?.focus?.();
            return;
        }
        const row = card?.querySelector(`[data-index="${index}"]`);
        const pick = what === 'reset' ? card?.querySelector('.ri-job-reset') || row?.querySelector('.ri-job-test')
            : what === 'test' ? row?.querySelector('.ri-job-test')
                : what === 'remove' ? row?.querySelector('.ri-job-remove') || card?.querySelector('.ri-job-add-route')
                    : [...(row?.querySelectorAll('.ri-job-move') || [])].find(b => b.dataset.move === what && !b.disabled) || row?.querySelector('.ri-job-test');
        pick?.focus?.();
    };
    redraw();
    // A job that answers while the page is open updates its last-run line in place, so nothing moves under her thumb.
    const stop = onRouteLog(() => {
        if (!list.isConnected) { stop(); return; }
        for (const node of list.querySelectorAll('.ri-job-last')) node.textContent = lastRunText(node.dataset.lastJob);
        for (const row of list.querySelectorAll('.ri-job-route')) {
            const job = row.closest('[data-job]')?.dataset.job;
            if (!job || ui.busy.has(`${job}:${row.dataset.index}`)) continue;
            const entry = chainFor(job)[Number(row.dataset.index)];
            if (!entry) continue;
            const line = row.querySelector('.ri-job-effort');
            const floor = effortFloorFor(routeEffortKey(entry, resolveRoute(entry)));
            if (!floor) line?.remove();
            else if (line) line.textContent = floorText(floor);
            else row.querySelector('.ri-job-actions')?.before(h('p', { class: 'ri-help ri-job-effort' }, floorText(floor)));
        }
    });
    // B71: on a desktop host the page looks for Ollama on this computer as it opens (at most every 10 minutes, as jobs
    // do), and each finished look updates the desktop rows in place.
    const stopLocal = onLocalOllama(() => {
        if (!list.isConnected) { stopLocal(); return; }
        for (const row of list.querySelectorAll('.ri-job-route[data-route="desktop"]:not([data-profile])')) {
            const index = Number(row.dataset.index), job = row.closest('[data-job]')?.dataset.job;
            if (!job || ui.results.has(`${job}:${index}`)) continue;
            let target = null;
            try { target = resolveRoute(chainFor(job)[index] || { route: 'desktop' }); } catch { /* no host */ }
            const text = localDesktopLine(target);
            const old = row.querySelector('.ri-job-local');
            if (!text) { old?.remove(); continue; }
            const line = h('p', { class: `ri-help ri-job-local${target ? '' : ' ri-spend-down'}`, 'data-local': target ? 'found' : 'missing' }, text);
            if (old) old.replaceWith(line); else row.querySelector('.ri-job-actions')?.after(line);
        }
    });
    if (desktopHost()) detectLocalOllama().catch(() => {});
    return h('div', { class: 'ri-jobs' }, h('h4', { class: 'ri-spend-head' }, 'Jobs and their routes'),
        hint(['Jobs try free and local routes first, then paid routes within your monthly ceiling. A test can count toward your ceiling when it checks a saved reasoning setting on a paid route.', howItWorks('A job moves to its next route when one does not answer, and a fallback shows in the bar. The ceiling is US$5 unless you changed it. On the desktop route, Test also checks that the job\'s model is on the desktop and offers to download it. On a plan or free route, Test sends a one-token request to check quota and reasoning. It may send again if the model refuses the reasoning setting. If a paid route has a saved reasoning setting, Test sends a one-token request to check it again. A paid test may count toward your monthly ceiling.')]),
        list, conns);
}
