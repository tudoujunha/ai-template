import type { ProviderId } from '@/config/ai/video-models';

import { ApimartProvider } from './apimart';
import { EvolinkProvider } from './evolink';
import { KieProvider } from './kie';
import type { AIProvider } from './types';

/**
 * Instantiate a video provider adapter by its canonical id, reading the matching
 * credentials from the db config map (never from env, never hardcoded).
 *
 * Each provider reads its own `<id>_api_key` from db config. A missing
 * key throws a clear, actionable Error (not a failover signal) so the studio
 * resolver surfaces "configure this in /admin/settings" instead of silently
 * skipping the provider.
 */
export function makeProvider(
  pid: ProviderId,
  configs: Record<string, string>
): AIProvider {
  switch (pid) {
    case 'evolink': {
      const apiKey = configs.evolink_api_key;
      if (!apiKey)
        throw new Error(
          'Evolink API key not configured (/admin/settings → AI)'
        );
      return new EvolinkProvider({ apiKey });
    }
    case 'kie': {
      const apiKey = configs.kie_api_key;
      if (!apiKey)
        throw new Error('Kie API key not configured (/admin/settings → AI)');
      return new KieProvider({ apiKey });
    }
    case 'apimart': {
      const apiKey = configs.apimart_api_key;
      if (!apiKey)
        throw new Error(
          'APImart API key not configured (/admin/settings → AI)'
        );
      return new ApimartProvider({ apiKey });
    }
  }
}
