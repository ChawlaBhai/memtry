# Changelog

Newest first. `memtry update` gets the newest version.

## 2.5.3 (2027-01-02)

- Memtry is on npm. Install it with `npx memtry-cli`; the command you type afterwards is still `memtry`. Your own copy moves over by itself with `memtry update`.

## 2.5.2 (2027-01-02)

- On Node 20, setup ends with a clear word when the window goes away between two questions. It used to stop without one.
- The tests run on a computer that has no agents installed, and on Linux.

## 2.5.1 (2027-01-01)

- A file or command written to keep a search pattern busy can no longer freeze a scan, a hook or a save. Four patterns could be held up for minutes or longer, by a long name, a long line or comments that never close. Nothing was sent or changed by it.
- Taking a comment mark out of a note with several lines can't put a new one together.
- The repository has pictures, notes for agents and contributors, a changelog and automatic tests.

## 2.5.0 (2026-12-31)

- Onboarding is new from the ground up. The first agent you open offers it by itself, asks for your yes, asks five short questions, and then reads the documents of your projects, not only old chats.
- You hear how many words and tokens it would read before it begins, and choose: the five projects that matter now, all, or the ones you name.
- Every document is listed as read, skipped or left out, with the reason. One that changes later waits to be read again.
- When real work ends and nothing was saved, Memtry reminds the agent once. `memtry nudge off` stops it.
- An agent that is new on your computer is named once. It is connected only after your yes.
- The view shows live how far the reading is.
- After updating, run `memtry connect` once for each agent, so that it gets the reminder.

## 2.4.3 (2026-12-30)

- Memtry is open source, under the Apache 2.0 licence. The code is on [GitHub](https://github.com/ChawlaBhai/memtry).

## 2.4.2 (2026-12-30)

- A playbook names the hosting project a site is linked to, and says that a fresh clone has to be linked first. Without that a deploy makes a new project.
- Folders that git leaves out and a release script reads are named, with their size. Files that a build writes itself are no longer asked for.
- A command that starts with a program found only on this computer says so.
- A plan beside a newer line that says it is done is noticed, and you are asked once.
- Questions about who owns something, or what a project needs to be built, find the line that answers.

## 2.4.1 (2026-12-30)

- An old copy of a project can no longer replace its playbook. The main folder decides, and when it is not there the lines stay as they were, with their date.
- `memtry check` looks at more than filled sections: can an agent test and release from this, which files are only on this computer, which notes don't agree. It lists what an agent would still have to ask.
- An older note such as "not pushed yet" is marked as out of date when the project itself says otherwise, and you are asked once which is right.
- Files that a release needs and git leaves out are named, never opened.
- Rules about pushing, releasing, paying and deleting come before the commands they are about.
- Setting up that is done once is kept apart from the everyday commands.
- What an agent saves with `memtry remember` is kept as the agent's, not as said by you. `--src` and `--agent` state it.

## 2.4.0 (2026-12-30)

- Every project gets a playbook: where the code is, how to run, test and ship it, what is live, which keys it needs and where they are kept, the hard rules, what only you do. Memtry reads most of it from the project's own files. It never opens a `.env` file and never keeps the value of a key.
- `memtry brief <project>` gives a new agent all of it in one answer: playbook, rules, decisions, open work, and what is still missing.
- `memtry check` scores how much an agent would know about each project, and says what to fill in.
- A line that stopped being true, a folder that moved or a branch that is gone, is marked, not handed over as fact.
- Asked how to build or deploy a project, Memtry answers with the commands first.
- A decision that goes against a rule in another project is noticed, and you are asked which one stands.

## 2.3.0 (2026-12-30)

- The first screen is only the brain. Beside it, what agents just saved and what they were just handed, with the question they asked. Your projects have a page of their own.
- History shows every change as a version, before and after. Undo one, take a repo back to an earlier point, or bring one note back to how it once read.
- The view is always there. It starts by itself with your agents, and `memtry open` goes straight to it. `memtry stop` stops it, `memtry view off` keeps it off.
- Your phone or another computer on the same network can use this brain. It is off until you type `memtry lan`, and every device waits for your yes. `memtry lan off` closes it and removes them all.
- The view shows the first words of the question that notes were handed over for. They stay on your computer, and passwords and keys are taken out. `memtry now --off` switches that off too.

## 2.2.0 (2026-12-30)

- **Backup without git.** `memtry backup` writes the whole brain into one file: notes, settings, history, inbox and kept chats. `memtry restore-backup` brings it back, on this computer or a new one.
- **You are told when the brain last left this computer.** `memtry` and `memtry doctor` show the last backup and sync, and say plainly when there was never one.
- **Sync by itself.** Once you gave a sync address, changes go there in the background, and `memtry doctor` says when that fails. The docs now say exactly what sync leaves behind.
- **`memtry uninstall`** takes Memtry out of every agent and sets your brain aside. A hook left behind by a deleted folder no longer makes an agent show an error.
- **Damage is noticed.** When notes leave a file outside Memtry, or the settings file was unreadable, `memtry` says so and names the way back.
- **A newer brain is only read.** An older Memtry no longer writes into a brain, a synced repo or a backup made by a newer one.
- **Updates are checked.** `memtry update` verifies the SHA-256 of what it downloads, and `memtry` shows which version you have and when you last looked for a newer one.
- This site got [docs](https://memtry.vercel.app/docs) and this page.

## 2.1.0 (2026-12-30)

- A page about you in `memtry open`: what every agent knows about you, and how often each note was used.
- Private projects: `memtry private <repo>` keeps a repo out of other folders.
- `memtry merge` joins two projects that are really one.
- Scans leave more out that is not yours, and phone numbers and mail addresses of other people are hidden.
- The site got a privacy page.

## 2.0.1 (2026-12-29)

- Memtry’s own mark, in the dashboard too.

## 2.0.0 (2026-12-29)

- Memtry became a brain on your own computer: plain text files in `~/.memtry`, no account, no server.
- Agents are connected through their own hooks and MCP, with an exact undo for every setting that was changed.
- Every change is kept, with `log`, `diff`, `undo` and `restore`.
- `scan` and `import` fill the brain from old chats; `/memtry-onboarding` lets an agent write down the decisions.
- `sync` through your own private git repo, a vault in the system keychain, and packs to share with `share` and `add`.
- Install and update from this site.
