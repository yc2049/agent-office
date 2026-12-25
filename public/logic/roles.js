// Who's who: lead (a session), helper (a subagent) or advisor (a second-opinion subagent),
// and the colours that go with each. Plain data, no three.js, so Node tests can check it.

export const ROLE = {
  lead: { label: 'LEAD', name: 'Lead', bg: '#FBE9BD', ink: '#6B4700', trim: '#F2BD3B', scale: 1.1 },
  helper: { label: 'HELPER', name: 'Helper', bg: '#E3E8EF', ink: '#3E4F66', trim: '#7D8FA6', scale: 0.8 },
  advisor: { label: 'ADVISOR', name: 'Advisor', bg: '#ECE4F5', ink: '#55367F', trim: '#8C6BB8', scale: 0.92 },
};

// agentType is a name someone chose for the agent, so a loose match is fine there. The title is
// often just the first line of the prompt, so it has to read as a request for advice.
const ADVISOR_TYPE = /\b(advis(e|er|ers|or|ors)|second[\s-]+opinion|consultant|reviewer[\s-]+of[\s-]+plans|sounding[\s-]+board)\b/i;
const ADVISOR_TITLE = /\bsecond[\s-]+opinion\b|\bsounding[\s-]+board\b|^\s*(advise|advisor|advice)\b/i;

// agent: { kind, model, agentType, title }. kind 'session' is a lead.
export function roleOf(agent) {
  if (!agent || agent.kind === 'session') return 'lead';
  if (/fable/i.test(agent.model || '')) return 'advisor';
  if (ADVISOR_TYPE.test(agent.agentType || '') || ADVISOR_TITLE.test(agent.title || '')) return 'advisor';
  return 'helper';
}

export const CAPS = {
  codex: { color: '#1F9C8B', name: 'teal' }, // every Codex helper, whatever its model
  sonnet: { color: '#3F6FB5', name: 'blue' },
  opus: { color: '#7A5BB5', name: 'purple' },
  haiku: { color: '#2E8B6E', name: 'green' },
  other: { color: '#7D8FA6', name: 'slate' },
};

// "Sonnet 5.5", "claude-opus-5-5", "haiku" → the cap a helper wears.
export function capOf(model) {
  const m = String(model || '').toLowerCase();
  if (/^(gpt|o\d|codex)/.test(m)) return CAPS.codex;
  for (const k of ['sonnet', 'opus', 'haiku']) if (m.includes(k)) return CAPS[k];
  return CAPS.other;
}
