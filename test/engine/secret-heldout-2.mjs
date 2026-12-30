// A second set the rules were not written against. Made up; run it, don't tune on it. node cli/test/engine/secret-heldout-2.mjs
const A = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
let seed = 5521;
const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const r = (n, a = A) => Array.from({ length: n }, () => a[Math.floor(rnd() * a.length)]).join(''), hex = (n) => r(n, '0123456789abcdef');
const S = (t, v) => ({ t: t.replace('§', () => v), v });
export const secrets = [
  S('deploy with sshpass -p § scp build.zip deploy@10.1.1.9:/srv', 'Lantern!42'), S("mysqldump -h db.local -u kite -p'§' kites > dump.sql", 'Monsoon#88'), S('mysql -ukite -p§ -h 10.0.0.2', 'riverStone9'),
  S('redis-cli -p 6380 -a "§" info', 'cacheMe!If2'), S('echo ok && docker login registry.kite.dev -u ci -p §', 'Bamboo$Pole7'), S('podman login --username ci --password § quay.io', 'Harbour77x'),
  S('I just reset the router password to § last night', 'Kettle#5521'), S('the gmail password has been changed to §', 'Orchid_1987!'), S('the password over there is §, tell the guys', 'Mithai@221'), S('admin password was updated to § yesterday', 'Quilt9Lamp'),
  S('Contraseña del wifi: §', 'Paella*77'), S('le mot de passe est §', 'Fromage9!x'), S('Das Passwort ist §', 'Brezel_2207'), S('a senha é §', 'Coxinha#31'),
  S('atm card pin is §', '4471'), S('garage door code: §', '90417'), S('code for the front gate is §', '5528'), S('the safe combination is §', '731945'),
  S('runner token §', 'glrt-' + r(26)), S('§ in the pipeline', 'bkua_' + hex(40)), S('new relic §', 'NRAK-' + r(27, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789')), S('gem push with §', 'rubygems_' + hex(48)), S('LANGSMITH § here', 'lsv2_sk_' + hex(32) + '_' + hex(10)),
  S('curl https://api.telegram.org/bot§/sendMessage', r(9, '123456789') + ':AAE' + r(32)), S('post to https://kite.webhook.office.com/webhookb2/§', hex(8) + '-1111-2222-3333-' + hex(12) + '/IncomingWebhook/' + hex(32)),
  S('send it to GB82 WEST § please', '1234 5698 7654 32'), S('IBAN: §', 'FR1420041010050500013M02606'), S('salary goes to a/c no. §, SBI', '30412288765'), S('My bank account number is §', '112233445566'),
];
export const harmless = [
  'The password was changed to a longer one', 'Reset the password to something you remember', 'Passwords changed to passkeys in March', 'The password there is optional', 'docker login works again after the restart', 'mysql -u root -p asks for it on the next line', 'mysql -P 3307 -h 127.0.0.1 -u kite kites',
  'redis-cli -p 6380 ping', 'The door code changed in 2024', 'Gate code review is on Tuesday', 'La contraseña es obligatoria', 'Das Passwort ist falsch', 'Le mot de passe est requis', 'ATM pin field takes 4 digits', 'Pin code of the Kochi shop is 682001',
  'OPENAI_API_KEY=insert-your-key-here', 'JWT_SECRET=replace-me', 'password: change-this', 'const token = request.headers.authorization', 'password = this.state.password', 'secret = config.auth.secret', 'mongodb://user:pass@localhost:27017/kites',
  'USDC lives at 0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', 'Account number format is 12 digits', 'The account has 1200000 followers', 'Bank holiday on 26 January', 'Order GB2026ABCD1234 shipped', 'IBAN field is checked before saving', 'The combination of red and blue wins', 'Safe area inset is 44 px', 'Backup codes page needs a print button', 'Salt goes in last, about 200 grams',
];
if (process.argv[1]?.endsWith('secret-heldout-2.mjs')) {
  const { mask, findSecrets } = await import('../../src/text.mjs');
  const miss = secrets.filter((x) => mask(x.t).includes(x.v)), wrong = harmless.filter((t) => findSecrets(t).length);
  console.log(`second unseen secrets: ${secrets.length - miss.length}/${secrets.length}, harmless left alone: ${harmless.length - wrong.length}/${harmless.length}`);
  if (process.argv.includes('-v')) for (const x of [...miss.map((m) => `missed: ${m.t}`), ...wrong.map((t) => `wrong: ${mask(t)}`)]) console.log(x);
}
