// Five invented projects of an invented potter, for the pictures in docs/media. Nobody here is real.
// files: what lies in the folder. notes: what an agent writes down after reading them. In the pictures a script stands in for that agent.
export const PROJECTS = {
  mitti: { files: {
    'README.md': '# Mitti\n\nThe shop of the studio. Each kiln load is one drop of 20 to 40 pieces, sold the evening the kiln opens.\n\nBuilt with Astro. Live at https://mitti.example.\n\n## Work on it\n\nRun `pnpm dev` and open port 4321. `pnpm test` checks the cart and the prices. `pnpm build && pnpm ship` puts it online.\n',
    'docs/decisions.md': '# Decisions\n\n- 2026-09-04: Drops open at 8 in the evening, on a Friday. People are home and the kiln is cold.\n- 2026-09-19: Stock is held at the cart for ten minutes. In the first drop two people paid for the same bowl.\n- 2026-10-02: No discounts, ever. Seconds are sold at the studio door.\n- 2026-10-20: Instagram checkout was tried and dropped. Buyers were sent out of the page and half came back angry.\n',
    'docs/drop-checklist.md': '# Before a drop\n\n1. Photos are in by Thursday night.\n2. Anaya types the prices by hand. Nothing calculates or rounds them.\n3. Send the order list to the packer by 7 in the morning.\n4. Never ship a change on the day of a drop.\n',
    'docs/plan.md': '# Plan\n\n- The glaze filter breaks when a glaze has no pieces left.\n- Write the care card for cups without glaze.\n- Try the drop page with 400 people at once.\n' },
  pkg: { name: 'mitti', scripts: { dev: 'astro dev', test: 'vitest run', build: 'astro build', ship: 'wrangler pages deploy dist' } },
  notes: [['fact', 'Mitti is the shop of the studio. Each kiln load is one drop of 20 to 40 pieces.', 'README.md'], ['decision', 'Drops open at 8 in the evening on a Friday, when people are home and the kiln is cold.', 'docs/decisions.md'], ['decision', 'Stock is held at the cart for ten minutes, because two people once paid for the same bowl.', 'docs/decisions.md'], ['decision', 'No discounts, ever. Seconds are sold at the studio door.', 'docs/decisions.md'], ['dropped', 'Instagram checkout. Buyers were sent out of the page and half came back angry.', 'docs/decisions.md'], ['rule', 'Anaya types the prices by hand. Never calculate or round them.', 'docs/drop-checklist.md'], ['task', 'The glaze filter breaks when a glaze has no pieces left.', 'docs/plan.md']] },
  'kirana-ledger': { files: {
    'README.md': '# Kirana Ledger\n\nA credit book for the corner shop downstairs. It runs on one old Android phone behind the counter.\n\nThe app opens on the list of names, with the largest sum on top. Run `npm start` to try it in a browser.\n',
    'docs/rules.md': '# Rules\n\n- Hindi first. Numbers in the Latin script, the way the shopkeeper writes them.\n- Text is never smaller than 18 px. He does not wear his glasses.\n- No sign-in. The phone is the lock.\n' },
  pkg: { name: 'kirana-ledger', scripts: { start: 'vite', test: 'node --test' } },
  notes: [['fact', 'Kirana Ledger is the credit book of the corner shop, on one old Android phone behind the counter.', 'README.md'], ['rule', 'Hindi first, with numbers in the Latin script, the way the shopkeeper writes them.', 'docs/rules.md'], ['rule', 'Text is never smaller than 18 px. The shopkeeper does not wear his glasses.', 'docs/rules.md'], ['decision', 'No sign-in. The phone is the lock.', 'docs/rules.md']] },
  'glaze-notebook': { files: {
    'README.md': '# Glaze Notebook\n\nA phone app that remembers every glaze test and what the kiln did to it. A test is a photo of a tile, a recipe in percent, a cone and a place in the kiln.\n',
    'docs/decisions.md': '# Decisions\n\n- Recipes are stored in percent, never in grams, so a batch can have any size.\n- Every photo is taken next to the grey card, so colours can be compared.\n- Reading the cone from the photo was tried and dropped: wrong one time in three.\n' },
  pkg: { name: 'glaze-notebook', scripts: { start: 'vite' } },
  notes: [['fact', 'Glaze Notebook remembers every glaze test: a photo of the tile, the recipe, the cone and the place in the kiln.', 'README.md'], ['decision', 'Recipes are stored in percent, never in grams, so a batch can have any size.', 'docs/decisions.md'], ['decision', 'Every photo is taken next to the grey card, so colours can be compared.', 'docs/decisions.md'], ['dropped', 'Reading the cone from the photo. It was wrong one time in three.', 'docs/decisions.md']] },
  'monsoon-almanac': { files: {
    'README.md': '# Monsoon Almanac\n\nA rain diary for one city: what fell, what flooded, what flowered. It reads the public rain gauges every hour and draws one page a day.\n\n`node build.mjs` writes the whole season.\n',
    'docs/look.md': '# Look\n\n- Blue only for water. Nothing else on the page may be blue.\n- Never predict. Only say what has already fallen.\n' },
  notes: [['fact', 'Monsoon Almanac is a rain diary for one city, one page a day, from the public rain gauges.', 'README.md'], ['rule', 'Blue only for water. Nothing else on the page may be blue.', 'docs/look.md'], ['decision', 'Never predict. Only say what has already fallen.', 'docs/look.md']] },
  'tiffin-routes': { files: {
    'README.md': '# Tiffin Routes\n\nFinds the shortest walking order for lunch boxes and prints it on one card. 60 stops take less than a second on a phone.\n',
    'docs/notes.md': '# Notes\n\n- One printed card for each carrier, no app. Their hands are full.\n- Gate numbers are printed large, the first card was hard to read while walking.\n' },
  notes: [['fact', 'Tiffin Routes finds the shortest walking order for lunch boxes and prints it on one card.', 'README.md'], ['decision', 'One printed card for each carrier, no app. Their hands are full.', 'docs/notes.md'], ['preference', 'Gate numbers are printed large, so they can be read while walking.', 'docs/notes.md']] },
};
export const ANSWERS = { who: 'Anaya Rao makes ceramics by hand and software by night, in Pune.', how: 'Answer first, reasons after. Keep it short.\nShow a picture of the screen before saying a design is done.', now: 'Mitti matters most, the next drop is close.', never: 'Never commit or push unless Anaya says so.' };
/** The moment of the first picture. */
export const RULE = 'Never deploy on a drop day. Buyers are on the site from noon.', QUESTION = 'Can I deploy the new cart today?';
