// test/roundtrip.test.js — §9.3 round-trip guarantee.
// export -> import -> export must be byte-identical on every fixture.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { toJSON } from '../src/io/export-json.js';
import { validateDocument } from '../src/model/validate.js';
import { migrate } from '../src/model/migrate.js';

const FIX = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures');
const fixtures = readdirSync(FIX).filter((n) => n.endsWith('.mindmap.json'));

for (const f of fixtures) {
  test(`round-trip byte-identical: ${f}`, () => {
    const raw = readFileSync(join(FIX, f), 'utf8');
    const parsed = JSON.parse(raw);

    // export #1 (canonical)
    const out1 = toJSON(parsed);

    // simulate import: migrate -> validate -> load
    const mig = migrate(JSON.parse(out1));
    assert.ok(mig.ok, `migrate failed: ${JSON.stringify(mig.errors)}`);
    const val = validateDocument(mig.doc);
    assert.ok(val.ok, `validate failed: ${JSON.stringify(val.errors)}`);

    // export #2
    const out2 = toJSON(val.doc);

    assert.equal(out2, out1, `re-export differs for ${f}`);
  });
}

test('unknown meta and top-level keys survive round-trip', () => {
  const raw = readFileSync(join(FIX, 'meta-keys.mindmap.json'), 'utf8');
  const parsed = JSON.parse(raw);
  const out = JSON.parse(toJSON(parsed));
  assert.deepEqual(out.meta, parsed.meta);
  assert.deepEqual(out.experimentalTopLevel, parsed.experimentalTopLevel);
});
