/** 供应商余额不足/无配额 —— resolver 应换下一家。 */
export class ProviderOutOfCreditsError extends Error {
  readonly provider: string;
  constructor(provider: string, detail?: string) {
    super(`[${provider}] out of credits${detail ? `: ${detail}` : ''}`);
    this.name = 'ProviderOutOfCreditsError';
    this.provider = provider;
  }
}

/** 可重试失败(网络/5xx/429/限流)—— resolver 应换下一家。 */
export class ProviderRetryableError extends Error {
  readonly provider: string;
  constructor(provider: string, detail?: string) {
    super(`[${provider}] retryable failure${detail ? `: ${detail}` : ''}`);
    this.name = 'ProviderRetryableError';
    this.provider = provider;
  }
}
