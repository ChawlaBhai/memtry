// Made-up secrets in the ways people write them, and harmless texts that look alike. Written before the rule was changed.
//   node test/engine/secret-shapes.mjs [-v]
import { fileURLToPath } from 'node:url';
import { mask } from '../../src/text.mjs';
let seed = 41; const pick = (s) => s[((seed = (seed * 48271) % 2147483647) >>> 9) % s.length];
const rnd = (n, set) => Array.from({ length: n }, () => pick(set)).join('');
const L = 'abcdefghijkmnopqrstuvwxyz', D = '23456789', ANY = L + L.toUpperCase() + D, LOW = L + D, HEX = '0123456789abcdef';
const any = (n) => rnd(n - 3, ANY) + 'q7K', low = (n) => rnd(n - 2, LOW) + 'k4', hex = (n) => rnd(n - 2, HEX) + 'c9', uuid = () => [8, 4, 4, 4, 12].map((n) => hex(n)).join('-');
const k = (before, value, after = '') => [`${before}${value}${after}`, value];

export const secrets = [
  k('API KEY - ', any(32)), k('API KEY – ', any(28)), k('api key — ', low(40)), k('API KEY\n', any(36)), k('API KEY\n\n', low(32)), k('Api key-', any(24)), k('API KEY → ', any(30)), k('api key -> ', low(24)), k('API KEY >> ', any(26)), k('API KEY - "', any(32), '"'),
  k('API KEY - `', low(32), '`'), k('api key ', any(32)), k('API key (production) - ', any(32)), k('Openai key - ', any(40)), k('API KEYS:\n- ', any(32)), k('API KEY - ', hex(32)), k('API KEY - ', uuid()), k('secret key - ', hex(64)), k('Client Secret - ', any(22)), k('client secret\n', low(36)),
  k('access token - ', low(30)), k('Token – ', any(20)), k('token\n', hex(40)), k('Bearer token - ', any(48)), k('bot token → ', any(35)), k('Auth Token - ', hex(32), '\nAccount SID - see dashboard'), k('meri api key hai ', any(28)), k('api key ye hai ', low(32)), k('key hai - ', any(32)), k('my key is ', any(20), ' for the maps thing'),
  k('password - Mango', '#4821x').map((x, i) => (i ? 'Mango#4821x' : x)), k('Password\n', 'tR9!vexil'), k('pass - ', 'Kettle@2291'), k('pwd – ', 'blue7Lamp'), k('wifi password -> ', 'chai4friends'), k('password is ', 'Orbit_88pp'), k('webhook secret - ', any(26)), k('API_KEY - ', any(32)), k('MAPS_API_KEY\n', any(39)), k('private key - ', hex(64)),
  k('use this gsk_', any(48)), k('xai-', any(60)), k('pplx-', any(44)), k('r8_', any(36)), k('dop_v1_', hex(64)), k('shpat_', hex(32)), k('sk-or-v1-', hex(64)), k('lin_api_', any(38)), k('ntn_', any(42)), k('figd_', any(38)), k('dckr_pat_', any(26)), k('nvapi-', any(60)), k('tvly-', any(30)), k('key-', hex(32)), k('glsa_', any(32)), k('sk_', hex(48)), k('dapi', hex(32)), k('ATATT3x', any(80)), k('EAAG', any(90)), k('pypi-', any(80)),
  k('API KEY - ', any(16), ' (rotate it later)'), k('Here are the keys.\nTest: ', any(32), '\nLive: later'), k('API key :- ', any(32)), k('api key = ', low(32)), k('key 👉 ', any(32)), k('"apiKey" : "', any(24), '"'),
];
export const harmless = [
  'API key - rotated last week', 'API keys - see 1Password', 'api key - ask Ravi for it', 'API KEY\nWe need one before Friday', 'token - 600 per session', 'Token budget – 128000', 'token count: 128000', 'password - at least 12 characters', 'Password\nreset page needs a redesign', 'password - reset flow v2',
  'secret - santa party on 24 December', 'client secret - stored in the keychain', 'Token → JSON Web Token', 'key - value store', 'The key - Ctrl+Shift+P', 'key takeaway - 3x faster', 'key file - id_ed25519.pub', 'private key - never commit it', 'access token - expires after 15 minutes', 'key insight - users2023 table is unused',
  `Commit ${hex(40)} broke the build`, `reverted in ${hex(7)}`, `git show ${hex(12)}`, `sha256 ${hex(64)}`, `md5 of the zip is ${hex(32)}`, `Order id is ${uuid()}`, `session id - ${uuid()}`, `chat ${uuid()}.jsonl`, `/Users/me/.cache/${hex(32)}/blob`, `sha512-${any(60)}== integrity in the lockfile`,
  'IMG_20260412_183455.jpg', 'Screenshot 2026-12-14 at 18.22.07.png', 'VID-20261209-WA0014.mp4', 'final_v3_export_1080p60_h264.mov', 'NotoSansDevanagari-SemiBoldItalic.ttf', 'com.example.kirana.ReminderBroadcastReceiver', 'handleUserAuthenticationTokenRefresh2', 'AVAudioSessionCategoryPlayAndRecord', 'react-native-reanimated-carousel@4.0.2', 'keyboardWillShowNotificationHandlerV2',
  'Phone is a Samsung SM-S901E', 'tested on Redmi 9A M2006C3LG', 'iPhone15,3 with iOS 17.4.1', 'MacBookPro18,3', 'Order number 408-7719263-5512349', 'Tracking AWB 1490828374651', 'Invoice INV-2026-004417', 'PNR 4521893076', 'Flight 6E-2134 on 12 March', 'GST 32ABCDE1234F1Z5',
  'dpl_ deployment is live on Vercel', 'bucket tidelog-media-prod-2026', 'model claude-opus-5-20261104', 'https://example.com/posts/how-to-choose-an-api-key-2026', 'https://youtu.be/dQw4w9WgXcQ', 'colour token - brand-500', 'design tokens - spacing-4, radius-8', 'monkey - banana42 game level', 'Turkey - Istanbul2026 trip', 'hockey – team2026 finals', 'the pin - drops on the map at 9.9312, 76.2673', 'pass - 40 marks out of 100',
];
export const caught = secrets.map(([t, v]) => [!mask(t).includes(v), t]), clean = harmless.map((t) => [mask(t) === t, t, mask(t)]);
export const count = (l) => l.filter((x) => x[0]).length;
if (process.argv[1] === fileURLToPath(import.meta.url)) { console.log(`Secrets hidden ${count(caught)}/${caught.length}, harmless texts left alone ${count(clean)}/${clean.length}`); if (process.argv.includes('-v')) for (const x of [...caught, ...clean]) if (!x[0]) console.log('  ', JSON.stringify(x.slice(1))); }
