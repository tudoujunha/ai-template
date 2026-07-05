import assert from 'node:assert/strict';
import { it } from 'node:test';

import {
  buildEvolinkOptions,
  findModel,
  providersFor,
  VIDEO_MODELS,
} from './video-models';

// 只需 buildEvolinkOptions 读取的字段(结构子集,不依赖 GenerationValue 的演进)
const baseValue = { aspectRatio: '9:16', duration: 15, resolution: '720p' };
// 多供应商 buildOptions 用例(duration 8,与上面区分)
const baseValue8 = { aspectRatio: '9:16', duration: 8, resolution: '720p' };

it('exposes all 16 video models with unique ids', () => {
  assert.equal(VIDEO_MODELS.length, 16);
  const ids = new Set(VIDEO_MODELS.map((m) => m.id));
  assert.equal(ids.size, 16);
  assert.ok(findModel('seedance-2.0-text-to-video'));
  assert.equal(findModel('nope'), undefined);
});

it('has 16 models incl. mini ×3 and happyhorse-1.1 ×3', () => {
  assert.equal(VIDEO_MODELS.length, 16);
  assert.ok(findModel('seedance-2.0-mini-text-to-video'));
  assert.ok(findModel('seedance-2.0-mini-image-to-video'));
  assert.ok(findModel('seedance-2.0-mini-reference-to-video'));
  assert.ok(findModel('happyhorse-1.1-text-to-video'));
  assert.ok(findModel('happyhorse-1.1-image-to-video'));
  assert.ok(findModel('happyhorse-1.1-reference-to-video'));
});

it('seedance models bind all three providers', () => {
  const m = findModel('seedance-2.0-text-to-video')!;
  assert.deepEqual(providersFor(m).sort(), ['apimart', 'evolink', 'kie']);
  assert.equal(m.providers.kie!.model, 'bytedance/seedance-2');
  assert.equal(m.providers.apimart!.model, 'doubao-seedance-2.0');
});

it('mini caps top out at 720p (no 1080p)', () => {
  const m = findModel('seedance-2.0-mini-text-to-video')!;
  assert.equal(m.capabilities.resolutions.includes('1080p'), false);
  assert.deepEqual(m.capabilities.resolutions, ['480p', '720p']);
});

it('evolink buildOptions maps resolution->quality, sends aspect when supported', () => {
  const m = findModel('seedance-2.0-mini-text-to-video')!;
  const opts = m.providers.evolink!.buildOptions(baseValue8, {});
  assert.equal(opts.quality, '720p');
  assert.equal(opts.aspect_ratio, '9:16');
  assert.equal(opts.duration, 8);
});

it('apimart buildOptions uses size + correct casing; i2v single image -> first_frame_image (happyhorse)', () => {
  const hh = findModel('happyhorse-1.0-image-to-video')!;
  const opts = hh.providers.apimart!.buildOptions(
    { aspectRatio: '16:9', duration: 5, resolution: '1080p' },
    { imageUrls: ['https://r2/x.png'] }
  );
  assert.equal(opts.resolution, '1080P'); // happyhorse 大写 P
  assert.equal(opts.first_frame_image, 'https://r2/x.png');
});

it('kie buildOptions returns nested input fields (first_frame_url for i2v)', () => {
  const m = findModel('seedance-2.0-image-to-video')!;
  const input = m.providers.kie!.buildOptions(baseValue8, {
    imageUrls: ['https://r2/a.png'],
  });
  assert.equal(input.resolution, '720p');
  assert.equal(input.aspect_ratio, '9:16');
  assert.equal(input.first_frame_url, 'https://r2/a.png');
});

// kie 官方文档(docs.kie.ai/market/happyhorse-1-1/*,字面 JSON 示例)校正:
// i2v 必填字段是 image_urls(复数数组,maxItems 1),不是 image_url。
it('kie happyhorse i2v uses image_urls array (not image_url / seedance first_frame_url)', () => {
  const m = findModel('happyhorse-1.1-image-to-video')!;
  const input = m.providers.kie!.buildOptions(baseValue8, {
    imageUrls: ['https://r2/hh.png'],
  });
  assert.deepEqual(input.image_urls, ['https://r2/hh.png']);
  assert.equal('image_url' in input, false);
  assert.equal('first_frame_url' in input, false);
});

// r2v 必填字段是 reference_image(单数名、数组值,max 9),不是 reference_images。
it('kie happyhorse r2v uses reference_image singular name (not reference_images / seedance reference_image_urls)', () => {
  const m = findModel('happyhorse-1.1-reference-to-video')!;
  const input = m.providers.kie!.buildOptions(baseValue8, {
    imageUrls: ['https://r2/a.png', 'https://r2/b.png'],
  });
  assert.deepEqual(input.reference_image, [
    'https://r2/a.png',
    'https://r2/b.png',
  ]);
  assert.equal('reference_images' in input, false);
  assert.equal('reference_image_urls' in input, false);
});

it('kie seedance r2v keeps reference_image_urls (distinct from happyhorse)', () => {
  const m = findModel('seedance-2.0-reference-to-video')!;
  const input = m.providers.kie!.buildOptions(baseValue8, {
    imageUrls: ['https://r2/a.png'],
    videoUrls: ['https://r2/v.mp4'],
  });
  assert.deepEqual(input.reference_image_urls, ['https://r2/a.png']);
  assert.deepEqual(input.reference_video_urls, ['https://r2/v.mp4']);
  assert.equal('reference_images' in input, false);
});

it('happyhorse aspect ratios are the 3-provider intersection (5, apimart-limited)', () => {
  // apimart happyhorse 只支持 16:9/9:16/1:1/4:3/3:4(research §2);交集后不得向用户暴露 apimart 不支持的画幅
  const expected = ['16:9', '9:16', '1:1', '4:3', '3:4'];
  for (const id of [
    'happyhorse-1.0-text-to-video',
    'happyhorse-1.0-reference-to-video',
    'happyhorse-1.1-text-to-video',
    'happyhorse-1.1-reference-to-video',
  ]) {
    const m = findModel(id)!;
    assert.deepEqual(m.capabilities.aspectRatios, expected, id);
    for (const bad of ['4:5', '5:4', '9:21', '21:9']) {
      assert.equal(
        m.capabilities.aspectRatios.includes(bad),
        false,
        `${id}:${bad}`
      );
    }
  }
});

it('t2v: sends prompt+quality+aspect+duration, no image_urls, no n', () => {
  const model = findModel('seedance-2.0-text-to-video')!;
  const opts = buildEvolinkOptions(model, baseValue, {});
  assert.equal(opts.quality, '720p');
  assert.equal(opts.aspect_ratio, '9:16');
  assert.equal(opts.duration, 15);
  assert.equal('image_urls' in opts, false);
  assert.equal('n' in opts, false);
});

it('happyhorse i2v: omits aspect_ratio (model has none) but keeps image_urls', () => {
  const model = findModel('happyhorse-1.0-image-to-video')!;
  const opts = buildEvolinkOptions(model, baseValue, {
    imageUrls: ['https://r2/x.png'],
  });
  assert.equal('aspect_ratio' in opts, false);
  assert.deepEqual(opts.image_urls, ['https://r2/x.png']);
});

it('edit: sends video_urls', () => {
  const model = findModel('happyhorse-1.0-video-edit')!;
  const opts = buildEvolinkOptions(model, baseValue, {
    videoUrls: ['https://r2/v.mp4'],
  });
  assert.deepEqual(opts.video_urls, ['https://r2/v.mp4']);
  assert.equal('duration' in opts, false); // edit models: duration follows the source video, not sent
});
