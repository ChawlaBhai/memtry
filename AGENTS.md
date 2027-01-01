# For agents, and for people in a hurry

Memtry is one memory on a person's own computer that all their coding agents share. It is a command line program, hooks and an MCP server for the agents, and a local web page that shows the brain. The brain is a folder of Markdown files, `~/.memtry`.

Plain Node.js (20 or newer), ES modules, no packages, no build step.

## Commands

```
npm test                                  all tests, in throwaway home folders
node --test test/engine/slow.test.mjs     one file of them (any under test/)
npm run quality                           does recall still find the right notes?
node bin/memtry.mjs help                  every command
node test/web/dev.mjs                     the view on an invented brain
MEMTRY_HOME=<empty folder> node bin/memtry.mjs remember "..." --repo try --new
```

There is no lint step and nothing to install. Tests of the view in a browser skip themselves unless `MEMTRY_PLAYWRIGHT` names a playwright-core folder. Use `MEMTRY_HOME` whenever you try something by hand, so the person's own brain stays out of it.

## Where things are

| | |
|---|---|
| `bin/memtry.mjs` | the way in; loads only what a command needs |
| `src/commands.mjs` | every command of the terminal |
| `src/store.mjs`, `src/md.mjs` | reading and writing the brain, and the Markdown format |
| `src/recall.mjs`, `src/text.mjs` | finding notes; words, and taking secrets out |
| `src/remember.mjs` | saving a note, and noticing one that disagrees |
| `src/hooks.mjs`, `src/mcp.mjs` | what agents call |
| `src/connect/` | putting Memtry into each agent's settings, and taking it out |
| `src/begin.mjs`, `src/onboard.mjs`, `src/reading.mjs`, `src/scan/` | learning projects and old chats |
| `src/server.mjs`, `web/` | the view |
| `src/lan.mjs`, `src/remote.mjs` | other devices |
| `tools/showcase.mjs` | makes the pictures in `docs/media` |

## Rules

- **A hook never breaks an agent.** Trouble means silence and a line in `state/hooks.log`.
- **Nothing is read without the person's yes,** and `.env` files, keys, mail and photos are never opened.
- **Nothing is sent anywhere** except by `update`, `add` and `sync`.
- **Every change goes through `store.write`,** so that it has a name, a date and an undo.
- **`disconnect` gives back the agent's settings** as they were. A new entry in `src/connect/` comes with a test for that.
- **No packages.** Not for tests either.
- **What comes from a file is hostile until proven otherwise:** no `innerHTML`, no pattern that a long line can keep busy (`test/engine/slow.test.mjs`), no value of a secret in a note.
- Examples, tests and pictures use invented people.
- A fix comes with a test that fails without it.

Don't touch: `LICENSE`, `NOTICE`, the logo (`web/icon.svg`), the font and its licence.
