#!/bin/bash
# OPTIONAL: sends queued order texts as iMessages from your Mac's Messages app.
# Texts come from YOUR Apple ID / number. The Mac must be awake and signed in to Messages.
# Run once:      bash relay.sh
# Run forever:   while true; do bash relay.sh; sleep 60; done
# First run: macOS asks to let Terminal control Messages. Allow it.

API_URL="https://script.google.com/macros/s/PASTE_DEPLOYMENT_ID/exec"
SECRET="PASTE_RELAY_SECRET"   # same value as the RELAY_SECRET script property

post() { curl -sL -H "Content-Type: text/plain" --data-binary "$1" "$API_URL"; }

queue=$(post "{\"action\":\"relayPull\",\"secret\":\"$SECRET\"}")
case "$queue" in "{"*) echo "Relay error: $queue"; exit 1;; esac
[ -z "$queue" ] && exit 0

while IFS=$'\t' read -r id phone message; do
  [ -z "$id" ] && continue
  if osascript - "$phone" "$message" <<'APPLESCRIPT'
on run argv
  set targetPhone to item 1 of argv
  set theText to item 2 of argv
  tell application "Messages"
    set svc to 1st account whose service type = iMessage
    send theText to participant targetPhone of svc
  end tell
end run
APPLESCRIPT
  then status=sent; else status=failed; fi
  post "{\"action\":\"relayDone\",\"secret\":\"$SECRET\",\"id\":\"$id\",\"status\":\"$status\"}" >/dev/null
  echo "$id -> $phone: $status"
done <<< "$queue"
