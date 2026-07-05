import assert from 'node:assert/strict';
import { afterEach, it } from 'node:test';

import { ApimartProvider } from './apimart';
import { AIMediaType, AITaskStatus } from './types';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});
function mockFetch(handler: (url: string, init: any) => Response) {
  const calls: { url: string; init: any }[] = [];
  globalThis.fetch = (async (url: any, init: any) => {
    calls.push({ url: String(url), init });
    return handler(String(url), init);
  }) as any;
  return calls;
}
const json = (o: any, status = 200) =>
  new Response(JSON.stringify(o), {
    status,
    headers: { 'content-type': 'application/json' },
  });

it('generate posts to /v1/videos/generations and returns task id', async () => {
  const calls = mockFetch(() =>
    json({ code: 200, data: [{ status: 'submitted', task_id: 'task_x' }] })
  );
  const p = new ApimartProvider({ apiKey: 'k' });
  const r = await p.generate({
    params: {
      mediaType: AIMediaType.VIDEO,
      model: 'doubao-seedance-2.0',
      prompt: 'hi',
      options: { size: '16:9', resolution: '720p', duration: 5 },
    },
  });
  assert.match(calls[0].url, /\/v1\/videos\/generations$/);
  assert.equal(r.taskId, 'task_x');
  const body = JSON.parse(calls[0].init.body);
  assert.equal(body.model, 'doubao-seedance-2.0');
  assert.equal(body.size, '16:9');
});

it('query returns video url from real data.result.videos[].url[] shape (2026-07-01 实测)', async () => {
  // 真实完成响应(task_01KWE3… 原样):videos 是数组、url 也是数组。
  // 旧代码取 d.result.video_url(不存在)→ 空 videos;这条回归测试锁死修复。
  mockFetch(() =>
    json({
      code: 200,
      data: {
        id: 'task_x',
        status: 'completed',
        cost: 0.3948,
        result: {
          videos: [
            { expires_at: 1782971440, url: ['https://getapib.org/out.mp4'] },
          ],
        },
      },
    })
  );
  const p = new ApimartProvider({ apiKey: 'k' });
  const r = await p.query({ taskId: 'task_x', mediaType: AIMediaType.VIDEO });
  assert.equal(r.taskStatus, AITaskStatus.SUCCESS);
  assert.equal(
    r.taskInfo?.videos?.[0]?.videoUrl,
    'https://getapib.org/out.mp4'
  );
});

it('query still handles legacy flat result.video_url string', async () => {
  mockFetch(() =>
    json({
      code: 200,
      data: {
        id: 'task_x',
        status: 'completed',
        result: { video_url: 'https://v/out.mp4' },
      },
    })
  );
  const p = new ApimartProvider({ apiKey: 'k' });
  const r = await p.query({ taskId: 'task_x', mediaType: AIMediaType.VIDEO });
  assert.equal(r.taskStatus, AITaskStatus.SUCCESS);
  assert.equal(r.taskInfo?.videos?.[0]?.videoUrl, 'https://v/out.mp4');
});

it('HTTP 402 -> ProviderOutOfCreditsError', async () => {
  mockFetch(() =>
    json({ error: { code: 402, message: 'Insufficient account balance' } }, 402)
  );
  const p = new ApimartProvider({ apiKey: 'k' });
  await assert.rejects(
    () =>
      p.generate({
        params: {
          mediaType: AIMediaType.VIDEO,
          model: 'doubao-seedance-2.0',
          prompt: 'hi',
        },
      }),
    (e: any) =>
      e.name === 'ProviderOutOfCreditsError' && e.provider === 'apimart'
  );
});

it('HTTP 200 body error.code:402 -> ProviderOutOfCreditsError (not "no task id")', async () => {
  // APImart can answer 200 with an error envelope. Must still trigger failover
  // instead of falling through to a generic "no task id" Error.
  mockFetch(() =>
    json({ error: { code: 402, message: 'Insufficient account balance' } }, 200)
  );
  const p = new ApimartProvider({ apiKey: 'k' });
  await assert.rejects(
    () =>
      p.generate({
        params: {
          mediaType: AIMediaType.VIDEO,
          model: 'doubao-seedance-2.0',
          prompt: 'hi',
        },
      }),
    (e: any) =>
      e.name === 'ProviderOutOfCreditsError' && e.provider === 'apimart'
  );
});
