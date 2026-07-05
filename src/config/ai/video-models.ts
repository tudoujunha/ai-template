/**
 * 规范视频模型目录 —— 单一数据源,前后端共用(isomorphic,无服务端依赖)。
 * 供应商无关:每个规范模型挂三家(evolink/kie/apimart)绑定 = 各家 model 串 + 方言 buildOptions。
 * 数据从 docs.evolink.ai / docs.apimart.ai / docs.kie.ai 2026-06-26 逐页核实(见 spec §6.1、research §0/§2/§3)。
 * 新增模型只改这张表;前端只认规范 id,完全不感知供应商。
 * 注:故意不 import GenerationValue(只用结构子集 GenerationLike)→ 与 model 增量解耦。
 */
export type EvolinkMediaType = 'video' | 'image';

export type RefRequirement = {
  mode: 'none' | 'optional' | 'required';
  min: number;
  max: number;
};

/** 三家供应商标识。 */
export type ProviderId = 'evolink' | 'kie' | 'apimart';

/** 已镜像的素材 URL(供 buildOptions 翻译成各家方言字段)。 */
export type MediaUrls = {
  imageUrls?: string[];
  videoUrls?: string[];
  audioUrls?: string[];
};

/** buildOptions 只读的结构子集(GenerationValue 结构兼容)。 */
export type GenerationLike = {
  aspectRatio: string;
  duration: number;
  resolution: string;
};

/** 某家对某规范模型的绑定:用什么 model 串 + 怎么把规范请求翻成自家方言。 */
export type ProviderBinding = {
  model: string;
  buildOptions: (v: GenerationLike, media: MediaUrls) => Record<string, any>;
};

export interface VideoModelDef {
  id: string;
  family: 'seedance-2.0' | 'happyhorse-1.0' | 'happyhorse-1.1';
  method: 't2v' | 'i2v' | 'r2v' | 'edit';
  fast?: boolean;
  mediaType: EvolinkMediaType;
  labelKey: string;
  capabilities: {
    aspectRatios: string[];
    resolutions: string[];
    durationMin: number;
    durationMax: number;
    image: RefRequirement;
    video: RefRequirement;
    audio: RefRequirement;
  };
  /** 每家用什么 model 串 + 方言翻译提供本模型;未列出的家 = 该家不支持本模型。 */
  providers: Partial<Record<ProviderId, ProviderBinding>>;
}

export const PROBE_MODEL_ID = 'gpt-image-2';

const NONE: RefRequirement = { mode: 'none', min: 0, max: 0 };
const SEEDANCE_AR = ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9', 'adaptive'];
// happyhorse 规范画幅 = 三家交集(evolink/kie 各 9 种,但 apimart 仅 5 种 →
// research §2)。取交集保证 failover 落到 apimart 时用户所选画幅一定接得住,
// 否则 apimart 命中不支持的画幅会 400(不可重试、不换家)。
const HAPPYHORSE_AR = ['16:9', '9:16', '1:1', '4:3', '3:4'];

// ─── 三家方言 builder(纯函数;闭包捕获 model,只读 method/family/capabilities)───

/** evolink:沿用 buildEvolinkOptions(quality=resolution、aspect_ratio、image_urls/video_urls)。 */
function evolinkOpts(model: VideoModelDef) {
  return (v: GenerationLike, media: MediaUrls) =>
    buildEvolinkOptions(model, v, media);
}

/** apimart:size=aspectRatio;happyhorse 分辨率大写 P;i2v 单图 happyhorse 用 first_frame_image,seedance 用 image_urls;edit 用 video_url。 */
function apimartOpts(model: VideoModelDef) {
  return (v: GenerationLike, media: MediaUrls) => {
    const isHH = model.family.startsWith('happyhorse');
    const o: Record<string, any> = {
      duration: v.duration,
      resolution: isHH ? v.resolution.toUpperCase() : v.resolution, // 720p->720P
    };
    if (model.capabilities.aspectRatios.length) o.size = v.aspectRatio;
    if (model.method === 'i2v' && media.imageUrls?.length) {
      if (isHH) o.first_frame_image = media.imageUrls[0];
      else o.image_urls = media.imageUrls;
    }
    if (model.method === 'r2v' && media.imageUrls?.length)
      o.image_urls = media.imageUrls;
    if (model.method === 'edit' && media.videoUrls?.length)
      o.video_url = media.videoUrls[0];
    if (media.videoUrls?.length && model.method === 'r2v')
      o.video_urls = media.videoUrls;
    return o;
  };
}

/**
 * kie:返回 input 字段(KieProvider.generate 会包进 input)。方言按 family 分支
 * (research §3):
 *   - seedance:i2v 用 `first_frame_url`、r2v 用 `reference_image_urls`/
 *     `reference_video_urls`/`reference_audio_urls`。
 *   - happyhorse:i2v 用 `image_urls`(数组,maxItems 1)、r2v 用 `reference_image`(单数名、数组值,
 *     只吃图,无视频/音频参考)。字段名以 kie 官方文档 docs.kie.ai/market/happyhorse-1-1/* 的字面
 *     JSON 示例为准(2026-06-28 首个真实 createTask 校正:原 `image_url`/`reference_images` 是
 *     照未验证研究文档写的,kie 实际要 `image_urls`/`reference_image` → 500 "This field is required")。
 * 不分支会导致 happyhorse 接通后图生/参考丢图(kie 不认 seedance 的字段名)。
 */
function kieOpts(model: VideoModelDef) {
  return (v: GenerationLike, media: MediaUrls) => {
    const isHH = model.family.startsWith('happyhorse');
    const o: Record<string, any> = {
      resolution: v.resolution,
      duration: v.duration,
    };
    if (model.capabilities.aspectRatios.length) o.aspect_ratio = v.aspectRatio;
    if (model.method === 'i2v' && media.imageUrls?.length) {
      if (isHH)
        o.image_urls = media.imageUrls.slice(0, 1); // kie happyhorse i2v: image_urls 数组(maxItems 1)
      else o.first_frame_url = media.imageUrls[0];
    }
    if (model.method === 'r2v') {
      if (isHH) {
        if (media.imageUrls?.length) o.reference_image = media.imageUrls; // kie happyhorse r2v: reference_image(单数名,数组值)
      } else {
        if (media.imageUrls?.length) o.reference_image_urls = media.imageUrls;
        if (media.videoUrls?.length) o.reference_video_urls = media.videoUrls;
        if (media.audioUrls?.length) o.reference_audio_urls = media.audioUrls;
      }
    }
    return o;
  };
}

/** 给一个无供应商的规范模型定义挂上三家绑定(model 串 + 对应方言 builder)。 */
function bindProviders(
  base: Omit<VideoModelDef, 'providers'>,
  models: Partial<Record<ProviderId, string>>
): VideoModelDef {
  const model = { ...base } as VideoModelDef;
  const providers: Partial<Record<ProviderId, ProviderBinding>> = {};
  if (models.evolink)
    providers.evolink = {
      model: models.evolink,
      buildOptions: evolinkOpts(model),
    };
  if (models.kie)
    providers.kie = { model: models.kie, buildOptions: kieOpts(model) };
  if (models.apimart)
    providers.apimart = {
      model: models.apimart,
      buildOptions: apimartOpts(model),
    };
  model.providers = providers;
  return model;
}

export const VIDEO_MODELS: VideoModelDef[] = [
  // ── Seedance 2.0(标准)──
  bindProviders(
    {
      id: 'seedance-2.0-text-to-video',
      family: 'seedance-2.0',
      method: 't2v',
      mediaType: 'video',
      labelKey: 'studio.models.seedance_t2v',
      capabilities: {
        aspectRatios: SEEDANCE_AR,
        resolutions: ['480p', '720p', '1080p'],
        durationMin: 4,
        durationMax: 15,
        image: NONE,
        video: NONE,
        audio: NONE,
      },
    },
    {
      evolink: 'seedance-2.0-text-to-video',
      kie: 'bytedance/seedance-2',
      apimart: 'doubao-seedance-2.0',
    }
  ),
  bindProviders(
    {
      id: 'seedance-2.0-image-to-video',
      family: 'seedance-2.0',
      method: 'i2v',
      mediaType: 'video',
      labelKey: 'studio.models.seedance_i2v',
      capabilities: {
        aspectRatios: SEEDANCE_AR,
        resolutions: ['480p', '720p', '1080p'],
        durationMin: 4,
        durationMax: 15,
        image: { mode: 'required', min: 1, max: 2 },
        video: NONE,
        audio: NONE,
      },
    },
    {
      evolink: 'seedance-2.0-image-to-video',
      kie: 'bytedance/seedance-2',
      apimart: 'doubao-seedance-2.0',
    }
  ),
  bindProviders(
    {
      id: 'seedance-2.0-reference-to-video',
      family: 'seedance-2.0',
      method: 'r2v',
      mediaType: 'video',
      labelKey: 'studio.models.seedance_r2v',
      capabilities: {
        aspectRatios: SEEDANCE_AR,
        resolutions: ['480p', '720p', '1080p'],
        durationMin: 4,
        durationMax: 15,
        image: { mode: 'optional', min: 0, max: 9 },
        video: { mode: 'optional', min: 0, max: 3 },
        audio: { mode: 'optional', min: 0, max: 3 },
      },
    },
    {
      evolink: 'seedance-2.0-reference-to-video',
      kie: 'bytedance/seedance-2',
      apimart: 'doubao-seedance-2.0',
    }
  ),
  // ── Seedance 2.0 fast ──
  bindProviders(
    {
      id: 'seedance-2.0-fast-text-to-video',
      family: 'seedance-2.0',
      method: 't2v',
      fast: true,
      mediaType: 'video',
      labelKey: 'studio.models.seedance_fast_t2v',
      capabilities: {
        aspectRatios: SEEDANCE_AR,
        resolutions: ['480p', '720p'],
        durationMin: 4,
        durationMax: 15,
        image: NONE,
        video: NONE,
        audio: NONE,
      },
    },
    {
      evolink: 'seedance-2.0-fast-text-to-video',
      kie: 'bytedance/seedance-2-fast',
      apimart: 'doubao-seedance-2.0-fast',
    }
  ),
  bindProviders(
    {
      id: 'seedance-2.0-fast-image-to-video',
      family: 'seedance-2.0',
      method: 'i2v',
      fast: true,
      mediaType: 'video',
      labelKey: 'studio.models.seedance_fast_i2v',
      capabilities: {
        aspectRatios: SEEDANCE_AR,
        resolutions: ['480p', '720p'],
        durationMin: 4,
        durationMax: 15,
        image: { mode: 'required', min: 1, max: 2 },
        video: NONE,
        audio: NONE,
      },
    },
    {
      evolink: 'seedance-2.0-fast-image-to-video',
      kie: 'bytedance/seedance-2-fast',
      apimart: 'doubao-seedance-2.0-fast',
    }
  ),
  bindProviders(
    {
      id: 'seedance-2.0-fast-reference-to-video',
      family: 'seedance-2.0',
      method: 'r2v',
      fast: true,
      mediaType: 'video',
      labelKey: 'studio.models.seedance_fast_r2v',
      capabilities: {
        aspectRatios: SEEDANCE_AR,
        resolutions: ['480p', '720p'],
        durationMin: 4,
        durationMax: 15,
        image: { mode: 'optional', min: 0, max: 9 },
        video: { mode: 'optional', min: 0, max: 3 },
        audio: { mode: 'optional', min: 0, max: 3 },
      },
    },
    {
      evolink: 'seedance-2.0-fast-reference-to-video',
      kie: 'bytedance/seedance-2-fast',
      apimart: 'doubao-seedance-2.0-fast',
    }
  ),
  // ── Seedance 2.0 mini(本次新增 3 个;无 1080p)──
  bindProviders(
    {
      id: 'seedance-2.0-mini-text-to-video',
      family: 'seedance-2.0',
      method: 't2v',
      mediaType: 'video',
      labelKey: 'studio.models.seedance_mini_t2v',
      capabilities: {
        aspectRatios: SEEDANCE_AR,
        resolutions: ['480p', '720p'],
        durationMin: 4,
        durationMax: 15,
        image: NONE,
        video: NONE,
        audio: NONE,
      },
    },
    {
      evolink: 'seedance-2.0-mini-text-to-video',
      kie: 'bytedance/seedance-2-mini',
      apimart: 'doubao-seedance-2.0-mini',
    }
  ),
  bindProviders(
    {
      id: 'seedance-2.0-mini-image-to-video',
      family: 'seedance-2.0',
      method: 'i2v',
      mediaType: 'video',
      labelKey: 'studio.models.seedance_mini_i2v',
      capabilities: {
        aspectRatios: SEEDANCE_AR,
        resolutions: ['480p', '720p'],
        durationMin: 4,
        durationMax: 15,
        image: { mode: 'required', min: 1, max: 2 },
        video: NONE,
        audio: NONE,
      },
    },
    {
      evolink: 'seedance-2.0-mini-image-to-video',
      kie: 'bytedance/seedance-2-mini',
      apimart: 'doubao-seedance-2.0-mini',
    }
  ),
  bindProviders(
    {
      id: 'seedance-2.0-mini-reference-to-video',
      family: 'seedance-2.0',
      method: 'r2v',
      mediaType: 'video',
      labelKey: 'studio.models.seedance_mini_r2v',
      capabilities: {
        aspectRatios: SEEDANCE_AR,
        resolutions: ['480p', '720p'],
        durationMin: 4,
        durationMax: 15,
        image: { mode: 'optional', min: 0, max: 9 },
        video: { mode: 'optional', min: 0, max: 3 },
        audio: { mode: 'optional', min: 0, max: 3 },
      },
    },
    {
      evolink: 'seedance-2.0-mini-reference-to-video',
      kie: 'bytedance/seedance-2-mini',
      apimart: 'doubao-seedance-2.0-mini',
    }
  ),
  // ── HappyHorse 1.0 ──
  bindProviders(
    {
      id: 'happyhorse-1.0-text-to-video',
      family: 'happyhorse-1.0',
      method: 't2v',
      mediaType: 'video',
      labelKey: 'studio.models.happyhorse_t2v',
      capabilities: {
        aspectRatios: HAPPYHORSE_AR,
        resolutions: ['720p', '1080p'],
        durationMin: 3,
        durationMax: 15,
        image: NONE,
        video: NONE,
        audio: NONE,
      },
    },
    {
      evolink: 'happyhorse-1.0-text-to-video',
      kie: 'happyhorse-1-0/text-to-video',
      apimart: 'happyhorse-1.0',
    }
  ),
  bindProviders(
    {
      id: 'happyhorse-1.0-image-to-video',
      family: 'happyhorse-1.0',
      method: 'i2v',
      mediaType: 'video',
      labelKey: 'studio.models.happyhorse_i2v',
      capabilities: {
        aspectRatios: [],
        resolutions: ['720p', '1080p'],
        durationMin: 3,
        durationMax: 15,
        image: { mode: 'required', min: 1, max: 1 },
        video: NONE,
        audio: NONE,
      },
    },
    {
      evolink: 'happyhorse-1.0-image-to-video',
      kie: 'happyhorse-1-0/image-to-video',
      apimart: 'happyhorse-1.0',
    }
  ),
  bindProviders(
    {
      id: 'happyhorse-1.0-reference-to-video',
      family: 'happyhorse-1.0',
      method: 'r2v',
      mediaType: 'video',
      labelKey: 'studio.models.happyhorse_r2v',
      capabilities: {
        aspectRatios: HAPPYHORSE_AR,
        resolutions: ['720p', '1080p'],
        durationMin: 3,
        durationMax: 15,
        image: { mode: 'required', min: 1, max: 9 },
        video: NONE,
        audio: NONE,
      },
    },
    {
      evolink: 'happyhorse-1.0-reference-to-video',
      kie: 'happyhorse-1-0/reference-to-video',
      apimart: 'happyhorse-1.0',
    }
  ),
  // video-edit:kie 是否支持 edit 待首日核实 → 暂不绑 kie(避免 failover 落到不存在的方法)。
  bindProviders(
    {
      id: 'happyhorse-1.0-video-edit',
      family: 'happyhorse-1.0',
      method: 'edit',
      mediaType: 'video',
      labelKey: 'studio.models.happyhorse_edit',
      capabilities: {
        aspectRatios: [],
        resolutions: ['720p', '1080p'],
        durationMin: 3,
        durationMax: 15,
        image: { mode: 'optional', min: 0, max: 5 },
        video: { mode: 'required', min: 1, max: 1 },
        audio: NONE,
      },
    },
    {
      evolink: 'happyhorse-1.0-video-edit',
      apimart: 'happyhorse-1.0',
    }
  ),
  // ── HappyHorse 1.1(本次新增 3 个;无 video-edit)──
  bindProviders(
    {
      id: 'happyhorse-1.1-text-to-video',
      family: 'happyhorse-1.1',
      method: 't2v',
      mediaType: 'video',
      labelKey: 'studio.models.happyhorse_11_t2v',
      capabilities: {
        aspectRatios: HAPPYHORSE_AR,
        resolutions: ['720p', '1080p'],
        durationMin: 3,
        durationMax: 15,
        image: NONE,
        video: NONE,
        audio: NONE,
      },
    },
    {
      evolink: 'happyhorse-1.1-text-to-video',
      kie: 'happyhorse-1-1/text-to-video',
      apimart: 'happyhorse-1.1',
    }
  ),
  bindProviders(
    {
      id: 'happyhorse-1.1-image-to-video',
      family: 'happyhorse-1.1',
      method: 'i2v',
      mediaType: 'video',
      labelKey: 'studio.models.happyhorse_11_i2v',
      capabilities: {
        aspectRatios: [],
        resolutions: ['720p', '1080p'],
        durationMin: 3,
        durationMax: 15,
        image: { mode: 'required', min: 1, max: 1 },
        video: NONE,
        audio: NONE,
      },
    },
    {
      evolink: 'happyhorse-1.1-image-to-video',
      kie: 'happyhorse-1-1/image-to-video',
      apimart: 'happyhorse-1.1',
    }
  ),
  bindProviders(
    {
      id: 'happyhorse-1.1-reference-to-video',
      family: 'happyhorse-1.1',
      method: 'r2v',
      mediaType: 'video',
      labelKey: 'studio.models.happyhorse_11_r2v',
      capabilities: {
        aspectRatios: HAPPYHORSE_AR,
        resolutions: ['720p', '1080p'],
        durationMin: 3,
        durationMax: 15,
        image: { mode: 'required', min: 1, max: 9 },
        video: NONE,
        audio: NONE,
      },
    },
    {
      evolink: 'happyhorse-1.1-reference-to-video',
      kie: 'happyhorse-1-1/reference-to-video',
      apimart: 'happyhorse-1.1',
    }
  ),
];

export function findModel(id: string): VideoModelDef | undefined {
  return VIDEO_MODELS.find((m) => m.id === id);
}

/** 该规范模型已绑定的供应商(供 resolver 过滤"该模型无绑定"的家)。 */
export function providersFor(m: VideoModelDef): ProviderId[] {
  return Object.keys(m.providers) as ProviderId[];
}

/** 纯映射:UI 设置值 + 已镜像的素材 URL → evolink options(丢弃模型不支持字段)。 */
export function buildEvolinkOptions(
  model: VideoModelDef,
  value: GenerationLike,
  media: { imageUrls?: string[]; videoUrls?: string[] }
): Record<string, any> {
  const opts: Record<string, any> = {
    quality: value.resolution, // evolink `quality` = studio resolution
  };
  // edit 模型输出时长跟随输入视频,不接受 duration 参数
  if (model.method !== 'edit') {
    opts.duration = value.duration;
  }
  if (model.capabilities.aspectRatios.length > 0) {
    opts.aspect_ratio = value.aspectRatio;
  }
  if (model.capabilities.image.mode !== 'none' && media.imageUrls?.length) {
    opts.image_urls = media.imageUrls;
  }
  if (model.capabilities.video.mode !== 'none' && media.videoUrls?.length) {
    opts.video_urls = media.videoUrls;
  }
  return opts;
}
