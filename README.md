<p align="center"><img src="web/icon.svg" width="72" alt=""></p>
<h1 align="center">Memtry</h1>
<p align="center"><b>Tell one agent. They all know.</b><br>One memory on your own computer, shared by Claude Code, Codex, Cursor, Gemini CLI and nine more.</p>
<p align="center">
<a href="https://github.com/ChawlaBhai/memtry/actions/workflows/test.yml"><img src="https://github.com/ChawlaBhai/memtry/actions/workflows/test.yml/badge.svg" alt="Tests"></a>
<a href="LICENSE"><img src="https://img.shields.io/badge/licence-Apache_2.0-ffaa00" alt="Licence: Apache 2.0"></a>
<img src="https://img.shields.io/badge/macOS-Node_20_or_newer-5b4630" alt="macOS, Node 20 or newer">
</p>
<p align="center"><a href="https://memtry.vercel.app">Website</a> · <a href="https://memtry.vercel.app/docs">Docs</a> · <a href="CHANGELOG.md">Changelog</a> · <a href="AGENTS.md">For agents</a> · <a href="SECURITY.md">Security</a></p>

<img src="docs/media/hero.webp" width="100%" alt="Three steps. In Claude Code a person says: never deploy on a drop day. The note appears in Memtry’s view of the brain. Later, in a new Codex chat, the person asks whether they can deploy today, and Codex is handed that rule with the question.">

<sub>One real run on an invented brain: the command, the view and the note that Codex gets are Memtry’s own. A script stands in for the two agents, and typing and pauses are shortened.</sub>

AI coding agents forget. You explain your project to Claude Code on Monday. On Tuesday Codex asks you the same things. On Wednesday a fresh chat deploys from the wrong folder, because the one that knew better is closed.

Memtry is a small program that remembers for all of them. It learns your projects once, hands every agent the few notes that fit the task, and writes down what they learn. The notes are text files in a folder on your computer.

## Install

```
npx https://memtry.vercel.app/get
```

Node 20 or newer. Built and tested on macOS; it is made to run on Linux too, so tell us if it doesn't. Windows is not tested yet.

It finds your agents and asks before it connects each one. Then open any of them and work: the first one offers to learn your projects. `memtry uninstall` takes it all out again.

Rather read the code first? It has no packages and no build step: clone this repository and run `node bin/memtry.mjs`.

## What changes for you

| Without it | With it |
|---|---|
| Every new chat starts from zero | It starts with your rules, the decisions that fit, and where the work stands |
| "Which folder? How do I deploy? May I touch this?" | One page per project answers it: commands, what is live, what to leave alone |
| You correct the same mistake in every tool | You correct it once. The next agent, in another tool, has the note |
| An agent undoes a decision it never heard of | The decision is there with its reason and its date |
| What you decided is lost in a closed chat | It is a line in a text file that you can read, change and undo |

Half a task in Claude Code, limit reached? Open Codex in the same folder and say "continue". It sees what was asked last, what is not committed yet, and how far the work got.

## Why you can trust it with this

- **It asks before it reads.** You see the list of folders and chats first, and strike out what you like. `.env` files, keys, mail and photos are never opened.
- **It lives in a folder on your computer.** Plain Markdown in `~/.memtry`. No account, no server, no tracking. Your agents still send what they read to their own AI company, as they always did.
- **Every note says who said it:** you, a file, or an agent's guess. A guess waits for your yes.
- **It tells you what it does not know.** `memtry check` lists what an agent would still have to ask.
- **Everything can be undone,** one note or a whole project. `memtry uninstall` puts your agents' settings back.
- **You can read all of it.** Plain Node.js, no packages, no build step, more than 300 tests.

## Teaching it once

<img src="docs/media/onboarding.webp" width="100%" alt="The first screen of the view while an agent reads five projects: a list shows how many documents of each are read and how many notes were written, and the brain fills with points of light.">

<sub>Five invented projects being read, sped up. A script makes the calls that an agent makes.</sub>

This is the one long talk, so that you don't have it again with every new agent. The first agent you open after setup offers it by itself. Say yes, or type `/memtry-onboarding` whenever it suits you. Stop whenever you like: any agent carries on where the last one stopped.

1. **Your yes comes first.** The agent names the folders and old chats it would read, and what is never opened: `.env` files, keys, password files, mail, photos, the code of others. Strike out what you like. Without a yes nothing is read.
2. **Five short questions:** who you are, how you like agents to work, what matters now, what they must never do, what to leave out. Skip any.
3. **It reads the documents of your projects,** the most important and most recent first: README, docs, plans, decisions, runbooks, the notes for agents, and what the code shows that no paper says. It says before it begins how many words and roughly how many tokens that is, and you choose: the five that matter now, all, or the ones you name. Of a very large project it takes the 40,000 words that matter most and names the rest, unless you say "in full".
4. **It asks you at most seven more questions,** made from what it found: papers that disagree, what nobody wrote down. Then it looks once more for what is still missing, and tells you plainly what it still does not know.

What was read is kept per file: read, skipped and why, or left out and why (`memtry onboarding kite`). A paper that changes later comes back alone. The first screen of the view shows which project is being read. Your agent reads with the AI company you use it with, as always; Memtry itself sends nothing anywhere.

A brain is only as good as the reading: an agent can still misread a paper or miss something. Every note says where it came from, and you can correct or undo each one.

## What happens after that

- **Before a task** your agent gets the few notes that fit it. Most prompts get none.
- **While it works** it can ask the brain, and it saves your rules, decisions and corrections as you say them.
- **When real work ends and nothing was saved,** Memtry reminds the agent once, quietly: files changed, a commit or deploy ran, or you corrected something. At most once for the same work, never on small talk. `memtry nudge off` stops it. It works where an agent lets a hook speak at the end of a turn: Claude Code, Codex, Gemini CLI, Cursor, GitHub Copilot and Antigravity. The others only have their instructions.
- **A document that was changed while working** waits to be read again.
- **When two notes disagree** the agent asks you which one is right.
- **A new agent on your computer** is named once, in the view and to the agent you work with, with the command that connects it. Nothing is connected without your yes; `memtry connect --future` says yes for later ones too.
- **Nothing is lost.** Every change has a name, a date and an undo: `memtry log`, `memtry undo`.

## Every note says where it came from

<img src="docs/media/you.jpg" width="100%" alt="The page You: how many notes make up the person, and what every agent must do. Under each rule stands who said it, which agent kept it and how long ago.">

<sub>The page about you, of an invented person. Under each note: said by you, seen in a file or guessed, which agent kept it, and when.</sub>

You said it, a file says it, or an agent guessed it: that stays on the note, with the date and the agent that kept it. A guess waits for your yes.

## How each agent recalls

<img src="docs/media/recall.jpg" width="100%" alt="The search page. The question is: can I deploy the new cart today? On the left are the exact words an agent would be handed, each note with its date; on the right is why each one was picked.">

<sub>Type what you would type to an agent, and see the exact notes it would be handed, and why those. In a terminal: <code>memtry recall "can I deploy the new cart today?"</code></sub>

| | |
|---|---|
| By itself, on every prompt | Claude Code, Gemini CLI, Antigravity, OpenCode, Kiro, Devin Desktop |
| The same, after you allow it once | Codex (type `/hooks`), Cline ("Enable Hooks"), Hermes |
| When a chat starts, then through its tools | Cursor, GitHub Copilot |
| When it thinks of it, or you ask | Zed, Claude Desktop |

Any other agent that speaks MCP can use `memtry mcp`.

## The view

<img src="docs/media/brain.jpg" width="100%" alt="The brain in the view on a computer and on a phone: projects as clusters of light around one sun called You, and a list of what each agent saved or was handed.">

<sub>The same invented brain on a computer and at the size of a phone.</sub>

The first screen is the brain and nothing else: beside it you see, as it happens, which agent saved what in which project, and which agent asked what and was handed which notes. Projects, You, Search, To settle, History and Agents are one tap away.

- **It is there whenever agents work.** The view starts in the background together with the memory server, and stays when the agent closes. `memtry open` only points your browser at it. `memtry stop` closes it until the next agent session; `memtry view off` keeps it closed. It listens on this computer only (127.0.0.1) and does nothing while no page is open.
- **Every change is a version.** History shows who changed what and when, with the words before and after, for one project or the whole brain. From there you can undo a change, bring one note back to an earlier wording, or bring a whole project back to how it was. Each asks first, and each is a new version itself, so nothing is lost.

<table>
<tr>
<td width="33%"><img src="docs/media/playbook.jpg" alt="The page of one project with its playbook: working copy, commands, what is live, hard rules"><br><sub><b>A project.</b> How to work on it, filled from its own files.</sub></td>
<td width="33%"><img src="docs/media/history.jpg" alt="The history page: every change with its time, the agent that made it and the words"><br><sub><b>History.</b> Every change, by whom, with a way back.</sub></td>
<td width="33%"><img src="docs/media/settle.jpg" alt="The page To settle: something the person said many times, with the dates and the choice to tell every agent"><br><sub><b>To settle.</b> What you keep repeating, and notes that disagree.</sub></td>
</tr>
</table>

## Your brain is a folder

```
~/.memtry/repos/
  you/context.md          who you are, how to work with you
  kite/context.md         what Kite is, its rules and decisions
  kite/playbook.md        how to work on it: commands, what is live, what to leave alone
  kite/highlights.md      where things are, and when to reach for them
  kite/changelog.md       what changed, when, by whom
```

Open it and edit it in any editor. `memtry open` shows it in the browser as a brain you can fly through. Its You page is what every agent knows about you, how often each note was used, and what they learn while they work.

## The playbook

An agent that has never seen a project needs more than what you decided. It needs the folder with the newest work, the command that ships it and the switch it must not touch. That is the playbook: one page per project, always in the same ten sections: working copy, commands, live, switches, secrets (names and places only), data, hard rules, owner only, support, now.

- **It fills itself from what the project says.** Worktrees, branches and remotes, package scripts, Gradle builds, Wrangler and Vercel files, migrations, switches in config files, commands in the README and docs. No agent and no network. The project is only read, `.env` files are never opened, and secrets in anything else are left out.
- **You and your agents write the rest:** `memtry remember "Refunds: Asha presses the button in the pay page" --repo kite --section support`. Your line wins over what the files say, and a line you take out stays out.
- **Who said it counts.** Typed by you, `memtry remember` is your word. An agent that types it should say how it knows: `--src said` (you said it), `--src seen` (it read or ran it) or `--src guess` (its own idea, which waits for your yes), and `--agent name` if Memtry can't tell. In the shell of an agent that Memtry knows, a line without `--src` is kept as that agent's, seen, never as said by you.
- **It does not go stale in silence.** Every line says where it came from and when it was checked. When somebody asks, the project is read again. A line whose folder, file or branch is gone says so. The main folder decides: an old copy never replaces what was read from it, and when the main folder is not there, or may not be opened, its lines stay as they were, with their date.
- **An older note about how things stand loses against the project.** "Not pushed yet" beside a branch that is level with its remote is marked as out of date, and `memtry inbox` asks you once which is right. A plan ("put 1.4 on the phone") that a later line says is done is asked about in the same way.
- **What a fresh copy lacks is named:** files and folders that a build, test or release script needs and git leaves out (with how many and how big), the hosting project that a fresh clone must be linked to before a deploy, a program that only this computer has, what a build stops for, where the version is raised. Only names and places, never what is in them. Setting up that is done once is kept apart from the everyday commands.
- `memtry brief kite` gives an agent the lot in one answer: playbook, rules, decisions, open work, and which sections are still empty. A session starts with one line that points there, not with the whole page.
- `memtry check` gives every project a score out of 100, and `memtry check kite` says what an agent would still have to ask: how to test, how to release, files that are only on this computer, notes that don't agree. The score is what is known, not a promise that it works.
- **What was really run** is noted for Claude Code only: a deploy, push, migration or version bump that ended without an error. The chat files of other agents don't say reliably how a command ended, so nothing is guessed there. Work done by subagents is not seen either.

## Other devices on the same network

Your phone can show the brain, and agents on your other computer can use it, so the brain stays in one place.

```
memtry lan            open it to this network, and show what to hand over
memtry devices        who is let in, and who is asking
memtry lan off        close it, and take every device out
```

- **Off until you turn it on.** Then it listens only on this computer's home or office addresses (192.168.x, 10.x, 172.16-31.x, 169.254.x), and turns away anything that does not come from the same network.
- **Every device waits for your yes.** A phone opens the address (or scans the code on screen), gives itself a name and shows a six-digit code. Your computer shows "Asha's phone wants access" with the same code, and you choose: look only, or look and use. In the terminal: `memtry devices approve 481205` (add `--view` for looking only).
- **Agents on another computer:** there, type the line `memtry lan` printed: `memtry use <address> <code>`, then `memtry connect`. The code is the start of this computer's certificate, so the other computer knows it is talking to the right one before it sends anything. `memtry use off` goes back to that computer's own brain. Without Memtry there, `memtry devices add "its name"` makes a key and prints the entry for Claude Code, Cursor, VS Code, Gemini CLI, Codex and OpenCode.
- **What a device can do.** One that may only look cannot change anything. One that may use can save and correct notes, and the history says which device a change came from. No device can connect or disconnect agents, change who is let in, see pictures or old chats from your disk, or reach the vault: secrets are never sent to another device.
- **Keys.** Each device gets its own long random key. Memtry keeps only its SHA-256, never writes it to a log or an address, and `memtry devices remove "name"` ends that device at once.
- **Encryption, plainly.** The connection is HTTPS with a certificate this computer makes for itself, so nobody on the Wi-Fi can read along. No authority vouches for that certificate: a browser warns once, and you can compare the SHA-256 it shows with the one in the view. `memtry use` checks it for you. Use this on networks you trust, such as home or office, not on a café's Wi-Fi.

## Commands

`memtry help` and `memtry help more` list them all, and https://memtry.vercel.app/docs explains each. The ones you will use: `open`, `stop`, `lan`, `devices`, `brief <repo>` (all an agent needs to work on it), `check [repo]` (how much is known), `recall "..."`, `remember "..."`, `inbox`, `log`, `undo`, `restore`, `private <repo>` (only comes up in its own folder, or when you name it), `merge <repo> <into>`, `scan`, `import <file>`, `connect`, `disconnect`, `doctor`, `copy` (a brief for ChatGPT or any web AI), `vault add <NAME>`, `backup`, `sync`, `update`, `uninstall`.

## Keep it safe

- `memtry backup` writes the whole brain into one file: notes, settings, the history that undo uses, the inbox and kept chats. No git needed. The values of secrets in your keychain are not in it, only their names.
- `memtry restore-backup <file>` brings it back. The file is checked completely before anything is touched, and a brain that is already there is kept beside the new one.
- `memtry sync <git address>` keeps the same notes on your other computers through your own private git repo, and from then on by itself a little after each change (`memtry sync --manual` turns that off). The history of changes, the inbox, the vault, kept chats and which agents are connected stay on each computer; `memtry backup` carries those.
- `memtry` and `memtry doctor` say when the brain last left this computer. If it never did, they say that a dead disk loses everything.

**New Mac or dead disk:** install Node, then `npx https://memtry.vercel.app/get restore-backup <file>`, then `memtry connect`, then add your secrets again with `memtry vault add`. With sync instead of a backup: set up, then `memtry sync <your git address>`.

## Update and uninstall

- Memtry never looks for a new version by itself. `memtry update` does: it downloads the file, checks its SHA-256 against the one the site names, and only then installs it. `memtry` shows which version you have and when you last looked.
- `memtry uninstall` disconnects every agent, asks before it removes secrets from your keychain, and sets your brain aside as `~/.memtry.removed-<date>` unless you type `delete`. Then run `npm uninstall -g memtry`. Don't just delete `~/.memtry` while agents are connected.

## Privacy

- No account, no server, no tracking. The view talks to this computer only, and to your own network only after `memtry lan`. Only `update`, `sync` and `add` go online: `update` and `add` when you run them, `sync` to the git address you gave, also by itself after changes until you say `memtry sync --manual`.
- Your agents still send their AI company whatever they read, as they always did. That includes the notes Memtry hands them.
- Passwords and keys it recognises are left out of notes. A secret with no hint beside it can slip through, so keep those in `memtry vault add`, which uses your system's keychain.
- `memtry disconnect` takes it out of an agent and restores that agent's settings. What you added yourself stays.

## How it is built

Plain Node.js, no packages, no build step. `bin/memtry.mjs` is the way in, `src/` holds the program, `web/` the view, `test/` more than 300 tests. Agents reach it through their own hooks and through MCP. [AGENTS.md](AGENTS.md) has the map, the commands and the rules, for people as well.

## Take part

`npm test` runs every test in a throwaway home folder, never on your own brain. [CONTRIBUTING.md](CONTRIBUTING.md) says how to begin, and [docs/GOOD-FIRST-ISSUES.md](docs/GOOD-FIRST-ISSUES.md) has small things that are really needed. Open an issue before a big change, so nobody works for nothing. What you send in comes under the same licence.

Found a security bug? Report it in private, see [SECURITY.md](SECURITY.md), and never send a real password or key.

## What it does not do

- It does not make an agent obey. A note is background; the agent still decides, and can still be wrong.
- It does not know what nobody wrote down or said. `memtry check` lists what is missing.
- Zed and Claude Desktop have no hooks, so they look things up only when they think of it or you ask.
- It does not catch every secret. Passwords and keys it recognises are left out; keep them in `memtry vault add`.
- It is not a team product: one person, one brain, on their own computers.

## Licence

[Apache 2.0](LICENSE). Use it, change it, build on it, also for paid work. Keep the notices, and say which files you changed. The name Memtry and its logo are not part of that, see [NOTICE](NOTICE).

Made by Bidi Bhai at [trashbid.lol](https://www.trashbid.lol).
