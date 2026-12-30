// Passwords the way people really type them, UPI IDs, card numbers, and the sentences beside them that are harmless. All made up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { findSecrets, mask } from '../../src/text.mjs';

const hidden = (t, v) => assert.ok(!mask(t).includes(v), `still there: ${t}`), left = (t) => assert.equal(mask(t), t);

test('a password in loose wording is hidden', () => {
  for (const [t, v] of [['this password u change to Mango@4821', 'Mango@4821'], ['this password u change to mangotree', 'mangotree'], ['change this password to river22moss', 'river22moss'], ['please change the password to Rivermoss and tell me', 'Rivermoss'],
    ['password is now kitesky', 'kitesky'], ['password now is Tr7plume', 'Tr7plume'], ['the new password will be Tr7plume', 'Tr7plume'], ['password i set is Tr7plume', 'Tr7plume'], ['the password that i use is Tr7plume', 'Tr7plume'], ['password should be Tr7plume', 'Tr7plume'],
    ['pass: rivermoss', 'rivermoss'], ['pass: Kettle22', 'Kettle22'], ['pass: 482193', '482193'], ['my pass is Tr7plume', 'Tr7plume'], ['pass is rivermoss', 'rivermoss'], ['pw: Tr7plume', 'Tr7plume'], ['pswd: rivermoss', 'rivermoss'], ['passwd is rivermoss ok', 'rivermoss'],
    ['make the password as rivermoss', 'rivermoss'], ['set pass to Tr7plume', 'Tr7plume'], ['password u can keep Mango@4821', 'Mango@4821'], ['use Tr7plume as password', 'Tr7plume'], ['Tr7plume! is the password', 'Tr7plume!'], ['password ko Tr7plume kar do', 'Tr7plume'],
    ['login with asha@kite.dev and Tr7plume@1', 'Tr7plume@1'], ['password: rivermoss please keep it', 'rivermoss']]) hidden(t, v);
});

test('talk about passwords is left alone', () => {
  for (const t of ['pass: 40 of 100', 'pass: all tests', 'tests pass: 1241, fail: 2', 'Pass: true', 'pass the salt', 'pass is fine', 'change the password to something you remember', 'The password is now optional', 'password should be strong', 'password will be sent by mail',
    'password now lives in the keychain', 'use a passkey as password', 'make the password field bigger', 'password change to magic link', 'change password to passkeys', 'the password should be changed', 'make the password reset flow faster', 'use SHA256 as password hash',
    'new password screen looks wrong', 'use email as password reset route', 'password page on iPhone15 is broken']) left(t);
});

test('the name of a secret is kept, only a value goes', () => {
  left('LINK_SECRET on the live server: changing it would log everyone out'); left('LINK_SECRET: changing it breaks old links');
  assert.equal(mask('LINK_SECRET=mangoing'), 'LINK_SECRET=[hidden: key]'); assert.match(mask('DB_PASSWORD: hunterzebra'), /^DB_PASSWORD: \[hidden/);
});

test('UPI IDs are hidden, emails and packages are not UPI IDs', () => {
  for (const [t, v] of [['pay me at asha.rao@okaxis', 'asha.rao'], ['asha@ybl please', 'asha@'], ['9876500000@paytm', '98765'], ['send to asha@upi.', 'asha@'], ['asha-1@oksbi, asha@ibl or asha@axl', 'asha'], ['upi id: asha-1@somebank', 'asha-1'], ['upi://pay?pa=asha@okicici&am=5', 'asha']]) hidden(t, v);
  for (const t of ['asha@example.org', 'asha@upi.example.org', 'npm i kite@latest', 'git@github.com', 'npm i @paytm/kite', 'thanks @paytm']) left(t);
});

test('a card number needs the start, the length and the check digit of one', () => {
  for (const t of ['card 4111 1111 1111 1111', 'visa 4242424242424242', '5500 0000 0000 0004', '3782 822463 10005']) assert.deepEqual(findSecrets(t).map((x) => x.kind), ['card number'], t);
  for (const t of ['0101010101010101010', '0 1 0 1 1 0 0 1 1 0 1 0 1 1 1 0', 'card bits 0000 0000 0000 0000', '1010 1010 1010 1010 1010', '4 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1', 'card 4111 1111 1111 1112', '10110011'.repeat(12)]) left(t);
});
