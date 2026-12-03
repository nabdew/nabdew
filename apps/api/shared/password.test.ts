import assert from 'node:assert/strict';
import test from 'node:test';
import { isStrongPassword, validatePassword } from './password';

test('accepts a password with every required character class', () => {
  assert.equal(isStrongPassword('NabdewDemo!2026'), true);
  assert.deepEqual(validatePassword('NabdewDemo!2026'), []);
});

test('reports every missing requirement at once', () => {
  assert.deepEqual(validatePassword('short'), [
    'Use at least 12 characters.',
    'Add an uppercase letter.',
    'Add a number.',
    'Add a symbol.'
  ]);
});

test('rejects long passwords past the maximum', () => {
  assert.equal(isStrongPassword(`Aa1!${'x'.repeat(130)}`), false);
});
