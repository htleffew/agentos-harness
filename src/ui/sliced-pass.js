/**
 * One pass of work done in short slices, so a long chat never holds a frame while its cards are drawn.
 *
 * `begin()` returns an iterator and each `next()` does one small piece. `request(delay)` asks for a pass: requests
 * that arrive before it starts make one pass at the earliest time asked for, a later time asked for meanwhile gets
 * its own pass afterwards, and a request while a pass runs starts it over. A slice works for `budget` ms, then
 * yields to the browser. `settle()` ends a running pass early when the caller has just done the whole job itself.
 */
export function slicedPass({ begin, budget = 8, now = () => performance.now(), later = (fn, ms) => setTimeout(fn, ms), drop = id => clearTimeout(id), fail = () => {} }) {
    let timer = null, due = 0, steps = null, again = null;
    const arm = at => { if (timer !== null) drop(timer); due = at; timer = later(run, Math.max(0, at - now())); };
    const finish = () => { steps = null; if (again !== null) { const at = again; again = null; arm(at); } };
    function run() {
        timer = null;
        const start = now();
        try {
            // A pass that starts now already answers every request that was due by now.
            if (!steps) { if (again !== null && again <= start) again = null; steps = begin(); }
            let done;
            do done = steps.next().done; while (!done && now() - start < budget);
            if (done) finish(); else arm(now());
        } catch (error) { steps = null; again = null; fail(error); }
    }
    return {
        request(delay = 0) {
            const at = now() + delay;
            if (steps) { steps.return?.(); steps = null; arm(at); }
            else if (timer === null || at < due) { if (timer !== null && due > at) again = Math.max(again ?? 0, due); arm(at); }
            else if (at > due) again = Math.max(again ?? 0, at);
        },
        // A pass that is in the middle of a piece right now cannot be ended from inside it, and finishes on its own.
        settle() { if (!steps) return; try { steps.return?.(); } catch { return; } if (timer !== null) drop(timer); timer = null; finish(); },
        get busy() { return timer !== null; },
    };
}
