# Repository Instructions

- Push completed changes to origin/main by default. Verify the remote commit and give copyable pull, deploy, restart and status commands for the affected services. For HLTV worker updates, run the website updater first, then restart noname-hltv-worker.service when idle and check its journal. Include targeted retry commands when needed.

- Do not create new test files.
- Do not add to or modify existing test files unless the user explicitly asks for test changes.
- Do not run tests unless the user explicitly asks for them.
- Commit and push all completed task changes to Git by default, including code, documentation, and repository rule updates, unless the user explicitly asks otherwise. Do not leave completed work only in the local checkout or ask again for permission to commit or push.
- After pushing website changes, always include the server update command `sudo bash /root/noname-v3/update.sh` in the final response. It pulls main, rebuilds the frontend when needed, and publishes the changes.
- Only when the pushed changes affect FFL itself, remind the user to pull the changes on the server and run `sudo bash scripts/install-ffl.sh`. Omit the FFL reminder for website-only changes.
