import { ExpandedMeaning } from '../../../types/index';

export type ProviderErrorKind =
  | 'not_found'
  | 'rate_limited'
  | 'timeout'
  | 'network'
  | 'server'
  | 'invalid_response'
  | 'aborted';

export interface DictionaryLookupResult {
  ok: boolean;
  providerId: string;
  lemma: string;
  phonetic?: string;
  meanings: ExpandedMeaning[];
  sourceUrl?: string;
  license?: string;
  attribution?: string;
  errorKind?: ProviderErrorKind;
  errorMessage?: string;
  retryAfterMs?: number;
}

export interface DictionaryProvider {
  id: string;
  name: string;
  priority: number;
  supportsPhrases: boolean;
  supportsPersistentStorage: boolean;
  license: string;
  attribution: string;
  lookup(expression: string, signal?: AbortSignal): Promise<DictionaryLookupResult>;
}
