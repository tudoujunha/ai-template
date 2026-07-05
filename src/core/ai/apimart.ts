import { ProviderOutOfCreditsError, ProviderRetryableError } from './errors';
import {
  AIConfigs,
  AIFile,
  AIGenerateParams,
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

/** url 值可能是 string 或 string[](真实 APImart:videos[].url = string[])→ 取第一个字符串。 */
function firstUrlString(v: unknown): string | undefined {
  if (typeof v === 'string') return v;
  if (Array.isArray(v))
    return v.find((x): x is string => typeof x === 'string');
  return undefined;
}

/**
 * 从 APImart 完成响应的 `data.result` 里挖出所有视频 URL。
 * 真实结构(2026-07-01 实测 Seedance r2v):`{ videos: [{ url: ['https://…'] }] }`
 * (videos 是数组、url 也是数组)。兼容旧假设 `{ video_url: 'https://…' }`。
 * 旧代码只取 `result.video_url` → 真实响应下永远 undefined、返回空 videos。
 */
function extractApimartVideos(result: any): string[] {
  if (!result) return [];
  const urls: string[] = [];
  if (Array.isArray(result.videos)) {
    for (const v of result.videos) {
      const u = firstUrlString(v?.url ?? v?.video_url ?? v?.videoUrl);
      if (u) urls.push(u);
    }
  }
  if (!urls.length) {
    const single = firstUrlString(
      result.video_url ?? result.videoUrl ?? result.url
    );
    if (single) urls.push(single);
  }
  return urls;
}

/**
 * APImart configs
 * @docs https://docs.apimart.ai/
 */
export interface ApimartConfigs extends AIConfigs {
  apiKey: string;
  baseUrl?: string;
  customStorage?: boolean;
  saveFiles?: SaveFilesFunction;
  uuid?: UuidFunction;
}

/**
 * APImart provider — OpenAI-style async video generation (≈90% Evolink).
 *
 * Same create endpoint + Bearer auth + polling shape as Evolink, but with
 * APImart's own response envelope and option dialect (the dialect translation
 * lives in the canonical model catalog, not here — `params.options` arrives
 * already shaped for APImart).
 *
 * Flow (async):
 *   1. POST /v1/videos/generations -> { code, data: [{ status, task_id }] }
 *   2. poll GET /v1/tasks/{id}      -> { code, data: { status, result } }
 *   3. on completion the video URL lands in `data.result.video_url`
 *
 * Failover signals: HTTP 402 (or body `error.code:402`) → out of credits;
 * 429/5xx and network errors → retryable. Everything else (400 etc.) is a
 * plain Error and does not trigger failover.
 *
 * @docs https://docs.apimart.ai/
 */
export class ApimartProvider implements AIProvider {
  readonly name = 'apimart';
  configs: ApimartConfigs;

  private baseUrl: string;

  constructor(configs: ApimartConfigs) {
    this.configs = configs;
    this.baseUrl = (configs.baseUrl || 'https://api.apimart.ai').replace(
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
   * Balance for display. APImart exposes two free endpoints — token-scoped
   * (GET /v1/balance) and account-scoped (GET /v1/user/balance). Query both and
   * surface every field as a flat label→value map. Free, generates nothing.
   * unlimited_quota=true → fields come back as -1.
   */
  async getBalance(): Promise<Record<string, string>> {
    const fetchBalance = async (path: string) => {
      let resp: Response;
      try {
        resp = await fetch(`${this.baseUrl}${path}`, {
          method: 'GET',
          headers: this.headers(),
        });
      } catch (err) {
        throw new ProviderRetryableError('apimart', String(err));
      }
      return this.parseJson(resp, 'balance');
    };

    const num = (n: any) =>
      Number(n ?? 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
    const entries: Record<string, string> = {};

    // Token-scoped balance (also validates this key).
    const t = await fetchBalance('/v1/balance');
    const tUnlimited = !!t?.unlimited_quota;
    entries['Token balance'] = tUnlimited
      ? 'Unlimited'
      : `$${num(t?.remain_balance)}`;
    entries['Token credits'] = tUnlimited
      ? 'Unlimited'
      : num(t?.remain_credits);
    entries['Token used'] = `$${num(t?.used_balance)}`;
    entries['Token used credits'] = num(t?.used_credits);

    // Account-scoped balance — best-effort; don't fail the card if it errors.
    try {
      const u = await fetchBalance('/v1/user/balance');
      entries['User balance'] = `$${num(u?.remain_balance)}`;
      entries['User credits'] = num(u?.remain_credits);
      entries['User used'] = `$${num(u?.used_balance)}`;
      entries['User used credits'] = num(u?.used_credits);
    } catch {
      // user-level balance is optional
    }

    return entries;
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
    const { model, prompt, options } = params;

    if (!model) {
      throw new Error('model is required');
    }
    if (!prompt) {
      throw new Error('prompt is required');
    }

    // `options` already carries the APImart dialect (size/resolution/
    // first_frame_image/image_urls/video_url/...) produced by the catalog's
    // apimart buildOptions. Spread it onto the flat body verbatim.
    const body: Record<string, any> = {
      model,
      prompt,
      ...(options || {}),
    };

    return {
      method: 'POST',
      url: `${this.baseUrl}/v1/videos/generations`,
      body,
    };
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
      throw new ProviderRetryableError('apimart', String(err));
    }

    const data = await this.parseJson(resp, 'generate');

    // Create response: `data` is an array; first entry carries the task id.
    const first = Array.isArray(data?.data) ? data.data[0] : data?.data;
    const taskId = first?.task_id;
    if (!taskId) {
      throw new Error('generate failed: no task id');
    }

    return {
      taskStatus: this.mapStatus(first?.status),
      taskId,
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
      throw new ProviderRetryableError('apimart', String(err));
    }

    const json = await this.parseJson(resp, 'query');
    const d = json?.data ?? {};
    const taskStatus = this.mapStatus(d.status);

    if (taskStatus === AITaskStatus.FAILED) {
      return {
        taskId,
        taskStatus,
        taskInfo: {
          status: d.status,
          errorCode: d.error?.code,
          errorMessage: d.error?.message,
        },
        taskResult: json,
      };
    }

    if (taskStatus !== AITaskStatus.SUCCESS) {
      return {
        taskId,
        taskStatus,
        taskInfo: { status: d.status },
        taskResult: json,
      };
    }

    // Completed: real APImart shape is `data.result.videos[].url[]` (videos is an
    // array, url itself an array). Some models may instead use the flat
    // `result.video_url` string — extractApimartVideos handles both.
    const createTime = new Date();
    const videos: AIVideo[] = extractApimartVideos(d.result).map(
      (videoUrl) => ({
        id: '',
        createTime,
        videoUrl,
      })
    );

    if (this.configs.customStorage && videos.length > 0) {
      const filesToSave: AIFile[] = [];
      videos.forEach((video, index) => {
        if (video.videoUrl) {
          filesToSave.push({
            url: video.videoUrl,
            contentType: 'video/mp4',
            key: `apimart/video/${this.getUuid()}.mp4`,
            index,
            type: 'video',
          });
        }
      });
      if (filesToSave.length > 0) {
        const uploaded = await this.trySaveFiles(filesToSave);
        uploaded?.forEach((file) => {
          if (file && file.url && file.index !== undefined) {
            const v = videos[file.index];
            if (v) v.videoUrl = file.url;
          }
        });
      }
    }

    return {
      taskId,
      taskStatus,
      taskInfo: {
        videos,
        status: d.status,
        createTime,
      },
      taskResult: json,
    };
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
    // APImart sometimes returns HTTP 200 with an error envelope
    // (`{ error: { code: 402, ... } }`). Catch the out-of-credits signal
    // regardless of HTTP status, otherwise generate() would fall through to a
    // generic "no task id" Error and skip failover.
    if (data?.error?.code === 402) {
      throw new ProviderOutOfCreditsError(
        'apimart',
        data?.error?.message || 'insufficient balance'
      );
    }
    if (!resp.ok) {
      const msg =
        data?.error?.message || data?.message || text || `HTTP ${resp.status}`;
      // Normalize failover-relevant errors so the resolver can fall through to
      // the next provider. 402 (HTTP or body `error.code:402`) = out of
      // credits; 429/5xx = retryable. Everything else (400 etc.) stays a plain
      // Error → no failover.
      if (resp.status === 402 || data?.error?.code === 402)
        throw new ProviderOutOfCreditsError('apimart', msg);
      if (resp.status === 429 || resp.status >= 500)
        throw new ProviderRetryableError('apimart', msg);
      throw new Error(`apimart ${action} failed (${resp.status}): ${msg}`);
    }
    return data;
  }

  private mapStatus(status: string): AITaskStatus {
    switch (status) {
      case 'submitted':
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
      case 'expired':
        return AITaskStatus.FAILED;
      case 'canceled':
      case 'cancelled':
        return AITaskStatus.CANCELED;
      default:
        // Unknown/undocumented status mid-poll: keep the task alive instead of
        // throwing and aborting the caller's poll loop.
        console.warn(
          `apimart: unknown task status "${status}", treating as processing`
        );
        return AITaskStatus.PROCESSING;
    }
  }
}
