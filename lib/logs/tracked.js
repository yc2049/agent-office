'use strict';
// Follows one transcript file: reads only its tail the first time, then only what was appended.

const fs = require('fs');
const { StringDecoder } = require('string_decoder');
const { AgentLog } = require('./transcript');

const TAIL_BYTES = 4 * 1024 * 1024; // first read: only the end of a big log

class Tracked {
  constructor(file, kind, sessionId, agentId, Log = AgentLog) {
    this.Log = Log;
    this.file = file;
    this.kind = kind; // 'session' | 'sub'
    this.sessionId = sessionId;
    this.agentId = agentId;
    this.key = kind === 'session' ? 's_' + sessionId : 'a_' + agentId;
    this.log = new Log();
    this.cut = false; // the start of a big log was skipped
    this.offset = -1;
    this.size = 0;
    this.mtime = 0;
    this.buf = '';
    this.decoder = new StringDecoder('utf8');
    this.meta = null;
    this.metaMtime = 0;
    this.hostTitle = '';
    this.seen = 0;
  }

  pump(st) {
    if (st.size === this.size && st.mtimeMs === this.mtime && this.offset >= 0) return false;
    let start = this.offset;
    let skipPartial = false;
    if (start < 0 || st.size < start) {
      // Start one byte early so a line that begins exactly at the cut is kept whole.
      start = Math.max(0, st.size - TAIL_BYTES - 1);
      skipPartial = start > 0;
      this.cut = skipPartial;
      this.log = new this.Log();
      this.buf = '';
      this.decoder = new StringDecoder('utf8');
    }
    this.size = st.size;
    this.mtime = st.mtimeMs;
    const len = st.size - start;
    if (len <= 0) { this.offset = st.size; return false; }
    const b = Buffer.allocUnsafe(len);
    let fd;
    try {
      fd = fs.openSync(this.file, 'r');
      const got = fs.readSync(fd, b, 0, len, start);
      this.offset = start + got;
      let text = this.buf + this.decoder.write(got === len ? b : b.subarray(0, got));
      if (skipPartial) {
        const nl = text.indexOf('\n');
        text = nl >= 0 ? text.slice(nl + 1) : '';
      }
      const lastNl = text.lastIndexOf('\n');
      this.buf = text.slice(lastNl + 1);
      let changed = false;
      if (lastNl >= 0) {
        for (const line of text.slice(0, lastNl).split('\n')) {
          if (this.log.feedLine(line)) changed = true;
        }
      }
      return changed;
    } catch {
      return false;
    } finally {
      if (fd !== undefined) try { fs.closeSync(fd); } catch {}
    }
  }
}

module.exports = { Tracked, TAIL_BYTES };
