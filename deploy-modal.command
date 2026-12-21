#!/bin/bash
# Double-click to deploy modal_comfyui.py (the image-generation backend) to Modal.
# Safe to run again at any time. The website address of the backend stays the same.
cd "$(dirname "$0")" || exit 1

PY=python3
if ! $PY -c "import modal" 2>/dev/null; then
  echo "Setting up Modal (first run only)..."
  python3 -m venv "$HOME/.core-memories-modal" && "$HOME/.core-memories-modal/bin/pip" install -q --upgrade modal
  PY="$HOME/.core-memories-modal/bin/python"
fi

echo "Deploying to Modal..."
if ! $PY -m modal deploy modal_comfyui.py; then
  echo
  echo "If the error above is about a missing token, a browser window will now open to sign in to Modal."
  $PY -m modal token new && $PY -m modal deploy modal_comfyui.py
fi

echo
read -n 1 -s -r -p "Finished. Press any key to close this window."
