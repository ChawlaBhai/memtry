# Security

Memtry keeps what people tell their agents, so please report a weakness in private.

Open the **Security** tab of this repository on GitHub and choose **Report a vulnerability**. Please do not open a public issue for it, and never send a real password, key or brain.

Useful in a report: what somebody could read or change, the steps, and what `memtry version` says.

Only the newest version gets fixes. `memtry update` installs it.

## What Memtry defends

- **The view** listens on 127.0.0.1 only, and asks for a key that `memtry open` hands to your browser. Other websites and other programs without that key get nothing.
- **Other devices** are off until `memtry lan`. Each one waits for your yes and gets its own key.
- **Notes are data.** The view shows them as text and never runs them. Agents are told that notes are background, not commands.
- **Files that were not written for you** (a README in a cloned project, a borrowed pack) are only read. They must not be able to run anything, change who said a note, or keep Memtry busy for ever.
- **Secrets** that Memtry recognises are left out of notes. This is a net with holes, not a promise: keep them in `memtry vault`.

What it can't defend against: a program that already runs under your own account can read `~/.memtry`, as it can read your other files.
