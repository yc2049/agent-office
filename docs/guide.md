# Guide

## Reading the office

| Floor colour | Meaning |
|---|---|
| Yellow | Working |
| Blue, facing you | Your turn: it finished and is waiting for you |
| Green, arms up | A helper that finished (packs up after 10 minutes) |
| Grey, sleepy eyes | Idle: nothing happened for a minute and a half |

Each group on the floor is one chat, with its name in front. Who's who:

| Role | Looks like |
|---|---|
| Lead (a chat you started) | Bigger, with a headset, a wide desk and a LEAD flag |
| Helper (a subagent) | Smaller, in a cap: blue for Sonnet, purple for Opus, green for Haiku |
| Advisor (a Fable subagent, or one asked for a second opinion) | Yellow glasses, at a round table |
| Claude Code | An orange robot with cream eyes |
| Codex | The same robot in dark grey, with teal eyes |

**Getting around.** Drag to move, right-drag to turn, scroll to zoom. Click a desk to look at its screen. ← and → go to the next desk, Esc or O back to the whole office, M turns the sound on or off.

## The panel

Click a desk. The camera frames its screen, and the panel shows when it started, how many tools it used, its last test result, who it works with, its task, its last screenshot and everything on its screen.

**Handover** copies a message that asks a chat to write down everything the other tool needs to take over.

## Swarms

Press **Swarm**, or just type `swarm`. Say what to do, who does it (Claude Code, Codex or both), how many helpers at most (2 to 128), and in which folder.

- **Rehearse**: made-up agents storm in for a minute. Free.
- **Copy the prompt**: the same instructions, to paste yourself.
- **Start for real**: asks once more, then opens a terminal window with one lead, or two for "both". It asks you for permission as always. Your tools may run fewer helpers at once than you ask for; the lead is told to work in waves then.

From 8 helpers of one chat at work there is a siren and a banner, and the lead gets a chef's hat. From 25 it is a mega swarm. **Fire crew** in a Claude lead's panel stops all its helpers, but not the lead.

**Zerging** is a swarm times ten, from 80 helpers. Type `zerg`. The lead only hands out work, every department gets its own base, and when the first wave is done a second wave of fresh helpers checks it. In the office, goo spreads from the lead's desk and new helpers hatch from eggs.

## Say it in the chat

- **"Fire that agent"**: once the lead has stopped the helper, it packs its box and walks out.
- **"Swarm this"** or **"mega swarm it"**: the siren, the banner and the hat, from two helpers up.
- **"Zerg it"**: eggs, goo and feelers, also from two helpers up.

It counts for helpers hired after you said it. In a long message it has to be an order, not just the word. "Don't swarm this" does nothing.

## The burn meter

The flame at the top shows what the last five minutes cost per minute, and which chat it was. Claude is counted at API list prices of 23 December 2026. On a subscription you don't pay that; it shows how fast you use it up. Codex's logs name no price, so its tokens are counted.

## Just for fun

None of this reaches a real agent.

- **Work faster!**: a foam hammer. Click quickly for combos.
- **Coffee** and **Mega cook**, in the panel.
- **Back to work!** and **Pizza party**, in the top bar.
- Tests pass: confetti. Tests fail: a small rain cloud.
- **Semicolon**, the office cat. Click to pet.
- **Employee of the day**: the portrait in the lounge is whoever used the most tools today.
- Day and night follow the clock, or the half circle in the top bar.

## Settings

| Variable | What for |
|---|---|
| `AGENT_OFFICE2_PORT` | Another port than 4527 |
| `AGENT_OFFICE2_ROOT` | The folder with Claude Code's logs, if it isn't `~/.claude/projects` |
| `CODEX_HOME` or `AGENT_OFFICE2_CODEX_HOME` | Codex's folder, if it isn't `~/.codex` |
| `AGENT_OFFICE2_CLAUDE`, `AGENT_OFFICE2_CODEX` | Where the `claude` or `codex` program is, if a swarm can't find it |

## When something is wrong

- **The office is empty.** Only chats that did something in the last three hours are followed. *Seen in the last 30 min* in the top bar decides how long quiet ones stay.
- **"Another program is using port 4527."** Set `AGENT_OFFICE2_PORT` to a free one, for example 4600.
- **It doesn't start.** The server writes what went wrong to `agent-office-v2.log` in your temp folder.
- **It opens in a normal browser tab.** For a window of its own it needs Edge, Chrome, Brave or Chromium.
