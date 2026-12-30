// An invented person, twelve repos, about 600 memories. Nobody real.
// Written before the search was tuned. Lines: "kind text"; kinds r p d f t s; "~" marks a guess, "=" something seen.

const HAND = {
  you: ['You', 'you', '', [], `
p Likes replies in plain English, short sentences, no jargon
r Never push to main without asking first
r Commit after each finished piece of work
f Lives in Kochi, works mostly from home
f Her name is Meera Nair, freelance developer since 2017
p Prefers dark mode in every editor
p Drinks filter coffee, never tea
f Wife of Joseph, daughter Tara is in class 4
f Tara's birthday is 14 March
r Do not install new npm packages without asking
f Main laptop is a MacBook Air M2 with 16 GB memory
f Phone is a Pixel 8
p Hates long documents, wants a one-page summary
r Hindi copy must be checked by Suresh before it goes out
p Raat 11 baje ke baad koi meeting nahi
f Speaks Malayalam, Hindi and English
s Sold her first app, a bus timetable, to KSRTC fans in 2016
p मुझे सुबह जल्दी काम करना पसंद है
r Screenshots go in ~/Pictures/work, never on the desktop
f Accountant is Leela Thomas, files GST every quarter`],
  zenpager: ['Zenpager', 'project', 'On-call pager app for small teams', ['~/code/zenpager'], `
f Built with React Native and Expo SDK 51
r Ships with pnpm, never npm
f Dev server runs on port 8090
d Chose Twilio for phone calls because Plivo dropped Indian numbers
f Alerts escalate to the next person after 7 minutes without an answer
f Backend lives on Fly.io in the Singapore region
f Pro plan costs $12 per seat a month
r Alert sounds must play even when the phone is on silent
f The test group is called Night Owls, 14 people from three startups
d Dropped the Slack bot, nobody used it
t Write the runbook export before the next release
f Crash reports go to Sentry project zen-mobile
f Logo is a sleeping crescent moon in orange
d Data is kept for 90 days, then deleted
f Rahul designed the icons
s Name came from being woken at 3 am by a false alarm
f Push certificate for iOS expires on 9 August
r Every alert needs an acknowledge button on the lock screen`],
  kiranabook: ['KiranaBook', 'project', 'Udhaar ledger for corner shops', ['~/code/kirana-book'], `
f Native Android app in Kotlin with Room for storage
r Works fully offline, sync is a bonus
f Dukaandaar log udhaar ka hisaab isme rakhte hain
d Price is ₹99 a month after a 30 day trial
r Buttons at least 56 dp tall, shop owners tap with wet hands
f WhatsApp reminder goes to the customer on the 5th of every month
f Tested on a Redmi 9A with 2 GB of memory
d No login, the phone number is enough
f First ten shops are in Aluva market
f Default language is Malayalam, Hindi second
p Rang hara rakhna hai, shop owners trust green
f दुकानदार को हर रविवार हिसाब की रिपोर्ट मिलती है
t Add voice entry for amounts
f Backup file is saved to Google Drive as an encrypted zip
d Removed the barcode scanner, it was too slow on cheap phones
f Pilot shop owner is Basheer ikka, gives feedback every Saturday
r Never show red for money owed, use orange`],
  tidelog: ['Tidelog', 'project', 'Dive log for scuba divers', ['~/code/tidelog-web', '~/code/tidelog-api'], `
f Site is Next.js 15 on Vercel
f API is written in Go and runs on Render
f Database is Postgres 16 on Neon
f Local API listens on port 4400
r Depth is stored in metres, shown in feet for US divers
d Map tiles come from MapLibre because Mapbox got expensive
f Free for the first 25 dives, then $4 a month
f Dive computers supported are Suunto and Garmin
t Fix the timezone bug on dives after midnight
f 212 divers signed up in the first month
r Never publish a dive site's exact location without the diver's yes
f Photos are stored in Cloudflare R2, bucket tidelog-media
d Chose Clerk for sign in
s Started after losing a paper log book in Lakshadweep
f Beta feedback form is at tidelog.app/feedback
f Email newsletter goes out on the first Monday`],
  raagbox: ['Raagbox', 'project', 'Carnatic singing practice companion', ['~/code/raagbox'], `
f iOS app in SwiftUI, minimum iOS 17
f Tanpura drone plays from recorded samples, not synthesis
f Pitch detection uses the YIN algorithm
r Audio latency must stay under 20 ms
d One time purchase of ₹799, no subscription
f Guru Vasudevan checks the raga notes
f 72 melakarta ragas are included
t Record the violin samples in January
f Sample recordings are in the raagbox-audio folder on the external drive
p Interface should feel like palm leaf manuscripts, sepia tones
d Android version is postponed until 1,000 iOS sales
f Shruti default is C sharp
r Never interrupt a practice session with a popup
f App Store name is Raagbox: Carnatic Practice
s Built it because her own voice teacher moved to Toronto`],
  mealmitra: ['MealMitra', 'project', 'Tiffin subscriptions in Kochi', ['~/work/mealmitra'], `
f Django 5 backend with Celery workers
f Database is MySQL because the client's host only had that
f Payments go through Razorpay
f Client is Anjali Menon, runs 6 kitchens
r Orders close at 9 pm for the next day
f Delivery riders use a Telegram bot, no app
d Weekly plan costs ₹650, monthly plan ₹2,400
f Kitchen dashboard refreshes every 30 seconds
r Menu must mark nuts and gluten clearly
t Send the invoice for November
f Staging site is at staging.mealmitra.in
d Moved from Heroku to a Hetzner server in July
f Customers can pause a plan up to 5 days a month
f Client wants calls only on Wednesday afternoons
f Contract ends on 30 June
f Khana spicy, medium ya mild mein milta hai
r Refunds need Anjali's approval above ₹1,000`],
  portfolio: ['Portfolio', 'project', 'meeranair.dev, her own site', ['~/code/meeranair.dev'], `
f Built with Astro, no client JavaScript
f Domain is registered at Porkbun, renews in October
f Hosted on Cloudflare Pages
p Typeface is Fraunces for headings, Inter for text
r No tracking scripts, not even analytics
f Contact form sends to hello@meeranair.dev
t Write the case study about KiranaBook
d Blog posts only when there is something to say, no schedule
f Background is warm cream, #FBF4E6
f Hero photo was taken by Joseph at Cherai beach
d Removed the testimonials carousel
f Resume PDF lives in public/resume.pdf`],
  batwatch: ['Batwatch', 'project', 'Mac menu bar battery watcher', ['~/code/batwatch'], `
f Menu bar app in Swift, no Dock icon
f Warns when the battery stays at 100 percent for 6 hours
d Open source under MIT
f Reads cycle count from IOKit
f Homebrew cask is called batwatch
r Uses under 20 MB of memory
f 1,800 stars on GitHub
t Notarise the build with the new developer certificate
d Won't add a Windows version
f Icon is a bat hanging upside down from a plug
f Sparkle handles automatic updates
f Bug reports with logs go to issue template 2`],
  schoolbus: ['SchoolBus Live', 'project', 'Parents see where the bus is', ['~/work/schoolbus'], `
f Flutter app with Firebase behind it
f Bus location updates every 10 seconds while moving
f School is Rajagiri Public School, 22 buses
r Only parents of a child on that bus can see it
f Drivers use an old Samsung M13 fixed to the dashboard
d Location history is deleted every night
f Principal Father Mathew approves every notice sent to parents
t Add an alert when the bus is 1 km away
f Maintenance fee is ₹15,000 a month
f Push notifications go through FCM topics, one per bus
d No chat between drivers and parents
f Bas ka route subah 7 baje shuru hota hai
r Phone screen must stay on while driving
f Geofence radius around each stop is 150 metres`],
  inkwell: ['Inkwell', 'project', 'Small newsletter tool', ['~/code/inkwell'], `
f SvelteKit app with SQLite through Litestream
f Emails are sent with Amazon SES from Mumbai
r One click unsubscribe in every email
d Free up to 500 readers, then $9 a month
f Editor is TipTap with a custom image block
f Largest user has 8,200 readers, a chess blog
t Import from Substack
f Bounce rate last month was 1.3 percent
d No open tracking, readers' privacy comes first
f Cron job sends scheduled letters every 5 minutes
f Runs on a single Hetzner box, 4 GB
p Words over buttons, the screen should look like paper
f Support mail goes to help@inkwell.ink
f Backups go to Backblaze B2 every hour`],
  health: ['Health', 'topic', 'Body, sleep, food', [], `
f Allergic to penicillin
f Takes vitamin D every Sunday
f Dentist is Dr. Fathima, clinic near Edappally
f Right knee hurts after long runs, since 2022
p Morning walk of 4 km along Marine Drive
f Blood group is B positive
r No screens after 10:30 pm
f Vegetarian except for fish
f Neend 6 ghante se kam ho to migraine hota hai
f Yoga class on Tuesday and Friday
f Last blood test in September, iron was low
f डॉक्टर ने नमक कम करने को कहा है`],
  money: ['Money', 'topic', 'Savings, bills, tax', [], `
f Emergency fund covers 8 months
d Puts 20 percent of every invoice aside for tax
f Home loan EMI is ₹38,500 on the 7th
f Term insurance is with HDFC Life, cover of 2 crore
p Index funds only, no single stocks
f Freelance rate is ₹3,500 an hour
f Tara ke school ki fees June aur December mein jaati hai
f Credit card bill is due on the 18th
d Stopped the gold savings plan in 2024
f US clients pay through Wise
f Car insurance renews in February`],
  renovation: ['Kitchen Renovation', 'topic', 'Redoing the kitchen at home', ['~/Documents/kitchen'], `
f Carpenter is Biju, comes after 10 am
d Counter top is black granite, not quartz
f Total budget is ₹4.5 lakh
f Tiles ordered from Kajaria, matte white 300x600
t Pick a chimney before the cabinets go in
f Sink is a single bowl, 24 inches
d Cabinets in sage green
f Plumber charges ₹900 a visit
f Work starts after Onam
r No drilling between 1 and 4 pm, the neighbour's baby sleeps
f Bijli ka kaam Sunil karega
f Measurements are in kitchen-plan.pdf`],
};

const KIND = { r: 'rule', p: 'preference', d: 'decision', f: 'fact', t: 'task', s: 'story' };

// Ordinary clutter, about 35 lines a project, so the right line has company that sounds like it.
const PARTS = {
  zenpager: ['schedule screen', 'escalation rules', 'team page', 'phone call flow', 'login page', 'alert history', 'settings page'],
  kiranabook: ['ledger list', 'customer page', 'payment entry', 'reminder message', 'report screen', 'search box', 'backup screen'],
  tidelog: ['dive form', 'map page', 'profile page', 'import from Garmin', 'photo gallery', 'sign up page', 'search results'],
  raagbox: ['tanpura player', 'pitch graph', 'raga library', 'practice timer', 'recording list', 'settings sheet', 'purchase screen'],
  mealmitra: ['menu editor', 'order page', 'rider bot', 'kitchen dashboard', 'invoice page', 'customer list', 'pause button'],
  portfolio: ['home page', 'project cards', 'contact form', 'blog layout', 'footer', 'case study page', 'photo grid'],
  batwatch: ['menu', 'preferences window', 'cycle graph', 'warning banner', 'updater', 'icon', 'export button'],
  schoolbus: ['live map', 'driver screen', 'parent login', 'stop list', 'notice board', 'admin panel', 'route editor'],
  inkwell: ['editor', 'reader list', 'send queue', 'import page', 'archive page', 'billing page', 'signup form'],
  health: ['running plan', 'meal plan', 'sleep log', 'knee exercises'],
  money: ['expense sheet', 'tax folder', 'savings plan', 'invoice tracker'],
  renovation: ['cabinet drawing', 'tile layout', 'lighting plan', 'electric points'],
};
const LINES = [
  'f {P} was redesigned in {M}', 'f {P} loads in {n} ms after the last change', 'd {P} keeps the old layout, people were used to it',
  'f Fixed a crash in the {p} when the list is empty', 't {P} needs an empty state', 'f {P} has {n} lines of code', 'd Moved the save button to the top of the {p}',
  '=f {P} is covered by {n} tests', 'f {P} was the first part to be finished', '~f {P} could be split into two', 'f Changes to the {p} were reviewed by {W}',
  'd Kept the {p} simple instead of adding filters', 'f A user asked for bigger text on the {p}', 't Check the {p} on a small screen', 'f {P} broke once after an update in {M}',
];
const LIFE = ['f {P} was last updated in {M}', 'd {P} is kept on paper as well', 'f {W} helped with the {p}', 't Look at the {p} again in {M}', 'f {P} has {n} rows', '~f {P} may need a new start'];
const MONTHS = ['January', 'March', 'April', 'May', 'August', 'September', 'October', 'December'];
const WHO = ['Rahul', 'Suresh', 'Divya', 'Imran', 'Nikhil'];

export function brain() {
  let seed = 7;
  const rnd = (n) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  const out = [];
  for (const [slug, [name, kind, about, paths, text]] of Object.entries(HAND)) {
    const list = text.trim().split('\n').map((l) => ({ text: l.slice(2), kind: KIND[l[0]], src: 'said', at: `2026-${String(1 + rnd(12)).padStart(2, '0')}-${String(1 + rnd(28)).padStart(2, '0')}` }));
    const lines = ['health', 'money', 'renovation'].includes(slug) ? LIFE : LINES;
    const seen = new Set();
    for (const p of PARTS[slug] ?? []) for (const l of lines) {
      if (lines === LINES && rnd(10) > 5) continue;
      const m = /^([~=]?)(\w) (.*)$/.exec(l);
      const t = m[3].replace('{P}', p[0].toUpperCase() + p.slice(1)).replace('{p}', p).replace('{M}', MONTHS[rnd(8)]).replace('{W}', WHO[rnd(5)]).replace('{n}', String(20 + rnd(900)));
      if (!seen.has(t)) { seen.add(t); list.push({ text: t, kind: KIND[m[2]], src: m[1] === '~' ? 'guess' : m[1] === '=' ? 'seen' : 'said', at: `2026-0${1 + rnd(9)}-1${rnd(9)}` }); }
    }
    // hand lines are spread through the clutter
    list.sort((a, b) => (a.text.length * 7919) % 101 - (b.text.length * 7919) % 101);
    out.push({ slug, name, kind, about, paths, memories: list });
  }
  return out;
}
