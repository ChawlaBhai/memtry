# Taking part

Thank you for looking. Small, clear changes are the easiest to take in. For a big one, open an issue first, so nobody works for nothing.

```
git clone https://github.com/ChawlaBhai/memtry.git
cd memtry
npm test
```

There is nothing to install and nothing to build: plain Node.js, 20 or newer. The tests use throwaway home folders, never your own brain.

To try your copy by hand, give it a brain of its own:

```
MEMTRY_HOME=/tmp/brain node bin/memtry.mjs remember "The kettle boils at 7." --repo kitchen --new
MEMTRY_HOME=/tmp/brain node bin/memtry.mjs recall "when does the kettle boil"
node test/web/dev.mjs
```

The last one opens the view on an invented brain and prints its address.

What a change has to respect stands in [AGENTS.md](AGENTS.md), for people too. Looking for something to begin with? [docs/GOOD-FIRST-ISSUES.md](docs/GOOD-FIRST-ISSUES.md).

The code is developed in a private working copy and published here one version at a time. A change that is taken in appears in the next version, with your name in the changelog if you like.

What you send in comes under the [Apache 2.0](LICENSE) licence. Please be kind, as in the [code of conduct](CODE_OF_CONDUCT.md).
