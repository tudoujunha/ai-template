import assert from 'node:assert/strict';
import { it } from 'node:test';

import { validateStudioRouting } from './settings-test-specs';

it('accepts a valid global priority + per-model overrides', () => {
  const r = validateStudioRouting({
    studio_provider_priority: JSON.stringify(['apimart', 'kie', 'evolink']),
    studio_provider_overrides: JSON.stringify({
      'happyhorse-1.1-text-to-video': ['kie', 'apimart', 'evolink'],
    }),
  });
  assert.equal(r.success, true);
});

it('accepts a valid global priority with no overrides', () => {
  const r = validateStudioRouting({
    studio_provider_priority: JSON.stringify(['apimart']),
  });
  assert.equal(r.success, true);
});

it('rejects an empty global priority', () => {
  const r = validateStudioRouting({});
  assert.equal(r.success, false);
  assert.match(r.message, /priority/i);
});

it('rejects malformed global priority JSON', () => {
  const r = validateStudioRouting({ studio_provider_priority: '[apimart' });
  assert.equal(r.success, false);
  assert.match(r.message, /JSON/i);
});

it('rejects a priority that is not an array', () => {
  const r = validateStudioRouting({
    studio_provider_priority: JSON.stringify({ apimart: 1 }),
  });
  assert.equal(r.success, false);
  assert.match(r.message, /array/i);
});

it('rejects an unknown provider in the global priority', () => {
  const r = validateStudioRouting({
    studio_provider_priority: JSON.stringify(['apimart', 'wavespeed']),
  });
  assert.equal(r.success, false);
  assert.match(r.message, /wavespeed/);
});

it('rejects overrides that are not a JSON object', () => {
  const r = validateStudioRouting({
    studio_provider_priority: JSON.stringify(['apimart']),
    studio_provider_overrides: JSON.stringify(['apimart']),
  });
  assert.equal(r.success, false);
  assert.match(r.message, /object/i);
});

it('rejects an unknown provider inside an override list', () => {
  const r = validateStudioRouting({
    studio_provider_priority: JSON.stringify(['apimart']),
    studio_provider_overrides: JSON.stringify({
      'seedance-2.0-text-to-video': ['kie', 'nope'],
    }),
  });
  assert.equal(r.success, false);
  assert.match(r.message, /seedance-2\.0-text-to-video/);
});
