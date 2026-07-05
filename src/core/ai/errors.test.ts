import assert from 'node:assert/strict';
import { it } from 'node:test';

import { ProviderOutOfCreditsError, ProviderRetryableError } from './errors';

it('carries provider name and is an Error', () => {
  const e = new ProviderOutOfCreditsError('apimart', 'insufficient balance');
  assert.ok(e instanceof Error);
  assert.equal(e.provider, 'apimart');
  assert.match(e.message, /apimart/);
  assert.match(e.message, /insufficient balance/);
});

it('retryable is a distinct type', () => {
  const e = new ProviderRetryableError('kie', 'HTTP 500');
  assert.ok(e instanceof ProviderRetryableError);
  assert.ok(!(e instanceof ProviderOutOfCreditsError));
  assert.equal(e.provider, 'kie');
});
