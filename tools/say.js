'use strict';
// Plays a made-up chat into a running demo office, in Claude Code's or Codex's own log format.
//   node tools/say.js claude hire "zerg it" [helpers]      a new chat: you say this, it hires helpers
//   node tools/say.js claude fire "fire that agent" [n]    you say this, it stops its first n helpers still there
const fs = require('fs');
const os = require('os');
const path = require('path');
const { randomUUID, randomBytes } = require('crypto');

const JOBS = ['Menu buttons', 'Car wheels', 'Water waves', 'Palm trees', 'Street lights', 'Sound mix', 'Test drive', 'Check the bridge'];
const tmp = path.resolve(os.tmpdir()) + path.sep;

class Chat {
  constructor(root, tool) {
    if (!(path.resolve(root) + path.sep).startsWith(tmp)) throw new Error('Only for a demo office in the temp folder.');
    this.codex = tool === 'codex';
    this.id = this.codex ? '0199' + randomUUID().slice(4) : randomUUID();
    this.crew = [];
    if (this.codex) this.dir = path.join(root + '-codex', 'sessions', ...new Date().toISOString().slice(0, 10).split('-'));
    else this.dir = path.join(root, 'X--demo-chat');
    this.file = this.codex ? this.rollout(this.id) : path.join(this.dir, this.id + '.jsonl');
    fs.mkdirSync(this.codex ? this.dir : path.join(this.dir, this.id, 'subagents'), { recursive: true });
    if (this.codex) this.add(this.file, { type: 'session_meta', payload: { id: this.id, cwd: 'C:\\demo\\game' } });
  }
  rollout(id) { return path.join(this.dir, `rollout-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}-${id}.jsonl`); }
  add(file, o) { fs.appendFileSync(file, JSON.stringify({ timestamp: new Date().toISOString(), ...o }) + '\n'); }
  you(text, file = this.file, more = {}) {
    if (this.codex) this.add(file, { type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text }] } });
    else this.add(file, { type: 'user', cwd: 'C:\\demo\\game', message: { role: 'user', content: text }, ...more });
  }
  hire(text, n = 4) {
    this.you(text);
    for (let i = 0; i < n; i++) {
      const task = JOBS[i % JOBS.length], name = task.toLowerCase().replace(/ /g, '_') + (i < JOBS.length ? '' : '_' + i);
      const h = this.codex ? { id: '0199' + randomUUID().slice(4), target: name } : { id: 'a' + randomBytes(8).toString('hex') };
      h.target = h.target || h.id;
      h.file = this.codex ? this.rollout(h.id) : path.join(this.dir, this.id, 'subagents', `agent-${h.id}.jsonl`);
      if (this.codex) this.add(h.file, { type: 'session_meta', payload: { id: h.id, cwd: 'C:\\demo\\game', source: { subagent: { thread_spawn: { parent_thread_id: this.id, depth: 1, agent_path: '/root/' + name } } } } });
      else fs.writeFileSync(h.file.replace(/\.jsonl$/, '.meta.json'), JSON.stringify({ agentType: 'general-purpose', description: task, finished: false }));
      this.you('Do your part: ' + task, h.file, { isSidechain: true, agentId: h.id });
      this.crew.push(h);
    }
    return this;
  }
  fire(text, n = 1) {
    this.you(text);
    for (const h of this.crew.splice(0, n)) {
      const id = 'call_' + randomBytes(6).toString('hex');
      if (this.codex) {
        this.add(this.file, { type: 'response_item', payload: { type: 'function_call', name: 'stop_agent', arguments: JSON.stringify({ target: h.target }), call_id: id } });
        this.add(this.file, { type: 'response_item', payload: { type: 'function_call_output', call_id: id, output: '' } });
      } else {
        this.add(this.file, { type: 'assistant', message: { content: [{ type: 'tool_use', id, name: 'TaskStop', input: { task_id: h.id } }] } });
        this.add(this.file, { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: JSON.stringify({ message: `Successfully stopped task: ${h.id}`, task_id: h.id, task_type: 'local_agent' }) }] } });
      }
    }
    return this;
  }
}
module.exports = { Chat };

if (require.main === module) {
  const [tool, what, text, n] = process.argv.slice(2), root = path.join(os.tmpdir(), 'agent-office2-demo'), memo = path.join(root, 'say-' + tool + '.json');
  if (!/^(claude|codex)$/.test(tool) || !/^(hire|fire)$/.test(what) || !text) { console.log('node tools/say.js claude|codex hire|fire "what you say" [how many]'); process.exit(1); }
  let c;
  if (what === 'hire') c = new Chat(root, tool);
  else c = Object.assign(Object.create(Chat.prototype), JSON.parse(fs.readFileSync(memo, 'utf8')));
  c[what](text, n ? Number(n) : undefined);
  fs.writeFileSync(memo, JSON.stringify(c));
}
