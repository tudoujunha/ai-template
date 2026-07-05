import assert from 'node:assert/strict';
import { afterEach, it } from 'node:test';

import { KieProvider } from './kie';
import { AIMediaType, AITaskStatus } from './types';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});
function mockFetch(h: (url: string, init: any) => Response) {
  const calls: { url: string; init: any }[] = [];
  globalThis.fetch = (async (u: any, i: any) => {
    calls.push({ url: String(u), init: i });
    return h(String(u), i);
  }) as any;
  return calls;
}
const json = (o: any, status = 200) =>
  new Response(JSON.stringify(o), {
    status,
    headers: { 'content-type': 'application/json' },
  });

it('generate posts createTask with nested input and prompt', async () => {
  const calls = mockFetch(() =>
    json({ code: 200, msg: 'success', data: { taskId: 'kt_1' } })
  );
  const p = new KieProvider({ apiKey: 'k' });
  const r = await p.generate({
    params: {
      mediaType: AIMediaType.VIDEO,
      model: 'bytedance/seedance-2',
      prompt: 'hi',
      options: { resolution: '720p', aspect_ratio: '9:16', duration: 5 },
    },
  });
  assert.match(calls[0].url, /\/api\/v1\/jobs\/createTask$/);
  const body = JSON.parse(calls[0].init.body);
  assert.equal(body.model, 'bytedance/seedance-2');
  assert.equal(body.input.prompt, 'hi');
  assert.equal(body.input.resolution, '720p');
  assert.equal(r.taskId, 'kt_1');
});

it('query parses resultJson.resultUrls on success', async () => {
  mockFetch(() =>
    json({
      code: 200,
      data: {
        taskId: 'kt_1',
        state: 'success',
        resultJson: JSON.stringify({ resultUrls: ['https://v/out.mp4'] }),
      },
    })
  );
  const p = new KieProvider({ apiKey: 'k' });
  const r = await p.query({ taskId: 'kt_1', mediaType: AIMediaType.VIDEO });
  assert.equal(r.taskStatus, AITaskStatus.SUCCESS);
  assert.equal(r.taskInfo?.videos?.[0]?.videoUrl, 'https://v/out.mp4');
});

it('envelope code 402 -> ProviderOutOfCreditsError', async () => {
  mockFetch(() => json({ code: 402, msg: 'Insufficient Credits', data: null }));
  const p = new KieProvider({ apiKey: 'k' });
  await assert.rejects(
    () =>
      p.generate({
        params: {
          mediaType: AIMediaType.VIDEO,
          model: 'bytedance/seedance-2',
          prompt: 'hi',
        },
      }),
    (e: any) => e.name === 'ProviderOutOfCreditsError' && e.provider === 'kie'
  );
});
