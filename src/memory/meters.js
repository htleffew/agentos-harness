// B76: the eight meters every tracked character carries, from 0 to 10, in this order. Her list of 1 December ("Happy,
// Angry, Sad, Scared, Energy, Pain, Arousal, Intoxication"); the meanings and the two groups are the lead's wording in
// docs/ux-overhaul/tickets/B76.md. They replace the four axes of decision 12 of docs/v10-vexa-decision-log.md
// (tenderness, fury, dread, yearning), which that log called candidate dimensions and never finished.
//
// Old chats: a stored fury reads as Angry and a stored dread as Scared, since the meaning holds. Tenderness and yearning
// have no new meter; their values stay in the record history and leave the live meters.

export const METERS = Object.freeze([
    { id: 'happy', label: 'Happy', group: 'Feelings', meaning: 'how glad, content or delighted they feel' },
    { id: 'angry', label: 'Angry', group: 'Feelings', meaning: 'how irritated, resentful or furious they feel' },
    { id: 'sad', label: 'Sad', group: 'Feelings', meaning: 'how low, hurt or grieving they feel' },
    { id: 'scared', label: 'Scared', group: 'Feelings', meaning: 'how worried, anxious or afraid they feel' },
    { id: 'energy', label: 'Energy', group: 'Body', meaning: 'how rested and alert they are (0 drained, 10 full of energy)' },
    { id: 'pain', label: 'Pain', group: 'Body', meaning: 'how much physical pain they are in' },
    { id: 'arousal', label: 'Arousal', group: 'Body', meaning: 'how sexually aroused they are' },
    { id: 'intoxication', label: 'Intoxication', group: 'Body', meaning: 'how drunk or high they are' },
].map(Object.freeze));

/** The meter ids in order: happy, angry, sad, scared, energy, pain, arousal, intoxication. */
export const AXES = Object.freeze(METERS.map(m => m.id));
export const METER_GROUPS = Object.freeze(['Feelings', 'Body']);
export const meterLabel = id => METERS.find(m => m.id === id)?.label || '';

/** The old axis each meter carries over from, where the meaning holds. */
export const CARRIED_FROM = Object.freeze({ angry: 'fury', scared: 'dread' });

/** "happy: how glad, content or delighted they feel; ..." for the capture instructions. */
export const meterMeanings = () => METERS.map(m => `${m.id}: ${m.meaning}`).join('; ');

const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);

/** A meter's cell from a stored set of axes: its own value, else the old axis it carries over from, else undefined. */
export function axisCell(axes, id) {
    if (!isObject(axes)) return undefined;
    if (Object.hasOwn(axes, id) && axes[id] !== null && axes[id] !== undefined && axes[id] !== '') return axes[id];
    const old = CARRIED_FROM[id];
    return old && Object.hasOwn(axes, old) ? axes[old] : undefined;
}

/** A stored set of axes as live meters: the eight in order, fury and dread carried over, tenderness and yearning left out. */
export function liveAxes(axes) {
    if (!isObject(axes)) return axes;
    const out = {};
    for (const id of AXES) { const cell = axisCell(axes, id); if (cell !== undefined) out[id] = cell; }
    return out;
}
