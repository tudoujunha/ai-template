import { createFileRoute } from '@tanstack/react-router';

import { ApimartProvider } from '@/core/ai/apimart';
import { EvolinkProvider } from '@/core/ai/evolink';
import { KieProvider } from '@/core/ai/kie';
import { getAuth } from '@/core/auth';
import { getAllConfigs } from '@/modules/config/service';
import { hasPermission } from '@/modules/rbac/service';
import { respData, respErr } from '@/lib/resp';

type ProviderBalance = {
  ok: boolean;
  entries?: Record<string, string>;
  error?: string;
};

/**
 * Live balances for the three studio video providers, shown on the admin
 * settings cards. Each provider exposes a free `getBalance()` (no generation);
 * one failing provider never breaks the others. Admin-only.
 */
async function GET({ request }: { request: Request }) {
  try {
    const auth = getAuth();
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) return respErr('Unauthorized');
    const isAdmin = await hasPermission(
      session.user.id,
      'admin.settings.write'
    );
    if (!isAdmin) return respErr('Forbidden');

    const configs = await getAllConfigs();
    const result: Record<string, ProviderBalance> = {};

    const tasks: Promise<void>[] = [];
    const probe = (
      id: string,
      keyName: string,
      make: (apiKey: string) => Promise<Record<string, string>>
    ) => {
      const apiKey = configs[keyName];
      if (!apiKey || typeof apiKey !== 'string') {
        result[id] = { ok: false, error: 'No API key configured' };
        return;
      }
      tasks.push(
        (async () => {
          try {
            result[id] = { ok: true, entries: await make(apiKey) };
          } catch (e: any) {
            result[id] = { ok: false, error: e?.message || 'Query failed' };
          }
        })()
      );
    };

    probe('evolink', 'evolink_api_key', (apiKey) =>
      new EvolinkProvider({ apiKey }).getBalance()
    );
    probe('kie', 'kie_api_key', (apiKey) =>
      new KieProvider({ apiKey }).getBalance()
    );
    probe('apimart', 'apimart_api_key', (apiKey) =>
      new ApimartProvider({ apiKey }).getBalance()
    );

    await Promise.all(tasks);
    return respData(result);
  } catch (error: any) {
    return respErr(error?.message || 'Internal error');
  }
}

export const Route = createFileRoute('/api/admin/provider-balances')({
  server: {
    handlers: { GET },
  },
});
