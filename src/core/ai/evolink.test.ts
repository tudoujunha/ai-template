import assert from 'node:assert/strict';
import { afterEach, it } from 'node:test';

import { EvolinkProvider } from './evolink';
import { AIMediaType, AITaskStatus } from './types';

const realFetch = globalThis.fetch;

type FetchCall = { url: string; init: any };

function mockFetch(handler: (url: string, init: any) => any): FetchCall[] {
  const calls: FetchCall[] = [];
  globalThis.fetch = (async (url: any, init: any) => {
    calls.push({ url: String(url), init });
    return handler(String(url), init);
  }) as any;
  return calls;
}

function jsonResponse(
  obj: unknown,
  { ok = true, status = 200 }: { ok?: boolean; status?: number } = {}
) {
  return { ok, status, text: async () => JSON.stringify(obj) } as any;
}

afterEach(() => {
  globalThis.fetch = realFetch;
});

it('generate posts to /v1/videos/generations with bearer auth and minimal body', async () => {
  const calls = mockFetch(() =>
    jsonResponse({ id: 'task-unified-1-abc', status: 'pending' })
  );
  const provider = new EvolinkProvider({ apiKey: 'sk-test' });

  const res = await provider.generate({
    params: {
      mediaType: AIMediaType.VIDEO,
      model: 'seedance-2.0-text-to-video',
      prompt: 'a red cube spinning',
      options: {
        duration: 4,
        quality: '480p',
        aspect_ratio: '16:9',
        generate_audio: false,
        content_filter: true,
      },
    },
  });

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.evolink.ai/v1/videos/generations');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer sk-test');
  assert.deepEqual(JSON.parse(calls[0].init.body), {
    model: 'seedance-2.0-text-to-video',
    prompt: 'a red cube spinning',
    duration: 4,
    quality: '480p',
    aspect_ratio: '16:9',
    generate_audio: false,
    content_filter: true,
  });
  assert.equal(res.taskId, 'task-unified-1-abc');
  assert.equal(res.taskStatus, AITaskStatus.PENDING);
});

it('maps image_input to image_urls and only forwards https callback urls', async () => {
  const calls = mockFetch(() => jsonResponse({ id: 't1', status: 'pending' }));
  const provider = new EvolinkProvider({ apiKey: 'k' });

  await provider.generate({
    params: {
      mediaType: AIMediaType.VIDEO,
      model: 'seedance-2.0-image-to-video',
      prompt: 'x',
      options: { image_input: ['https://img/a.png'] },
      callbackUrl: 'http://localhost:3000/cb',
    },
  });
  let body = JSON.parse(calls[0].init.body);
  assert.deepEqual(body.image_urls, ['https://img/a.png']);
  assert.equal(body.callback_url, undefined); // localhost is skipped

  await provider.generate({
    params: {
      mediaType: AIMediaType.VIDEO,
      model: 'happyhorse-1.0-text-to-video',
      prompt: 'x',
      callbackUrl: 'https://example.com/cb',
    },
  });
  body = JSON.parse(calls[1].init.body);
  assert.equal(body.callback_url, 'https://example.com/cb');
});

it('throws when model or prompt is missing', async () => {
  const provider = new EvolinkProvider({ apiKey: 'k' });
  await assert.rejects(
    () =>
      provider.generate({
        params: { mediaType: AIMediaType.VIDEO, model: '', prompt: 'x' },
      }),
    /model is required/
  );
  await assert.rejects(
    () =>
      provider.generate({
        params: { mediaType: AIMediaType.VIDEO, model: 'm', prompt: '' },
      }),
    /prompt is required/
  );
});

it('surfaces the api error message on a non-2xx create', async () => {
  mockFetch(() =>
    jsonResponse(
      {
        error: { code: 'insufficient_credits', message: 'not enough credits' },
      },
      { ok: false, status: 402 }
    )
  );
  const provider = new EvolinkProvider({ apiKey: 'k' });
  await assert.rejects(
    () =>
      provider.generate({
        params: { mediaType: AIMediaType.VIDEO, model: 'm', prompt: 'x' },
      }),
    /not enough credits/
  );
});

it('maps HTTP 402 to ProviderOutOfCreditsError', async () => {
  mockFetch(
    () =>
      new Response(
        JSON.stringify({ error: { message: 'Insufficient quota' } }),
        { status: 402 }
      )
  );
  const provider = new EvolinkProvider({ apiKey: 'k' });
  await assert.rejects(
    () =>
      provider.generate({
        params: {
          mediaType: AIMediaType.VIDEO,
          model: 'seedance-2.0-text-to-video',
          prompt: 'hi',
        },
      }),
    (e: any) =>
      e.name === 'ProviderOutOfCreditsError' && e.provider === 'evolink'
  );
});

it('maps HTTP 500 to ProviderRetryableError', async () => {
  mockFetch(() => new Response('boom', { status: 500 }));
  const provider = new EvolinkProvider({ apiKey: 'k' });
  await assert.rejects(
    () =>
      provider.generate({
        params: {
          mediaType: AIMediaType.VIDEO,
          model: 'seedance-2.0-text-to-video',
          prompt: 'hi',
        },
      }),
    (e: any) => e.name === 'ProviderRetryableError'
  );
});

it('query maps statuses and extracts the video url when completed', async () => {
  const provider = new EvolinkProvider({ apiKey: 'k' });

  mockFetch(() =>
    jsonResponse({ id: 't', status: 'processing', progress: 40 })
  );
  let r = await provider.query({ taskId: 't', mediaType: AIMediaType.VIDEO });
  assert.equal(r.taskStatus, AITaskStatus.PROCESSING);

  mockFetch(() =>
    jsonResponse({
      id: 't',
      status: 'completed',
      progress: 100,
      results: ['https://cdn.evolink/out.mp4'],
      created: 1761313744,
    })
  );
  r = await provider.query({ taskId: 't', mediaType: AIMediaType.VIDEO });
  assert.equal(r.taskStatus, AITaskStatus.SUCCESS);
  assert.equal(
    r.taskInfo?.videos?.[0]?.videoUrl,
    'https://cdn.evolink/out.mp4'
  );

  mockFetch(() =>
    jsonResponse({
      id: 't',
      status: 'failed',
      error: { code: 'content_policy_violation', message: 'blocked' },
    })
  );
  r = await provider.query({ taskId: 't', mediaType: AIMediaType.VIDEO });
  assert.equal(r.taskStatus, AITaskStatus.FAILED);
  assert.equal(r.taskInfo?.errorCode, 'content_policy_violation');
  assert.equal(r.taskInfo?.errorMessage, 'blocked');
});

it('treats an unknown status as processing instead of throwing', async () => {
  mockFetch(() => jsonResponse({ id: 't', status: 'weird_state' }));
  const provider = new EvolinkProvider({ apiKey: 'k' });
  const r = await provider.query({ taskId: 't', mediaType: AIMediaType.VIDEO });
  assert.equal(r.taskStatus, AITaskStatus.PROCESSING);
});

it('getBalance reads token + user credits from /v1/credits', async () => {
  const calls = mockFetch(() =>
    jsonResponse({
      data: {
        token: {
          remaining_credits: 99.5,
          used_credits: 0.5,
          unlimited_credits: false,
        },
        user: { remaining_credits: 1095.4, used_credits: 135.9 },
      },
      success: true,
    })
  );
  const provider = new EvolinkProvider({ apiKey: 'k' });
  const b = await provider.getBalance();
  assert.match(calls[0].url, /\/v1\/credits$/);
  assert.equal(calls[0].init.method, 'GET');
  assert.equal(b['Token remaining'], '99.5');
  assert.equal(b['Token used'], '0.5');
  assert.equal(b['User remaining'], '1,095.4');
});

it('rewrites video urls via saveFiles when customStorage is on', async () => {
  mockFetch(() =>
    jsonResponse({
      id: 't',
      status: 'completed',
      results: ['https://orig/a.mp4'],
    })
  );
  const saveFiles = async (files: any[]) =>
    files.map((f) => ({ ...f, url: `https://cdn/${f.index}.mp4` }));
  const provider = new EvolinkProvider({
    apiKey: 'k',
    customStorage: true,
    saveFiles,
  });
  const r = await provider.query({ taskId: 't', mediaType: AIMediaType.VIDEO });
  assert.equal(r.taskInfo?.videos?.[0]?.videoUrl, 'https://cdn/0.mp4');
});

it('generate routes IMAGE mediaType to /v1/images/generations with image params', async () => {
  const calls = mockFetch(() =>
    jsonResponse({ id: 'img-task-1', status: 'pending' })
  );
  const provider = new EvolinkProvider({ apiKey: 'sk-test' });

  await provider.generate({
    params: {
      mediaType: AIMediaType.IMAGE,
      model: 'gpt-image-2',
      prompt: 'a red cube',
      options: { size: '16:9', resolution: '1K', n: 1 },
    },
  });

  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /\/v1\/images\/generations$/);
  const body = JSON.parse(calls[0].init.body);
  assert.equal(body.model, 'gpt-image-2');
  assert.equal(body.size, '16:9');
  assert.equal(body.resolution, '1K');
  assert.equal(body.n, 1);
});

it('generate still routes VIDEO mediaType to /v1/videos/generations', async () => {
  const calls = mockFetch(() =>
    jsonResponse({ id: 'vid-task-1', status: 'pending' })
  );
  const provider = new EvolinkProvider({ apiKey: 'sk-test' });
  await provider.generate({
    params: {
      mediaType: AIMediaType.VIDEO,
      model: 'seedance-2.0-text-to-video',
      prompt: 'hi',
    },
  });
  assert.match(calls[0].url, /\/v1\/videos\/generations$/);
});
