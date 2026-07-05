import assert from 'node:assert/strict';
import { it } from 'node:test';

import { serializeComposer, type ComposerValue } from './serialize';

const base: ComposerValue = {
  doc: {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Show ' },
          { type: 'mention', attrs: { id: 'avatar', label: '虚拟人' } },
          { type: 'text', text: ' holding ' },
          { type: 'mention', attrs: { id: 'product', label: '产品' } },
        ],
      },
    ],
  },
  refs: {
    product: { url: 'https://r2.example/uploads/u1/p.png' },
    avatar: { url: 'https://r2.example/uploads/u1/a.png' },
  },
  model: 'seedance-2.0-text-to-video',
  aspectRatio: '9:16',
  resolution: '720p',
  duration: 5,
};

it('flattens doc + mentions into promptText with stable @markers', () => {
  const out = serializeComposer(base);
  assert.equal(out.promptText, 'Show @虚拟人 holding @产品');
});

it('carries every generation setting without loss', () => {
  const out = serializeComposer(base);
  assert.equal(out.model, 'seedance-2.0-text-to-video');
  assert.equal(out.aspectRatio, '9:16');
  assert.equal(out.resolution, '720p');
  assert.equal(out.duration, 5);
});

it('emits one ref per uploaded role with its mention count', () => {
  const out = serializeComposer(base);
  assert.deepEqual(out.refs, [
    {
      role: 'product',
      url: 'https://r2.example/uploads/u1/p.png',
      mentions: 1,
    },
    {
      role: 'avatar',
      url: 'https://r2.example/uploads/u1/a.png',
      mentions: 1,
    },
  ]);
});

it('omits a role that has no uploaded image', () => {
  const out = serializeComposer({
    ...base,
    refs: { product: base.refs.product, avatar: null },
  });
  assert.deepEqual(
    out.refs.map((r) => r.role),
    ['product']
  );
});

it('counts the same role mentioned twice', () => {
  const twice: ComposerValue = {
    ...base,
    doc: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'mention', attrs: { id: 'product', label: '产品' } },
            { type: 'text', text: ' and again ' },
            { type: 'mention', attrs: { id: 'product', label: '产品' } },
          ],
        },
      ],
    },
  };
  const out = serializeComposer(twice);
  assert.equal(out.refs.find((r) => r.role === 'product')?.mentions, 2);
});

it('joins multiple paragraphs with newlines and trims edges', () => {
  const out = serializeComposer({
    ...base,
    doc: {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'line one' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'line two' }] },
      ],
    },
  });
  assert.equal(out.promptText, 'line one\nline two');
});
