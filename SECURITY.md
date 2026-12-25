# What this program can see and do

The office runs on your computer, as you, and talks to nobody else. The installer is the only part that uses the internet: it gets the office from GitHub, and Node.js from nodejs.org if you don't have it, checked against nodejs.org's own list of fingerprints.

**It reads**

- Claude Code's logs in `~/.claude/projects`, and Codex's in `~/.codex/sessions`. They hold your chats, the commands your agents ran and their screenshots, so the office shows those too.
- Claude Code's list of running chats in `~/.claude/sessions` (only the numbered `.json` files), when you fire a lead.
- What a chat's program has open, when you fire a Codex lead.

**It changes**

- `~/.claude/settings.json`, only while a Claude helper you fired hasn't stopped yet. It adds one hook that asks the office before every step, and then puts the file back as it was. After a crash the leftover hook is taken out the next time the office starts. Until then Claude Code finds nobody at that address, and carries on.
- Nothing else, except its own window's settings and a small log in your temp folder.

**It stops programs**, only when you press Fire and confirm. The process has to be identified first. For Claude Code that is its own record of the chat: the process number, that it is Claude Code, and when it started. Codex keeps no such record, so there it is the Codex program that has the chat's file open, and only if it has no other chat open. When in doubt, nothing is stopped.

**It starts programs**, only when you press *Start for real* and confirm. What you typed is never run as a command.

**Who can reach it.** It listens on `127.0.0.1`, so only this computer can. It answers only to its own address, and Fire and Swarm only to its own page, so a website you visit can't press the buttons.

**Don't run it on a computer that several people are logged in to at the same time.** There is no password. Any program on the same computer, also one of another user, can ask the office for what it shows and use Fire and Swarm.

## Reporting a problem

Please don't open a public issue for a security problem. Use *Security*, *Report a vulnerability* on this project's GitHub page.
