# Good first issues

Real, small, and useful. Each one names the place to begin. Say in an issue that you are at it, so two people don't do the same.

## 1. Commands from a Makefile or justfile in the playbook

`memtry brief <project>` lists how to run, test and ship a project. It reads `package.json` scripts, Gradle files and command blocks in docs, but not the targets of a `Makefile` or a `justfile`.

Begin in `src/scan/playbook.mjs`, where package scripts become lines of the section `commands`. Test: `test/scan/playbook.test.mjs`. Only names of targets are read, nothing is run.

## 2. `--json` for `memtry recall` and `memtry log`

`memtry check --json` prints data for other programs. `recall` and `log` don't know the flag yet.

Begin in `src/commands.mjs`: look for `o.json` in `check`, then do the same in `recall` and `log`. Test: `test/engine/commands.test.mjs`.

## 3. Completion for the shell

`memtry completion zsh` (and bash, fish) could print a script that completes commands and project names.

Begin with `HELP` in `src/commands.mjs`, which lists every command. Project names come from `store.repos()`; private ones should stay out.

## 4. Linux, used for real

Memtry is built on a Mac and meant to run on Linux. Use it for a day with your agents and write down what is wrong: `memtry vault` with `secret-tool`, `memtry open` with your browser, the paths of each agent in `src/connect/agents.mjs`.

## 5. Windows, a first honest list

Nobody has tried it. Run `npm test` on Windows and open an issue with what fails, grouped by cause. That list is worth more than a fix for one of them.
