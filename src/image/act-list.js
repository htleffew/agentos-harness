// IG12: the one act vocabulary. Every place that words a sex act reads from here, so the summary's act, each
// person's doing words and the adapters choose from one list and cannot drift apart (FM-27, FM-28).
//
// An act is a { name, words, adapters, geometry } block:
//   name      the act's short id, written in the receipt and the registry.
//   words     the strings that name the act in prose ("missionary", "in her mouth", "hand on his cock"). A doing
//             clause or a summary that carries any word belongs to that act, so a summary and a doing that name
//             different words are refused.
//   adapters  the anatomy adapters the act needs; the desk checks the loaded adapters against the act the words name.
//   geometry  how this act shows the contact, one short line for the shot call and the box captions.
//
// This mirrors bench/settings_registry.json. Krea crisp keeps the manual so you can consult it next to the code.

export const ACTS = {
  // Sex with a body part inside the other person. The penetration act's adapters cover every position under it.
  penetration: {
    words: [
      'having sex', 'intercourse', 'in her vagina', 'inside her', 'his penis inside', 'his cock inside',
      'notched against her entrance', 'between her thighs at her entrance', 'missionary', 'from behind',
      'anal', 'in his ass', 'his entrance', 'taking his cock', 'his hips', 'spooning', 'cowgirl',
      'doggy', 'her mouth on his penis',
    ],
    adapters: ['penetration'],
  },
  // A mouth on someone's genitals. The penetration control adapter stays off; the words carry the act.
  oral: {
    words: ['in her mouth', 'takes him into her mouth', 'her mouth on his', 'his mouth on her', 'cunnilingus', 'fellatio'],
    adapters: [],
  },
  // A hand on someone's genitals. FM-28's cause: the summary said sex, the doing said a hand, and the adapters split.
  handjob: {
    words: ['hand on his cock', 'hand on her', 'strokes his cock', 'strokes her', 'jerks him', 'her hand around his',
      'his hand on her', 'her hand on his cock', 'handjob'],
    adapters: [],
  },
  // No genitals meet. The act an adult shot carries before any specific contact is named.
  none: { words: [], adapters: [] },
};

/** The act a piece of prose names, by its words; the first act with a matching word, else 'none'. */
export function actOf(text = '') {
  const s = String(text ?? '').toLowerCase();
  for (const [name, act] of Object.entries(ACTS)) {
    if (act.words.some(w => s.includes(w.toLowerCase()))) return name;
  }
  return 'none';
}

/** The geometry lines for one act, the shot call's glossary and a box caption's appearance words. */
export function actGeometry(name) {
  const act = ACTS[name] || {};
  return Array.isArray(act.geometry) ? act.geometry : [];
}