// The messages the buttons copy, for you to paste into a chat.

export const stopOrder = (a) => `Stop your helper "${a.title}" now (interrupt it) and don't start it again or redo its work unless I ask. Then tell me what it had finished.`;
export const crewOrder = () => "Stop all your helpers now (interrupt them) and don't start them again unless I ask. Then tell me what each one had finished.";
export const handover = (a) => {
  const next = a.tool === 'codex' ? 'Claude Code' : 'Codex';
  return `Write a handover so ${next} can take over from you. Save it as HANDOVER.md in this folder. Say: the goal, what is done, which files you changed, what is left, what you tried that did not work, and how to test it. Keep it short and don't start anything new.`;
};

export const zergOrder = () => 'Zerg it: swarm this times ten. Be the main base. Split what is left into departments that don\'t touch the same files, and give each one a base (a helper) that hires its own helpers if it can. Run as many at once as you are allowed to, but hire nobody without separate work. Keep a board in ZERG.md of who does what and who is stuck. When they are done, send a second wave of fresh helpers who only check, with proof. Then fix, test the whole and report.';
