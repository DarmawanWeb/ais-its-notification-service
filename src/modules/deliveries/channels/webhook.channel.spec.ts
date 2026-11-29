import type * as Dns from 'node:dns';
import type { LookupAddress } from 'node:dns';

import { describe, expect, it, vi } from 'vitest';

import type { Config } from '../../../config.js';

/** Host names of the fake resolver: an internal service, an unknown name. */
const INTERNAL_HOST = 'auth';
const UNKNOWN_HOST = 'no-such-host.example';

vi.mock('node:dns', async (importOriginal) => {
  const actual = await importOriginal<typeof Dns>();
  type Callback = (
    error: NodeJS.ErrnoException | null,
    addresses: LookupAddress[],
  ) => void;
  return {
    ...actual,
    lookup: (hostname: string, _options: unknown, callback: Callback) => {
      if (hostname === INTERNAL_HOST) {
        callback(null, [{ address: '10.1.2.3', family: 4 }]);
        return;
      }
      callback(
        Object.assign(new Error(`getaddrinfo ENOTFOUND ${hostname}`), {
          code: 'ENOTFOUND',
        }),
        [],
      );
    },
  };
});

const { WEBHOOK_TARGET_UNAVAILABLE, WebhookChannel } =
  await import('./webhook.channel.js');

const config = {
  SERVICE_VERSION: '0.0.0-test',
  WEBHOOK_TIMEOUT_MS: 2_000,
  WEBHOOK_ALLOW_PRIVATE_TARGETS: false,
  WEBHOOK_SIGNING_SECRET: undefined,
} as unknown as Config;

const KEY = { id: 'key-1', secret: 'a-signing-secret-of-the-channel' };

describe('WebhookChannel target errors (SSRF information leak)', () => {
  const channel = new WebhookChannel(config);

  it('answers one generic error for a blocked and an unresolvable host', async () => {
    const blocked = await channel.post(
      `http://${INTERNAL_HOST}:3001/internal/api-keys/introspect`,
      { test: true },
      'delivery-1',
      KEY,
    );
    const unknown = await channel.post(
      `http://${UNKNOWN_HOST}:3001/`,
      { test: true },
      'delivery-2',
      KEY,
    );
    expect(blocked).toEqual(unknown);
    expect(blocked).toMatchObject({
      outcome: 'failed',
      error: WEBHOOK_TARGET_UNAVAILABLE,
      permanent: false,
    });
    // Neither the host name nor how it resolves reaches the caller.
    const error = blocked.outcome === 'failed' ? blocked.error : '';
    expect(error).not.toContain(INTERNAL_HOST);
    expect(error).not.toMatch(/blocked address|ENOTFOUND/);
  });
});
