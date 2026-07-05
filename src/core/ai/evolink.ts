import { ProviderOutOfCreditsError, ProviderRetryableError } from './errors';
import {
  AIConfigs,
  AIFile,
  AIGenerateParams,
  AIImage,
  AIMediaType,
  AIProvider,
  AISubmitRequest,
  AITaskResult,
  AITaskStatus,
  AIVideo,
  SaveFilesFunction,
  UuidFunction,
} from './types';

const defaultUuid: UuidFunction = () => crypto.randomUUID();

/**
 * Evolink configs
 * @docs https://docs.evolink.ai/
 */
export interface EvolinkConfigs extends AIConfigs {
  apiKey: string;
  baseUrl?: string;
  customStorage?: boolean;
  saveFiles?: SaveFilesFunction;
  uuid?: UuidFunction;
}

/**
 * Evolink provider — unified async video generation.
 *
 * Covers the Seedance 2.0 and HappyHorse 1.0 model families (and any other
 * Evolink video model) since they all share one create endpoint. The model is
 * passed through verbatim, so new Evolink models work without code changes.
 *
 * Flow (async):
 *   1. POST /v1/videos/generations  -> { id, status }   (id is the task id)
 *   2. poll GET /v1/tasks/{id} until status is `completed` / `failed`
 *   3. on completion the media URLs land in `results[]`
 *
 * @docs https://docs.evolink.ai/
 */
export class EvolinkProvider implements AIProvider {
  readonly name = 'evolink';
  configs: EvolinkConfigs;

  private baseUrl: string;

  constructor(configs: EvolinkConfigs) {
    this.configs = configs;
    this.baseUrl = (configs.baseUrl || 'https://api.evolink.ai').replace(
      /\/$/,
      ''
    );
  }

  private headers(): Record<string, string> {
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${this.configs.apiKey}`,
    };
  }

  private getUuid(): string {
    return (this.configs.uuid || defaultUuid)();
  }

  private async trySaveFiles(files: AIFile[]): Promise<AIFile[] | undefined> {
    if (!this.configs.saveFiles) return undefined;
    try {
      return await this.configs.saveFiles(files);
    } catch (error) {
      console.error('save files failed:', error);
      return undefined;
    }
  }

  /**
   * Build (without sending) the exact POST request `generate()` issues — the
   * single source of truth shared with the local API playground so its preview
   * never drifts from what production sends.
   */
  buildSubmitRequest({
    params,
  }: {
    params: AIGenerateParams;
  }): AISubmitRequest {
    const { model, prompt, options, callbackUrl, mediaType } = params;

    if (!model) {
      throw new Error('model is required');
    }
    if (!prompt) {
      throw new Error('prompt is required');
    }

    const body: Record<string, any> = { model, prompt };

    if (options) {
      if (options.duration != null) body.duration = options.duration;
      if (options.quality) body.quality = options.quality;
      if (options.aspect_ratio) body.aspect_ratio = options.aspect_ratio;
      if (options.generate_audio != null)
        body.generate_audio = options.generate_audio;
      if (options.content_filter != null)
        body.content_filter = options.content_filter;
      if (options.seed != null) body.seed = options.seed;
      if (options.model_params) body.model_params = options.model_params;

      // image-to-video / reference-to-video reference inputs. Accept both the
      // shared `image_input` convention used by other providers and Evolink's
      // native `image_urls`.
      const imageUrls = options.image_urls ?? options.image_input;
      if (Array.isArray(imageUrls) && imageUrls.length > 0) {
        body.image_urls = imageUrls;
      }
      if (Array.isArray(options.video_urls) && options.video_urls.length > 0) {
        body.video_urls = options.video_urls;
      }
      if (Array.isArray(options.audio_urls) && options.audio_urls.length > 0) {
        body.audio_urls = options.audio_urls;
      }

      // image-generation extras (gpt-image-2 等,/v1/images/generations)
      if (options.size != null) body.size = options.size;
      if (options.resolution) body.resolution = options.resolution;
      if (options.n != null) body.n = options.n;
      if (options.mask_url) body.mask_url = options.mask_url;
    }

    // Evolink accepts HTTPS callback URLs only; skip local addresses.
    const isValidCallbackUrl =
      !!callbackUrl &&
      callbackUrl.startsWith('https://') &&
      !callbackUrl.includes('localhost') &&
      !callbackUrl.includes('127.0.0.1');
    if (isValidCallbackUrl) {
      body.callback_url = callbackUrl;
    }

    const endpoint =
      mediaType === AIMediaType.IMAGE
        ? '/v1/images/generations'
        : '/v1/videos/generations';
    return { method: 'POST', url: `${this.baseUrl}${endpoint}`, body };
  }

  async generate({
    params,
  }: {
    params: AIGenerateParams;
  }): Promise<AITaskResult> {
    const { url, body } = this.buildSubmitRequest({ params });

    let resp: Response;
    try {
      resp = await fetch(url, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify(body),
      });
    } catch (err) {
      // Network-level failure (DNS/connection/timeout) → retryable failover.
      throw new ProviderRetryableError('evolink', String(err));
    }

    const data = await this.parseJson(resp, 'generate');

    if (!data || !data.id) {
      throw new Error('generate failed: no task id');
    }

    return {
      taskStatus: this.mapStatus(data.status),
      taskId: data.id,
      taskInfo: {},
      taskResult: data,
    };
  }

  async query({
    taskId,
    mediaType,
  }: {
    taskId: string;
    mediaType?: AIMediaType;
  }): Promise<AITaskResult> {
    if (!taskId) {
      throw new Error('taskId is required');
    }

    let resp: Response;
    try {
      resp = await fetch(
        `${this.baseUrl}/v1/tasks/${encodeURIComponent(taskId)}`,
        { method: 'GET', headers: this.headers() }
      );
    } catch (err) {
      // Network-level failure during polling → retryable failover.
      throw new ProviderRetryableError('evolink', String(err));
    }

    const data = await this.parseJson(resp, 'query');
    const taskStatus = this.mapStatus(data.status);

    if (taskStatus === AITaskStatus.FAILED) {
      return {
        taskId,
        taskStatus,
        taskInfo: {
          status: data.status,
          errorCode: data.error?.code,
          errorMessage: data.error?.message,
        },
        taskResult: data,
      };
    }

    if (taskStatus !== AITaskStatus.SUCCESS) {
      return {
        taskId,
        taskStatus,
        taskInfo: { status: data.status },
        taskResult: data,
      };
    }

    // Completed: `results` is an array of media URLs.
    const results: string[] = Array.isArray(data.results) ? data.results : [];
    const createTime = data.created
      ? new Date(data.created * 1000)
      : new Date();

    let videos: AIVideo[] | undefined;
    let images: AIImage[] | undefined;

    if (mediaType === AIMediaType.IMAGE) {
      images = results.map((url) => ({ id: '', createTime, imageUrl: url }));
    } else {
      // Video-first provider: default any non-image result to a video.
      videos = results.map((url) => ({ id: '', createTime, videoUrl: url }));
    }

    if (this.configs.customStorage) {
      if (videos && videos.length > 0) {
        const filesToSave: AIFile[] = [];
        videos.forEach((video, index) => {
          if (video.videoUrl) {
            filesToSave.push({
              url: video.videoUrl,
              contentType: 'video/mp4',
              key: `evolink/video/${this.getUuid()}.mp4`,
              index,
              type: 'video',
            });
          }
        });
        if (filesToSave.length > 0) {
          const uploaded = await this.trySaveFiles(filesToSave);
          uploaded?.forEach((file) => {
            if (file && file.url && videos && file.index !== undefined) {
              const v = videos[file.index];
              if (v) v.videoUrl = file.url;
            }
          });
        }
      }

      if (images && images.length > 0) {
        const filesToSave: AIFile[] = [];
        images.forEach((image, index) => {
          if (image.imageUrl) {
            filesToSave.push({
              url: image.imageUrl,
              contentType: 'image/png',
              key: `evolink/image/${this.getUuid()}.png`,
              index,
              type: 'image',
            });
          }
        });
        if (filesToSave.length > 0) {
          const uploaded = await this.trySaveFiles(filesToSave);
          uploaded?.forEach((file) => {
            if (file && file.url && images && file.index !== undefined) {
              const im = images[file.index];
              if (im) im.imageUrl = file.url;
            }
          });
        }
      }
    }

    return {
      taskId,
      taskStatus,
      taskInfo: {
        videos,
        images,
        status: data.status,
        createTime,
      },
      taskResult: data,
    };
  }

  /**
   * Balance for display (GET /v1/credits). Free, generates nothing — validates
   * the key and surfaces every available field (token + user credits) as a flat
   * label→value map for the admin card / test dialog.
   */
  async getBalance(): Promise<Record<string, string>> {
    const resp = await fetch(`${this.baseUrl}/v1/credits`, {
      method: 'GET',
      headers: this.headers(),
    });
    const data = await this.parseJson(resp, 'credits');
    const token = data?.data?.token ?? {};
    const user = data?.data?.user ?? {};
    const num = (n: any) =>
      Number(n ?? 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
    const entries: Record<string, string> = {
      'Token remaining': token.unlimited_credits
        ? 'Unlimited'
        : num(token.remaining_credits),
      'Token used': num(token.used_credits),
    };
    if (user.remaining_credits != null || user.used_credits != null) {
      entries['User remaining'] = num(user.remaining_credits);
      entries['User used'] = num(user.used_credits);
    }
    return entries;
  }

  private async parseJson(resp: Response, action: string): Promise<any> {
    let data: any;
    const text = await resp.text();
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = undefined;
      }
    }
    if (!resp.ok) {
      const msg =
        data?.error?.message || data?.message || text || `HTTP ${resp.status}`;
      // Normalize failover-relevant statuses so the resolver can fall through
      // to the next provider. 402 = out of credits, 429/5xx = retryable.
      // Everything else (400 etc.) stays a plain Error → no failover.
      if (resp.status === 402)
        throw new ProviderOutOfCreditsError('evolink', msg);
      if (resp.status === 429 || resp.status >= 500)
        throw new ProviderRetryableError('evolink', msg);
      throw new Error(`evolink ${action} failed (${resp.status}): ${msg}`);
    }
    return data;
  }

  private mapStatus(status: string): AITaskStatus {
    switch (status) {
      case 'pending':
      case 'queued':
      case 'queuing':
        return AITaskStatus.PENDING;
      case 'processing':
      case 'running':
        return AITaskStatus.PROCESSING;
      case 'completed':
      case 'success':
      case 'succeeded':
        return AITaskStatus.SUCCESS;
      case 'failed':
      case 'error':
        return AITaskStatus.FAILED;
      case 'canceled':
      case 'cancelled':
        return AITaskStatus.CANCELED;
      default:
        // Unknown/undocumented status mid-poll: keep the task alive instead of
        // throwing and aborting the caller's poll loop.
        console.warn(
          `evolink: unknown task status "${status}", treating as processing`
        );
        return AITaskStatus.PROCESSING;
    }
  }
}
