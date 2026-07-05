/**
 * Client-safe spec definitions for settings tests.
 * The server-side runner lives in settings-test.ts and imports these specs.
 *
 * Kept in its own file so the client bundle doesn't pull in provider SDKs.
 */

export interface TestField {
  name: string;
  label: string;
  type: 'text' | 'email' | 'number' | 'textarea';
  placeholder?: string;
  defaultValue?: string;
  required?: boolean;
}

export interface TestSpec {
  group: string;
  fields: TestField[];
}

export interface TestResult {
  success: boolean;
  message: string;
  details?: Record<string, string>;
}

export const testSpecs: Record<string, TestSpec> = {
  resend: {
    group: 'resend',
    fields: [
      {
        name: 'to',
        label: 'Recipient email',
        type: 'email',
        placeholder: 'you@example.com',
        required: true,
      },
    ],
  },
  stripe: {
    group: 'stripe',
    fields: [
      {
        name: 'amount',
        label: 'Amount (cents)',
        type: 'number',
        defaultValue: '100',
        required: true,
      },
      {
        name: 'currency',
        label: 'Currency',
        type: 'text',
        defaultValue: 'usd',
        required: true,
      },
      {
        name: 'description',
        label: 'Description',
        type: 'text',
        defaultValue: 'Test checkout',
      },
    ],
  },
  creem: {
    group: 'creem',
    fields: [
      {
        name: 'productId',
        label: 'Creem product ID',
        type: 'text',
        placeholder: 'prod_xxx',
        required: true,
      },
      {
        name: 'description',
        label: 'Description',
        type: 'text',
        defaultValue: 'Test checkout',
      },
    ],
  },
  paypal: {
    group: 'paypal',
    fields: [
      {
        name: 'amount',
        label: 'Amount (cents)',
        type: 'number',
        defaultValue: '100',
        required: true,
      },
      {
        name: 'currency',
        label: 'Currency',
        type: 'text',
        defaultValue: 'USD',
        required: true,
      },
      {
        name: 'description',
        label: 'Description',
        type: 'text',
        defaultValue: 'Test checkout',
      },
    ],
  },
  alipay: {
    group: 'alipay',
    fields: [
      {
        name: 'amount',
        label: 'Amount (分)',
        type: 'number',
        defaultValue: '1',
        required: true,
      },
      {
        name: 'description',
        label: 'Description',
        type: 'text',
        defaultValue: 'Test checkout',
      },
    ],
  },
  wechat: {
    group: 'wechat',
    fields: [
      {
        name: 'amount',
        label: 'Amount (分)',
        type: 'number',
        defaultValue: '1',
        required: true,
      },
      {
        name: 'description',
        label: 'Description',
        type: 'text',
        defaultValue: 'Test checkout',
      },
    ],
  },
  r2: {
    group: 'r2',
    fields: [
      {
        name: 'filename',
        label: 'Test filename',
        type: 'text',
        defaultValue: 'shipany-settings-test.txt',
      },
    ],
  },
  openai: {
    group: 'openai',
    fields: [
      {
        name: 'model',
        label: 'Model',
        type: 'text',
        defaultValue: 'gpt-4o-mini',
        required: true,
      },
      {
        name: 'prompt',
        label: 'Prompt',
        type: 'textarea',
        defaultValue: 'Reply with a short greeting.',
        required: true,
      },
    ],
  },
  anthropic: {
    group: 'anthropic',
    fields: [
      {
        name: 'model',
        label: 'Model',
        type: 'text',
        defaultValue: 'claude-haiku-4-5',
        required: true,
      },
      {
        name: 'prompt',
        label: 'Prompt',
        type: 'textarea',
        defaultValue: 'Reply with a short greeting.',
        required: true,
      },
    ],
  },
  replicate: {
    group: 'replicate',
    fields: [
      {
        name: 'model',
        label: 'Model',
        type: 'text',
        defaultValue: 'black-forest-labs/flux-schnell',
        required: true,
      },
      {
        name: 'prompt',
        label: 'Prompt',
        type: 'textarea',
        defaultValue: 'a small red cube, product photography',
        required: true,
      },
    ],
  },
  fal: {
    group: 'fal',
    fields: [
      {
        name: 'model',
        label: 'Model',
        type: 'text',
        defaultValue: 'fal-ai/flux/schnell',
        required: true,
      },
      {
        name: 'prompt',
        label: 'Prompt',
        type: 'textarea',
        defaultValue: 'a small red cube, product photography',
        required: true,
      },
    ],
  },
  // Test = key validity + balance check (free, no generation). No inputs.
  evolink: {
    group: 'evolink',
    fields: [],
  },
  kie: {
    group: 'kie',
    fields: [],
  },
  apimart: {
    group: 'apimart',
    fields: [],
  },
  // Pure JSON validation — no inputs, just press "Test" to lint the two
  // saved JSON blobs (global priority + per-model overrides).
  studio_routing: {
    group: 'studio_routing',
    fields: [],
  },
};

/** Provider ids a studio routing config may reference. */
const ALLOWED_PROVIDER_IDS = ['evolink', 'kie', 'apimart'] as const;

/**
 * Lint the studio provider-routing config (admin "Test" button).
 *
 * Pure + client-safe (no provider SDKs) so it lives here and the server
 * runner (`settings-test.ts`) just delegates. Guards against fat-fingered
 * JSON: the global priority must be a non-empty array of known provider ids,
 * and each per-model override (optional) must map to such an array.
 */
export function validateStudioRouting(
  configs: Record<string, string>
): TestResult {
  const allowed = new Set<string>(ALLOWED_PROVIDER_IDS);
  const allowedHint = ALLOWED_PROVIDER_IDS.join(', ');
  const details: Record<string, string> = {};

  // Global priority — required, JSON array of known provider ids.
  const priorityRaw = (configs.studio_provider_priority || '').trim();
  if (!priorityRaw) {
    return {
      success: false,
      message:
        'Global priority is empty — set an ordered provider list, e.g. ["apimart","kie","evolink"]',
    };
  }
  let priority: unknown;
  try {
    priority = JSON.parse(priorityRaw);
  } catch (e: any) {
    return {
      success: false,
      message: `Global priority is not valid JSON: ${e?.message || e}`,
    };
  }
  if (!Array.isArray(priority)) {
    return { success: false, message: 'Global priority must be a JSON array' };
  }
  for (const p of priority) {
    if (typeof p !== 'string' || !allowed.has(p)) {
      return {
        success: false,
        message: `Global priority has an unknown provider: ${JSON.stringify(p)} (allowed: ${allowedHint})`,
      };
    }
  }
  details['Global priority'] = priority.join(' → ');

  // Per-model overrides — optional, JSON object of model id → provider list.
  const overridesRaw = (configs.studio_provider_overrides || '').trim();
  if (overridesRaw) {
    let overrides: unknown;
    try {
      overrides = JSON.parse(overridesRaw);
    } catch (e: any) {
      return {
        success: false,
        message: `Per-model overrides is not valid JSON: ${e?.message || e}`,
      };
    }
    if (
      typeof overrides !== 'object' ||
      overrides === null ||
      Array.isArray(overrides)
    ) {
      return {
        success: false,
        message: 'Per-model overrides must be a JSON object',
      };
    }
    let count = 0;
    for (const [modelId, list] of Object.entries(
      overrides as Record<string, unknown>
    )) {
      if (!Array.isArray(list)) {
        return {
          success: false,
          message: `Override for "${modelId}" must be an array of providers`,
        };
      }
      for (const p of list) {
        if (typeof p !== 'string' || !allowed.has(p)) {
          return {
            success: false,
            message: `Override for "${modelId}" has an unknown provider: ${JSON.stringify(p)} (allowed: ${allowedHint})`,
          };
        }
      }
      count++;
    }
    details['Overrides'] = `${count} model(s)`;
  }

  return {
    success: true,
    message: 'JSON format valid (no API call, no cost)',
    details,
  };
}

export function getTestSpec(group: string): TestSpec | undefined {
  return testSpecs[group];
}

export function getTestableGroups(): string[] {
  return Object.keys(testSpecs);
}
