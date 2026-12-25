'use strict';
// What you asked for in the chat, as far as the office shows it: a swarm, a mega swarm, zerging, or firing someone.

const NOT = "(?:don'?t|do not|dont|no|not|never|without|stop|quit|enough|what(?:'s| is| does| the \\w+ is)?|how (?:does|do|is))";
const NEGATED = new RegExp(`\\b${NOT}\\s+(?:[\\w']+\\s+){0,2}?(?:mega[\\s-]*)?(?:swarm|zerg)\\w*`, 'gi');
const STOP = /\b(?:stop|quit|enough|no more)\s+(?:\w+\s+){0,2}?(?:mega[\s-]*)?(?:swarm|zerg)/i;

// In a long message the word alone may be only talk ("add a swarm button"): there it has to be an order.
const TALK = 80;
const ORDER = /\b(?:swarm|zerg)(?:ing)?\s+(?:it|this|that|these|those|them|the|all|everything|my|our)\b|\b(?:use|start|launch|spawn|send|get|run|make|need|want|with|as|go)\s+(?:\w+\s+){0,2}?(?:mega[\s-]*)?(?:swarm|zerg)\b(?!\s+(?:button|mode|window|feature|animation|page|look|thing))/i;
const BUILDS = /\b(?:add|build|fix|change|remove|rename|design)\s+(?:\w+\s+){0,2}?(?:mega[\s-]*)?(?:swarm|zerg)(?:s|ing)?\b/gi;

// 'zerg', 'mega', 'swarm', 'stop' or ''. Only the start of a long text counts: further down it is a paste.
function orderIn(text) {
  const s = String(text || '').slice(0, 1500).replace(/[‘’]/g, "'");
  const t = s.replace(NEGATED, ' ').replace(BUILDS, ' ');
  if (s.length > TALK && !ORDER.test(t)) return STOP.test(s) ? 'stop' : '';
  if (/\bz[eu]rg(?:s|ed|ing|ling)?\b/i.test(t)) return 'zerg';
  if (/\bmega[\s-]*swarm/i.test(t)) return 'mega';
  if (/\bswarm(?:s|ed|ing)?\b/i.test(t)) return 'swarm';
  return STOP.test(s) ? 'stop' : '';
}

const saysFire = (text) => /\b(?:fire(?! up)|fires|fired|firing|sack|kill|kick|get rid of|let (?:him|her|it|them|\w+) go)\b/i.test(String(text || '').slice(0, 1500).replace(/\b(?:don'?t|do not|never)\s+(?:fire|sack|kill|kick)\b/gi, ' '));

module.exports = { orderIn, saysFire };
