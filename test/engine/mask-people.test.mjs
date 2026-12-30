// Phone numbers and email addresses: hidden in what a scan writes by itself, never by the mask that remember uses. All made up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { hidePeople, mask, maskAll, maskPiece } from '../../src/text.mjs';

test('phone numbers and email addresses of people are hidden', () => {
  for (const [t, want] of [['call +91 98765 00000 now', 'call [hidden: phone] now'], ['my number is 9876500000', 'my number is [hidden: phone]'], ['98765-00000', '[hidden: phone]'], ['(415) 555-0132', '[hidden: phone]'], ['415-555-0132', '[hidden: phone]'], ['+44 20 7946 0958', '[hidden: phone]'],
    ['phone is 022 2345 6789', 'phone is [hidden: phone]'], ['https://wa.me/919876500000', 'https://wa.me/[hidden: phone]'], ['write to asha.rao@kite.dev.', 'write to [hidden: email].'], ['asha at gmail dot com', '[hidden: email]']]) assert.equal(hidePeople(t), want);
});

test('other numbers and names stay', () => {
  for (const t of ['kite_1789132986', 'at 1789132986 ms', 'WhatsApp Image 2026-09-21 at 00.37.06', 'AWB 1490828374651', 'Order 408-7719263-5512349', 'menu_icon@2x.png', '20261229', '2026-12-29 10:20:30', 'kite@1.2.3', 'git@github.com:asha/kite.git', 'support@kite.dev', '9.9312, 76.2673', 'phone 1080 1920', 'https://x.example/status/9876543210123', 'Meeting ID 845 2210 9931'])
    assert.equal(hidePeople(t), t);
});

test('the general mask leaves them, so a person can save one on purpose', () => {
  const t = 'Asha is at asha.rao@kite.dev and +91 98765 00000'; assert.equal(mask(t), t); assert.doesNotMatch(maskAll(t), /asha\.rao|98765/);
});

test('a piece of a message hides what only the whole message gives away', () => {
  const whole = 'The wifi password is:\nLantern#42x\nPut it on the fridge'; assert.equal(maskPiece(whole, 'Lantern#42x'), '[hidden: secret]');
});
