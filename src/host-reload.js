// The host calls these through the hooks in manifest.json (SillyTavern and TauriTavern, Manage extensions).
// The page still runs the code it loaded, so each one reloads it and the change takes effect at once.
import { on } from './st.js';

let pending = false;
function reload(ms) {
    if (pending) return;
    pending = true;
    setTimeout(() => location.reload(), ms);
}

/** After an update: the new files are already on disk when the host calls the hook. */
export function reloadAfterUpdate() { reload(1000); }

/** After turning the extension on or off: the host saves the switch after the hook returns, so the reload waits for that save. */
export function reloadAfterSwitch() {
    on('SETTINGS_UPDATED', () => reload(300));
    setTimeout(() => reload(0), 5000);
}
