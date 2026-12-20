import { FamiliarityRecord } from '../../types/index';

/**
 * Local, privacy-preserving vocabulary familiarity model.
 * Never transmits personal data off the device.
 */
export function updateFamiliarityOnLookup(
  existing: FamiliarityRecord | undefined,
  lemma: string,
  synsetId?: string,
  now = Date.now()
): FamiliarityRecord {
  const prev = existing ?? {
    lemma: lemma.toLowerCase(),
    lookupCount: 0,
    lastLookupAt: now,
    simplifiedRequestCount: 0,
    understood: false,
    familiarityScore: 0.4,
  };
  const lookupCount = prev.lookupCount + 1;
  // Repeated lookups modestly lower familiarity estimate (never assuming 1 lookup = permanently unknown)
  const decay = lookupCount === 1 ? 0.05 : 0.12;
  const familiarityScore = prev.understood
    ? Math.max(0.75, prev.familiarityScore - 0.05)
    : Math.max(0.05, Number((prev.familiarityScore - decay).toFixed(3)));

  return {
    ...prev,
    lookupCount,
    lastLookupAt: now,
    lastSynsetId: synsetId ?? prev.lastSynsetId,
    familiarityScore,
  };
}

export function markSimplifiedRequested(
  existing: FamiliarityRecord | undefined,
  lemma: string,
  now = Date.now()
): FamiliarityRecord {
  const prev = existing ?? {
    lemma: lemma.toLowerCase(),
    lookupCount: 1,
    lastLookupAt: now,
    simplifiedRequestCount: 0,
    understood: false,
    familiarityScore: 0.3,
  };
  return {
    ...prev,
    simplifiedRequestCount: prev.simplifiedRequestCount + 1,
    understood: false,
    familiarityScore: Math.max(0.05, Number((prev.familiarityScore - 0.15).toFixed(3))),
  };
}

export function markUnderstood(
  existing: FamiliarityRecord | undefined,
  lemma: string,
  understood: boolean,
  now = Date.now()
): FamiliarityRecord {
  const prev = existing ?? {
    lemma: lemma.toLowerCase(),
    lookupCount: 0,
    lastLookupAt: now,
    simplifiedRequestCount: 0,
    understood,
    familiarityScore: understood ? 0.9 : 0.3,
  };
  return {
    ...prev,
    understood,
    familiarityScore: understood ? 0.95 : Math.min(0.4, prev.familiarityScore),
  };
}

export function getUnfamiliarLemmaList(records: FamiliarityRecord[]): string[] {
  return records
    .filter((r) => !r.understood && r.familiarityScore < 0.4)
    .map((r) => r.lemma.toLowerCase());
}
