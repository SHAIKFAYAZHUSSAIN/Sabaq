import { FreeDictionaryProvider } from './freeDictionaryProvider';
import { DictionaryLookupResult, DictionaryProvider } from './providerInterface';
import { WiktionaryProvider } from './wiktionaryProvider';

interface ProviderHealth {
  failures: number;
  cooldownUntil: number;
}

/**
 * Sequential provider registry with per-provider health tracking,
 * timeout protection (AbortController), and Retry-After cooldowns.
 */
export class ProviderRegistry {
  private providers: DictionaryProvider[];
  private health = new Map<string, ProviderHealth>();

  constructor(providers?: DictionaryProvider[]) {
    this.providers = (providers ?? [new FreeDictionaryProvider(), new WiktionaryProvider()]).sort(
      (a, b) => a.priority - b.priority
    );
  }

  getProviders(): DictionaryProvider[] {
    return [...this.providers];
  }

  private isCoolingDown(id: string): boolean {
    const h = this.health.get(id);
    return Boolean(h && Date.now() < h.cooldownUntil);
  }

  private recordSuccess(id: string): void {
    this.health.set(id, { failures: 0, cooldownUntil: 0 });
  }

  private recordFailure(id: string, kind?: string, retryAfterMs?: number): void {
    const prev = this.health.get(id) ?? { failures: 0, cooldownUntil: 0 };
    const failures = prev.failures + 1;
    let cooldownMs = 0;
    if (kind === 'rate_limited') cooldownMs = retryAfterMs ?? 60_000;
    else if (kind === 'server' || kind === 'network' || kind === 'timeout') {
      cooldownMs = Math.min(120_000, 10_000 * Math.pow(2, failures - 1));
    }
    this.health.set(id, { failures, cooldownUntil: cooldownMs ? Date.now() + cooldownMs : 0 });
  }

  async lookupSequential(
    expression: string,
    timeoutMs = 5500,
    externalSignal?: AbortSignal
  ): Promise<DictionaryLookupResult> {
    const isPhrase = expression.trim().includes(' ');
    let lastError: DictionaryLookupResult | null = null;

    for (const provider of this.providers) {
      if (isPhrase && !provider.supportsPhrases) continue;
      if (this.isCoolingDown(provider.id)) continue;

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const onExternalAbort = () => controller.abort();
      externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

      try {
        const res = await provider.lookup(expression, controller.signal);
        if (res.ok && res.meanings.length > 0) {
          this.recordSuccess(provider.id);
          return res;
        }
        if (res.errorKind !== 'not_found' && res.errorKind !== 'aborted') {
          this.recordFailure(provider.id, res.errorKind, res.retryAfterMs);
        }
        lastError = res;
        if (res.errorKind === 'aborted' && externalSignal?.aborted) break;
      } finally {
        clearTimeout(timer);
        externalSignal?.removeEventListener('abort', onExternalAbort);
      }
    }

    return (
      lastError ?? {
        ok: false,
        providerId: 'none',
        lemma: expression.toLowerCase(),
        meanings: [],
        errorKind: 'network',
        errorMessage: 'No online dictionary providers are currently available.',
      }
    );
  }
}
