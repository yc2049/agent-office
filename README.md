<p align="center"><img src="docs/banner.png" alt="Agent Office v2: small orange and dark robots in front of their desks. One gets hit with a foam hammer, one leaves with its things in a box." width="100%"></p>

<h3 align="center">I had six agents open and no idea which one was done.<br>So I put them in an office.</h3>

<p align="center">
  <a href="#install">Install</a> &nbsp;·&nbsp;
  <a href="#what-you-can-do">What you can do</a> &nbsp;·&nbsp;
  <a href="#fire-really-fires">Fire</a> &nbsp;·&nbsp;
  <a href="#questions">Questions</a> &nbsp;·&nbsp;
  <a href="docs/guide.md">Guide</a>
</p>

<p align="center"><img src="docs/office.gif" alt="An agent gets hit with a foam hammer three times, is fired, packs a box and walks out" width="100%"></p>

Every Claude Code or Codex chat gets a robot at a desk, and its subagents sit next to it. You can look over their shoulders while they work. When one is done it goes and sits on the couch, and when its tests fail it gets rained on.

It only reads the logs those tools already keep on your computer, so watching costs no tokens and nothing is sent anywhere.

## Install

No administrator rights needed. If you don't have [Node.js](https://nodejs.org) 20 or newer, the installer gets a copy just for the office.

**Windows** (in PowerShell)

```powershell
irm https://raw.githubusercontent.com/yc2049/agent-office/main/install/install.ps1 | iex
```

**Mac** (in Terminal)

```bash
curl -fsSL https://raw.githubusercontent.com/yc2049/agent-office/main/install/install.sh | bash
```

Then open **Agent Office v2** from the Start menu or your desktop on Windows, or with Spotlight on a Mac.

<details>
<summary>Without the terminal, without installing, or on Linux</summary>

**By double-click.** Press *Code*, *Download ZIP*, unpack it, and double-click **Install on Windows** or **Install on Mac**. These files aren't signed, so your system warns you first. On Windows choose *More info*, *Run anyway*. On a Mac open *System Settings*, *Privacy & Security*, and choose *Open Anyway*. The one-line install above skips this.

**Without installing.** In the unpacked folder:

```bash
npm start
```

**Just looking.** `npm run demo` opens an office full of made-up agents at http://localhost:4528. Nothing in it is real, and firing only pretends.

**Linux.** The Mac line works too. Starting a swarm from the office doesn't, so copy its prompt instead.

**Updating** is installing again. **Removing it:**

```powershell
powershell -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\Programs\Agent Office v2\install\install.ps1" --uninstall
```

```bash
bash "$HOME/Applications/Agent Office v2.app/Contents/Resources/app/install/install.sh" --uninstall
```

</details>

## What you can do

<table>
  <tr>
    <td width="50%" valign="top"><img src="docs/desk.jpg" alt="A desk from close by, with the agent's commands and test results on its screen"><br><b>Look over a shoulder.</b> Its commands, its tests and its last screenshot, as they happen.</td>
    <td width="50%" valign="top"><img src="docs/lounge.jpg" alt="Agents talking at the water cooler and sitting on the couch"><br><b>Visit the lounge.</b> Whoever is done goes there and talks nonsense until you need them again.</td>
  </tr>
  <tr>
    <td valign="top"><img src="docs/night.jpg" alt="The office at night, with lamps on, stars outside and pizza in the lounge"><br><b>Work late.</b> The light follows your clock. Pizza is on the house.</td>
    <td valign="top"><img src="docs/zerg.png" alt="About eighty helpers around one lead, on purple goo"><br><b>Swarm and zerg.</b> Send in up to 128 helpers, or rehearse it for free.</td>
  </tr>
</table>

You can also hit them with a foam hammer, bring them coffee, shout through a megaphone, or pet Semicolon, the office cat. All of it is in the [guide](docs/guide.md).

## Fire really fires

Most buttons are jokes and never reach the agent: the hammer, coffee, cook, pizza, the megaphone. Two are not.

- **Fire** stops the agent. It always asks first.
  - **A lead** (a chat you started): the office ends that chat's program, with the helpers and commands it is running. Files it changed stay as they are, and so does the chat: send it a message to hire it back.
  - **One Claude helper**: it stops at its next step. For that the office adds a small hook to your Claude Code settings (`~/.claude/settings.json`) and takes it out again once the helper has stopped.
  - **One Codex helper** can't be stopped from outside. You get the words to paste into its lead's chat.
- **Swarm**, then *Start for real*, opens a terminal with a lead that hires many helpers. That uses your real plan, and fast. *Rehearse* shows the same thing with made-up agents, for free.

It also works the other way round. Tell Claude Code "fire that agent", "swarm this" or "zerg it" in the chat, and the office shows it happening.

## How it works

```mermaid
flowchart LR
  A["Claude Code's logs"] --> S["Small server<br>on your computer"]
  B["Codex's logs"] --> S
  S --> P["The 3D office<br>in a window"]
  P -- "Fire, Swarm" --> S
```

Claude Code and Codex write down everything their agents do. A small server reads those files once a second and tells the page who is doing what. It only answers your own computer, and stops by itself after you close the window. [SECURITY.md](SECURITY.md) says exactly what it reads and changes.

## Questions

<details>
<summary>Does it cost tokens?</summary>

No. Watching only reads files. The one thing that uses your plan is *Start for real* in the Swarm window, and that asks first.
</details>

<details>
<summary>Can it break my work?</summary>

It never touches your project. Fire stops an agent where it is, so a file it was busy with can be half done, just like when you stop it yourself.
</details>

<details>
<summary>The office is empty. Why?</summary>

It shows chats that did something in the last three hours. Start one, or run `npm run demo` to see made-up agents.
</details>

<details>
<summary>Does it work with Claude Code in VS Code or the desktop app?</summary>

If the chat runs on this computer and writes its logs to `~/.claude/projects`, it shows up. Chats in the cloud don't.
</details>

<details>
<summary>Can I change the robots?</summary>

Yes. One file draws them all: `public/scene/characters.js`. Their colours are at the top of it and in `public/scene/parts.js`.
</details>

More in the [guide](docs/guide.md#when-something-is-wrong).

## Does it work on my computer?

I use it on Windows 11 with Claude Code. On Mac and Linux only the automatic tests have run it so far, and Codex has only been tried on logs in its format, not with a real agent in the office. If you try one of those, please [open an issue](../../issues), also when it simply works.

<details>
<summary>The full list</summary>

| | Windows 11 | Mac | Linux |
|---|---|---|---|
| Watching Claude Code | yes | automatic tests only | automatic tests only |
| Watching Codex | on logs in Codex's format | same | same |
| Installing | yes | automatic tests only | automatic tests only |
| Fire | yes, Codex with a stand-in program | automatic tests only | automatic tests only |
| Starting a swarm | yes | written, not tried yet | no |

</details>

## Taking part

Bug reports, ideas and code are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) shows how the code is laid out; there is nothing to build. What changed lately is in the [changelog](CHANGELOG.md).

## License and names

[MIT](LICENSE). Drawn with [three.js](https://threejs.org), also MIT, included in `public/vendor/three`.

This is a fan project. It is not made, approved or sponsored by Anthropic, OpenAI or Blizzard. The robots and the office are this project's own. The names Claude and Claude Code belong to Anthropic, Codex to OpenAI, and the zerg to Blizzard's StarCraft; they are only used to say what the office works with and what it jokes about. The MIT license doesn't cover those names.
