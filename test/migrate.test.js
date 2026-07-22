// test/migrate.test.js — §4.4 migration.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { migrate } from '../src/model/migrate.js';
import { validateDocument } from '../src/model/validate.js';
import { createDocument, CURRENT_VERSION } from '../src/model/schema.js';

const FIX = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures');

test('a current-version doc passes through migrate unchanged in version', () => {
  const d = createDocument({ title: 't' });
  const r = migrate(d);
  assert.ok(r.ok);
  assert.equal(r.doc.version, CURRENT_VERSION);
});

test('legacy v1 fixture migrates to v2 and validates', () => {
  const v1 = JSON.parse(readFileSync(join(FIX, 'legacy-v1.json'), 'utf8'));
  assert.equal(v1.version, 1);
  const r = migrate(v1);
  assert.ok(r.ok, `migrate failed: ${JSON.stringify(r.errors)}`);
  assert.equal(r.doc.version, CURRENT_VERSION);
  assert.ok(validateDocument(r.doc).ok, 'migrated doc must validate');
});

test('rejects a version newer than current', () => {
  const d = createDocument({ title: 't' });
  d.version = CURRENT_VERSION + 5;
  const r = migrate(d);
  assert.equal(r.ok, false);
});

test('rejects a non-integer version', () => {
  const r = migrate({ version: 'x' });
  assert.equal(r.ok, false);
});
