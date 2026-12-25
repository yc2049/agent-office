#!/bin/bash
# Installs Agent Office v2 on a Mac (or Linux). No administrator rights, nothing outside your home folder.
#   from a download:  bash install/install.sh
#   in one line:      curl -fsSL https://raw.githubusercontent.com/yc2049/agent-office/main/install/install.sh | bash
#   remove it again:  bash install/install.sh --uninstall
# Anything else you add goes to install/setup.js, for example --dir FOLDER. Set AGENT_OFFICE2_OWN_NODE=1 to give
# the office a Node.js of its own even when you have one.
set -euo pipefail

main() {
  local repo="yc2049/agent-office" branch="main"
  local node_dist="${AGENT_OFFICE2_NODE_DIST:-https://nodejs.org/dist/latest-v24.x}"

  if [ "${1:-}" = "--uninstall" ]; then uninstall; return; fi

  tmp="$(mktemp -d)"
  trap 'rm -rf "$tmp"' EXIT

  # the files: next to this script, or else from GitHub
  local src="" self="${BASH_SOURCE[0]:-}"
  if [ -n "$self" ] && [ -f "$self" ]; then src="$(cd "$(dirname "$self")/.." && pwd)"; fi
  if [ ! -f "$src/install/setup.js" ]; then
    case "$repo" in YOUR-NAME/*) echo "This copy doesn't know its GitHub address yet. Download the whole folder and run install/install.sh in it." >&2; exit 1;; esac
    echo "Getting Agent Office v2 from github.com/$repo"
    mkdir "$tmp/src"
    curl -fsSL "https://codeload.github.com/$repo/tar.gz/refs/heads/$branch" | tar -xz -C "$tmp/src" --strip-components 1
    src="$tmp/src"
  fi

  # Node.js: yours if it is new enough, or else a private copy, checked against nodejs.org's own list
  local node own=()
  node="$(command -v node || true)"
  if [ -n "${AGENT_OFFICE2_OWN_NODE:-}" ]; then node=""; fi
  if [ -z "$node" ] || [ "$("$node" -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)" -lt 20 ]; then
    local system arch line sum file
    case "$(uname -s)" in Darwin) system=darwin;; Linux) system=linux;; *) echo "This script is for Mac and Linux. On Windows use install.ps1." >&2; exit 1;; esac
    case "$(uname -m)" in arm64|aarch64) arch=arm64;; *) arch=x64;; esac
    echo "Node.js 20 or newer isn't here, so this gets a copy just for the office from $node_dist (about 50 MB)"
    line="$(curl -fsSL "$node_dist/SHASUMS256.txt" | grep -- "-$system-$arch.tar.gz\$")"
    sum="${line%% *}"; file="${line##* }"
    curl -fL --progress-bar "$node_dist/$file" -o "$tmp/node.tar.gz"
    if command -v shasum >/dev/null; then echo "$sum  $tmp/node.tar.gz" | shasum -a 256 -c - >/dev/null; else echo "$sum  $tmp/node.tar.gz" | sha256sum -c - >/dev/null; fi || { echo "The download is damaged. Try again." >&2; exit 1; }
    mkdir "$tmp/node"
    tar -xzf "$tmp/node.tar.gz" -C "$tmp/node" --strip-components 1
    node="$tmp/node/bin/node"
    own=(--own-node)
  fi

  "$node" "$src/install/setup.js" ${own[@]+"${own[@]}"} "$@"
}

uninstall() {
  local found=0 dir
  for dir in "$HOME/Applications/Agent Office v2.app" "$HOME/.local/share/agent-office-v2/app"; do
    if [ -f "$dir/Contents/Resources/app/.agent-office-v2" ] || [ -f "$dir/.agent-office-v2" ]; then rm -rf "$dir"; echo "Removed $dir"; found=1; fi
  done
  # its own window's settings (size, sound, light)
  rm -rf "$HOME/Library/Application Support/AgentOffice2/window" "$HOME/.local/share/agent-office-v2/window"
  rm -f "$HOME/.local/share/applications/agent-office-v2.desktop"
  if [ "$found" = 0 ]; then echo "Agent Office v2 isn't installed in the usual place."; fi
}

main "$@"
