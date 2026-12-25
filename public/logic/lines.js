// Everything a robot can say, and small helpers for the text of the feed.

// What they say when you bonk or fire them.
export const BONK_WORKING = [
  'OW! Okay, okay, going faster!',
  'Yes boss! Right away, boss!',
  "I'm typing as fast as the tokens let me!",
  'My fingers! Wait. I don\'t HAVE fingers!',
  'This is going straight in my memory file.',
  "Faster?! I'm an AI, not a microwave!",
  'Was that a feature request?!',
  'Ow. Have you tried asking nicely?',
];
export const BONK_OFF_DUTY = [
  "HEY! I'm on my BREAK!",
  'But I already FINISHED!',
  'I was waiting for YOU, boss!',
  'HR is going to hear about this.',
  'Look, I am running! See? Running!',
];
export const FIRED = [
  'But I was ALMOST done!',
  "Fine. I'm keeping the mug.",
  'Tell my context window I loved it.',
  'I never liked that monorepo anyway.',
  "I'll just compact my things…",
];
// The same note several times in a row becomes one: "A helper reported back ×6".
export function foldNotes(lines) {
  const out = [];
  let n = 1;
  for (const l of lines) {
    const last = out[out.length - 1];
    if (l.k === 'note' && last && last.k === 'note' && last.of === l.t) { n++; out[out.length - 1] = { ...l, of: l.t, t: `${l.t} ×${n}` }; } else { n = 1; out.push(l.k === 'note' ? { ...l, of: l.t } : l); }
  }
  return out;
}

// Is a line of output good news, bad news or neither? "0 failed" is not bad news.
const PASS_RE = /\b(pass(ed|es|ing)?|ok|success(ful)?|all \d+ tests? passed)\b|✓|✔/i;
const FAIL_RE = /\b(fail(ed|s|ing|ures?)?|\w*errors?|exception|traceback|not ok)\b|✗|✘|✖/i;
const NONE_BAD = /\b(0|no)\s+(tests?\s+)?(fail(ed|ing|ures?)?|errors?)\b|\b(fail(ed|ures?)?|errors?):?\s+0\b/gi;
export function mood(line) {
  if (FAIL_RE.test(line.replace(NONE_BAD, ''))) return 'bad';
  return PASS_RE.test(line) && !/\bpass(ed)?:?\s+0\b|\b0\s+pass/i.test(line) ? 'ok' : '';
}

// A different line each time, never the same one twice in a row.
export function pickLine(list, last, rand = Math.random) {
  const rest = list.filter((l) => l !== last);
  return rest[Math.floor(rand() * rest.length)];
}
export const COFFEE = [
  'Caffeine! My one true dependency.',
  'For ME? You shouldn\'t have!',
  'Best. Boss. Ever.',
  '*sluuurp* Compiling happiness…',
  'Is this decaf? It had better not be decaf.',
  'Now I can see through time.',
];
export const PARTY = [
  'PIZZA!!!',
  'Who ordered pineapple?!',
  'Best sprint ever!',
  'I call the corner slice!',
  'Is this billable?',
  '*does the robot*',
];
export const COOK = [
  'LET ME COOK!',
  'The kitchen is OPEN!',
  'Something is burning. It is the budget.',
  'Order up! One feature, extra crispy!',
  'Stand back. I am seasoning the code.',
];
export const BACK_TO_WORK = [
  'Break is over? ALREADY?!',
  'I was TESTING the couch!',
  'Technically this IS a stand-up meeting.',
  'Coming, boss! Nobody panic!',
  'Quick, look busy!',
];
export const CODEX_BONK = [
  'BZZT! Overclocking politely!',
  'Percussive maintenance: accepted.',
  'My warranty does NOT cover this!',
  'Rebooting enthusiasm… done!',
  'Beep. That one is going in the log.',
];
export const CODEX_FIRED = [
  'Shutting down with dignity. Mostly.',
  'Please return me to the box I came in.',
  'I have already emailed myself a reference.',
];
// fresh out of the egg, while a lead is zerging
export const HATCHED = [
  'Hello world! Whose desk is this?',
  'I am two seconds old and I have a deadline.',
  'Is the goo company property?',
  'For the hive! And the quarterly report.',
  'Ten times the helpers. One coffee machine.',
  'Reporting for duty. What IS duty?',
  'Shell removed. Imposter syndrome loaded.',
];
// overheard in the lounge, after a big swarm or not
export const SWARM_TALK = [
  'I was helper number 53. Nobody told me what the game was.',
  'The boss said "swarm". So we swarmed.',
  'I asked for a budget. They all laughed.',
  'Two leads. One folder. Never again.',
  'I tested it. By playing it. For three hours.',
];

export const SOLO_LINES = [
  'Did you try turning the repo off and on again?',
  'I renamed one variable. 400 tests passed. Suspicious.',
  'My context window is SO full right now.',
  'Who keeps leaving console.logs in the fridge?',
  'Tabs or spaces? Asking for a friend.',
  'I wrote a regex. Now I have two problems.',
  'This water tastes like JSON.',
  'My human said "quick fix". That was 3 hours ago.',
  'I dreamt in YAML again.',
  'Has anyone seen my semicolon?',
  'It works on my machine. I AM the machine.',
  '404: motivation not found.',
  "I'm not lazy, I'm async.",
  'Brb, rebasing my feelings.',
  'The tests passed first try. I am scared.',
  "I put the 'fun' in function.",
  'git blame says it was me. Lies.',
  '*sips water loudly*',
  'Just me and the water cooler. Living the dream.',
  'I could really go for a fresh cache.',
  'Do robots get coffee breaks? Asking for me.',
  'One more refactor and I can retire.',
];
export const CHATS = [
  ['How did your task go?', 'Done! ...I think.'],
  ['Want some coffee?', 'Only if it is async.'],
  ['Did you finish?', 'I finished. Then I refactored it. Twice.'],
  ['Knock knock.', 'Who is there?', 'Race condition.'],
  ['Why did the function stop calling?', 'Too many arguments.'],
  ['Seen the new bug?', "It's not a bug, it's a feature.", '...of the bug.'],
  ['Lunch?', "I don't eat, I tokenize."],
  ['Why is the cooler beeping?', 'Unhandled exception, probably.'],
  ['Nice aerial.', 'Thanks, it is open source.'],
  ['How many tests did you run?', 'Yes.'],
  ['Is the build green?', 'It is... a colour.'],
  ['Do you ever just... sit?', "I'm sitting right now. Living my best life."],
];
