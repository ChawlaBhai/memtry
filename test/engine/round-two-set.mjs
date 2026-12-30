// Written before any change of the second round. `held*` is only ever scored.

// Somebody working inside the project, with words in the prompt that the brain has never seen.
export const here = [
  ['fix the timezone glitch in the dive carousel', '~/code/tidelog-api', 'timezone bug'], ['the tanpura widget sounds robotic, swap it', '~/code/raagbox', 'recorded samples'], ['redo the lock screen banner with a fancy gradient', '~/code/zenpager', 'acknowledge button'],
  ['refactor the voice entry module to typescript generics', '~/code/kirana-book', 'voice entry'], ['the kitchen dashboard flickers like crazy on chrome', '~/work/mealmitra', 'every 30 seconds'], ['hero photo looks blurry on retina', '~/code/meeranair.dev', 'Cherai'],
  ['the menu bar icon vanishes after hibernation', '~/code/batwatch', 'no Dock icon'], ['bump sparkle to the newest semver', '~/code/batwatch', 'Sparkle'], ['draw the melakarta wheel in svg', '~/code/raagbox', '72 melakarta'],
  ['debounce the pitch detection callback', '~/code/raagbox', 'YIN'], ['add a skeleton loader to the photos grid', '~/code/tidelog-web', 'Cloudflare R2'], ['tighten kerning on the headings', '~/code/meeranair.dev', 'Fraunces'],
  ['the celery beat keeps restarting itself', '~/work/mealmitra', 'Celery'], ['riders complain the bot is sluggish', '~/work/mealmitra', 'Telegram bot'], ['the encrypted zip upload throws a 403', '~/code/kirana-book', 'encrypted zip'],
  ['whatsapp reminder goes out twice, dedupe it', '~/code/kirana-book', '5th of every month'], ['escalation skips a person when daylight saving flips', '~/code/zenpager', 'Alerts escalate'], ['wire the runbook export to a zustand slice', '~/code/zenpager', 'runbook export'],
  ['put an animated pin on the bus location marker', '~/work/schoolbus', 'every 10 seconds'], ['samsung drivers see a white flash at boot', '~/work/schoolbus', 'Samsung M13'],
];
export const heldHere = [
  ['make the acknowledge button jiggle', '~/code/zenpager', 'acknowledge button'], ['the crescent logo is pixelated in the splash', '~/code/zenpager', 'crescent moon'], ['garmin import chokes on corrupted fit archives', '~/code/tidelog-api', 'Garmin'],
  ['cycle count shows NaN on hackintosh', '~/code/batwatch', 'IOKit'], ['swap the contact form for a modal wizard', '~/code/meeranair.dev', 'hello@meeranair.dev'], ['pausing a plan crashes the wizard', '~/work/mealmitra', 'pause a plan'],
  ['nuts icon is misaligned on tiny viewports', '~/work/mealmitra', 'nuts and gluten'], ['room migration explodes on upgrade', '~/code/kirana-book', 'Room'], ['the sepia gradient bands on oled', '~/code/raagbox', 'sepia'], ['fcm topics leak after unsubscribing zombies', '~/work/schoolbus', 'FCM topics'],
];
// Inside a project, but nothing it knows helps.
export const hereQuiet = [
  ['convert these callbacks to promises', '~/code/tidelog-web'], ['why does typescript complain about implicit any', '~/code/tidelog-web'], ['bump the eslint config', '~/code/zenpager'], ['squash the last three commits', '~/code/batwatch'], ['write a jest mock for fetch', '~/code/zenpager'],
  ['the css grid overflows on safari', '~/code/meeranair.dev'], ['extract this into a helper', '~/code/kirana-book'], ['add aria labels to the toolbar', '~/code/inkwell'], ['is there a race condition in here', '~/work/schoolbus'], ['profile the memory leak with instruments', '~/code/raagbox'],
  ['revert that', '~/work/mealmitra'], ['make the tooltip less ugly', '~/code/inkwell'], ['explain the stack trace', '~/work/mealmitra'], ['split this component in two', '~/code/tidelog-web'], ['use a reducer here', '~/code/zenpager'],
];
export const heldHereQuiet = [
  ['lint says prefer const', '~/code/tidelog-web'], ['give the function a better name', '~/code/raagbox'], ['the dropdown closes too early', '~/code/inkwell'], ['sort the array descending', '~/code/batwatch'], ['wrap it in a try catch', '~/work/schoolbus'],
  ['add a spinner while it loads', '~/code/meeranair.dev'], ['write jsdoc for the exported stuff', '~/code/kirana-book'], ['rebase onto the feature branch', '~/work/mealmitra'],
];

// Asking where the work stands: yes, and no.
export const standing = ['where was I', 'where were we?', 'what is left to do', "what's left", 'continue where we left off', 'what should I do next', 'pick up where I stopped', 'what was I doing yesterday', 'kahan tak hua tha', 'aage kya karna hai', 'what remains', "let's continue from last time",
  'catch me up', 'status of this project?', 'so what were we working on', 'any pending work?', 'kya baaki hai', 'resume from where codex stopped', 'what did I ask last', 'पिछली बार कहाँ रुके थे'];
export const notStanding = ['add a next button to the form', 'what is left padding in css', 'continue statement in python', 'where is the config file', 'the loop should continue on error', 'what should I name this variable', 'next js image component', 'show what is left of the string after trimming', 'resume pdf link is broken',
  'where was the bug introduced', 'what should I do next to the logo', 'write a story about a boy who was left behind', 'pending requests badge is wrong', 'align the title left', 'status code 404 page'];

// [open item, note, true: closes it · 'ask': offered · false: neither]
export const finished = [
  ['Next: finish the garage screen', 'The garage screen is finished', true], ['Write the case study about KiranaBook', 'The KiranaBook case study is written', true], ['Fix the timezone bug on dives after midnight', 'Fixed the timezone bug on dives after midnight', true], ['Send the invoice for November', 'November invoice sent', true],
  ['TODO: connect the login form', 'Login form is connected now', true], ['Next: build the settings page', 'Settings page is done', true], ['Deploy the relay to Fly', 'The relay is deployed to Fly', true], ['Need to translate the onboarding into Marathi', 'Onboarding is translated into Marathi', true],
  ['Record the violin samples in January', 'Recorded the violin samples', 'ask'], ['Next: test the garage screen on Android', 'The garage screen is finished', 'ask'], ['Send the invoice for November', 'October invoice sent', false], ['Fix the timezone bug on dives after midnight', 'The timezone bug is not fixed yet', false],
  ['Next: finish the garage screen', 'The garage screen will be finished by Friday', false], ['Next: finish the garage screen', 'The garage screen uses the dark palette', false], ['Notarise the build', 'The build takes four minutes', false], ['Write the runbook export', 'The runbook export is almost done', false],
];
// [what the brain says, what is said now, must stay findable as the old text]
export const changed = [
  ['The map uses Mapbox', 'The map dropped Mapbox and uses MapLibre', 'decision'], ['Ships with npm', 'Ships with pnpm now, npm is gone', 'fact'], ['Login works through magic links', 'Login works through passkeys, no longer through magic links', 'decision'], ['The API runs on Render', 'The API moved from Render to Fly', 'decision'],
  ['Invoices are sent as PDF by email', 'Invoices are no longer sent as PDF by email', 'rule'], ['Keep the free plan at 25 dives', 'Keep the free plan at 25 dives was scrapped, it is 10 now', 'decision'], ['Use Redux for state', 'Stopped using Redux for state, use Zustand', 'decision'], ['Charts are drawn with D3', 'Charts are drawn with Plot instead of D3', 'decision'],
];
export const sameThing = [['The map uses Mapbox', 'The map uses Mapbox'], ['Ships with pnpm, never npm', 'We ship with pnpm, never npm'], ['Backups run every night', 'Backups run every night to the external drive'], ['Prefers short answers', 'She prefers short answers'], ['Orders close at 9 pm', 'Orders close at 9 pm for the next day']];

// Two events are not one fact; two values of one fact are.
export const events = [['Fixed the login crash on 12 May', 'Fixed the login crash on 3 June'], ['Released version 2 on 4 March', 'Released version 3 on 9 April'], ['Met Anjali on 3 May', 'Met Anjali on 17 June'], ['Paid Ravi 4000 on 2 August', 'Paid Ravi 6500 on 1 September'], ['The server was restarted on Monday', 'The server was restarted on Thursday'], ['Sent the newsletter on 5 January', 'Sent the newsletter on 2 February'], ['Interviewed Kiran in March', 'Interviewed Kiran in October']];
export const facts = [['The launch is on 12 May', 'The launch is on 3 June'], ['Launch moved to 12 May', 'Launch moved to 3 June'], ['Rent is due on the 5th', 'Rent is due on the 10th'], ['Standup is on Monday', 'Standup is on Thursday'], ['The contract ends on 30 June', 'The contract ends on 31 August']];

// Said in a chat and saved by nobody: worth a question later, or not.
export const heard = ['No, use 200 MB not 500', 'no, make it blue instead of green', 'I said Tuesday, not Thursday', "that's wrong, the port is 4100", 'No, the client is Anjali, not Anita', 'From now on write tests first', 'not Mapbox, use MapLibre', 'actually the budget is 40000, not 30000', 'nahi, hara rang rakho, neela nahi', 'We decided to drop the web version', 'Remember that Suresh checks the Hindi copy', 'No. It should be sorted by date, not by name'];
export const unheard = ['I always forget which phone is charging', 'never mind, I found it', 'No, it still does not work', 'I never understood this part', 'no, the other one', 'Is it Tuesday, not Thursday?', 'No, wait, let me check first', 'I always wonder why it does that', 'it is not working', 'no worries, take your time', 'not sure, maybe later', 'No, I have not tried that yet', 'why is it not blue', 'this never happened before', 'I hate when the build breaks'];

// Tried and given up, against decisions that merely mention a change
export const dropped = [['Dropped the Slack bot, nobody used it', 'dropped'], ['We gave up on the barcode scanner because it was too slow', 'dropped'], ['Scrapped the referral program in May', 'dropped'], ['Tried Electron for the desktop app and abandoned it, too heavy', 'dropped'], ['Dropped Mapbox and uses MapLibre', 'decision'], ['Moved from Heroku to Hetzner', 'decision'], ['Drops open at 8 in the evening', 'fact'], ['Decided to charge monthly', 'decision']];

// A young brain: one project, a dozen notes. Rare words are cheap here, so noise is the danger.
export const young = ['Uses Mapbox for the map, token is in the vault', 'Next: finish the garage screen', 'Fix the map jumping on rotate', 'Routes are saved as GPX files', 'The convoy relay runs on Fly in Mumbai', 'Never show speed while riding', 'Dark theme only, amber accents', 'Fuel log keeps litres and rupees', 'Dropped voice chat, helmets drown it out', 'Tested on a Pixel 7', 'Login is by phone number', 'Asha draws the icons'];
export const youngHits = [['fix the map screen', 'Mapbox'], ['fix the map', 'Mapbox'], ['the garage list scrolls badly', 'garage screen'], ['export a route to strava', 'GPX'], ['relay timeouts on patchy networks', 'Fly in Mumbai'], ['add a speedometer with big speed digits', 'Never show speed'], ['try a light theme toggle', 'Dark theme'], ['fuel chart axis is upside down', 'litres'], ['add voice messages to the convoy', 'Dropped voice'], ['new icons for the tab bar', 'Asha'], ['login with google button', 'phone number'], ['where was I', 'garage screen']];
export const youngQuiet = ['fix the typo', 'fix the lint errors', 'write a test for this helper', 'the build fails with exit code 1', 'rename this function', 'make it faster', 'why does this return undefined', 'commit and push', 'add a comment here', 'show me the diff', 'use early returns', 'run it again', 'finish this function', 'explain this error', 'is this file used anywhere'];
