import assert from 'node:assert/strict';
import test from 'node:test';
import { choice, optionalText, text } from './validation';

function form(entries: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) data.set(key, value);
  return data;
}

test('text trims and returns the value', () => {
  assert.equal(text(form({ name: '  Ada  ' }), 'name'), 'Ada');
});

test('text rejects empty and oversized values', () => {
  assert.throws(() => text(form({ name: '   ' }), 'name'));
  assert.throws(() => text(form({ name: 'x'.repeat(11) }), 'name', 10));
});

test('optionalText keeps an empty field empty', () => {
  assert.equal(optionalText(form({ bio: '' }), 'bio'), undefined);
  assert.equal(optionalText(form({}), 'bio'), undefined);
  assert.equal(optionalText(form({ bio: ' hello ' }), 'bio'), 'hello');
});

test('choice only allows the listed values', () => {
  assert.equal(choice(form({ role: 'admin' }), 'role', ['user', 'admin']), 'admin');
  assert.throws(() => choice(form({ role: 'owner' }), 'role', ['user', 'admin']));
});
