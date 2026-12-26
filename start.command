#!/bin/bash
# Starts Naucrates and opens it in the browser.
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.homebrew/bin:$PATH"
[ -s "$HOME/.nvm/nvm.sh" ] && . "$HOME/.nvm/nvm.sh" >/dev/null 2>&1
cd "$(dirname "$0")" || exit 1
command -v node >/dev/null || { echo "Node.js is not installed. Install the LTS version from https://nodejs.org and start this file again."; read -n 1 -s -r -p "Press a key to close."; exit 1; }
echo "Leave this window open. Press Ctrl+C to stop the app."
node server/server.mjs --open
