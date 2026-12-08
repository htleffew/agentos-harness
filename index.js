// Roleplay Instructions: random instructions for roleplay chats, saved as ordinary lorebooks.
import { init } from './src/engine.js';
import { mount } from './src/ui/panel.js';
import { mountQuickActions } from './src/ui/quick-actions.js';
import { mountReplyProgress } from './src/ui/reply-progress.js';
import { startExcludedBadges } from './src/ui/chat-excluded.js';
import { registerMemorySlashCommands } from './src/ui/slash-commands.js';
import { refreshUnderRepliesSoon } from './src/ui/sent.js';
import { applyPronouns, settings } from './src/store.js';
import { isChatOpen, on, LOG } from './src/st.js';
import { startPerfRecorder } from './src/perf.js';
export { reloadAfterUpdate, reloadAfterSwitch } from './src/host-reload.js';
import { startDesktopQueue } from './src/memory/queue.js';
import { startMemory } from './src/memory/import.js';
import { startChapters } from './src/chapters.js';
import { startCatchUp } from './src/memory/catchup.js';
import { installGeneratedBookGuard } from './src/memory/story-world-book.js';
import { startRecall } from './src/recall.js';
import { startTrackerBook } from './src/tracker-book.js';
import './src/ui/tracker-book.js';
import { startInject } from './src/memory/inject.js';
import { startBehaviorBooks } from './src/memory/event-seeds.js';
import './src/ui/connections-spend.js';
import { loadShipped, readBankBook } from './src/banks.js';
import './src/ui/touch-layout.js';
import { startDice } from './src/dice-judge.js';
import { startMusic } from './src/music.js';
import './src/ui/music.js';
import './src/ui/stat-sheet.js';
import './src/ui/setup-wizard.js';
import './src/voice/ui.js';
import { startLegacyRetirement } from './src/legacy-retire.js';
import './src/image/desk-client.js';
import './src/image/backdrop.js';
import './src/image/sheets-page.js';
import './src/image/scene-picture-page.js';

(function start() {
    try {
        settings();
        const missing = init();
        if (isChatOpen()) applyPronouns();
        mount(missing);
        mountReplyProgress();
        mountQuickActions();
        try { startExcludedBadges(); } catch (e) { console.warn(LOG, 'excluded badges did not start', e); }
        try { registerMemorySlashCommands(); } catch (e) { console.warn(LOG, 'memory slash commands did not start', e); }
        for (const name of ['CHARACTER_MESSAGE_RENDERED', 'USER_MESSAGE_RENDERED', 'MORE_MESSAGES_LOADED']) on(name, () => refreshUnderRepliesSoon(50));
        on('CHAT_CHANGED', () => refreshUnderRepliesSoon(300));
        try { startPerfRecorder({ address: () => (settings().enabled === false ? '' : settings().imageDesk?.address || '') }); } catch (e) { console.warn(LOG, 'freeze recorder did not start', e); }
        try { startDesktopQueue(); } catch (e) { console.warn(LOG, 'background queue did not start', e); }
        installGeneratedBookGuard().catch(e => console.warn(LOG, 'generated book guard did not start', e));
        // Option banks: the shipped lists, then her book when it exists. Rolls read both from memory.
        loadShipped().then(readBankBook).catch(e => console.warn(LOG, 'option banks did not load', e));
        try { startLegacyRetirement(); } catch (e) { console.warn(LOG, 'Legacy retirement did not start', e); }
        try { startMemory(); } catch (e) { console.warn(LOG, 'chat memory did not start', e); }
        try { startChapters(); } catch (e) { console.warn(LOG, 'chapters did not start', e); }
        startCatchUp().catch(e => console.warn(LOG, 'catch-up did not start', e));
        try { startTrackerBook(); } catch (e) { console.warn(LOG, 'tracker book did not start', e); }
        try { startRecall(); } catch (e) { console.warn(LOG, 'recall did not start', e); }
        startInject().catch(e => console.warn(LOG, 'request layout did not start', e));
        startBehaviorBooks().catch(e => console.warn(LOG, 'behavior books did not start', e));
        startDice().catch(e => console.warn(LOG, 'dice did not start', e));
try { startMusic(); } catch (e) { console.warn(LOG, 'music did not start', e); }
        console.log(LOG, 'loaded', missing.length ? `missing events: ${missing.join(', ')}` : '');
    } catch (e) {
        console.error(LOG, 'failed to start', e);
    }
})();
