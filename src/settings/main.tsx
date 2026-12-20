import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  clearFamiliarity,
  clearLookupHistory,
  deleteAllLocalData,
  getSettings,
  updateSettings,
} from '../storage/index';
import '../styles/theme.css';
import {
  DEFAULT_SETTINGS,
  ExpandedDictionaryEntry,
  ExpandedDictionaryStats,
  ReaderLevel,
  ThemeMode,
  UserSettings,
} from '../types/index';

function Settings() {
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [engineInfo, setEngineInfo] = useState<{
    dictionaryVersion: string;
    uniqueLemmas: number;
    totalSenses: number;
    modelVersion: string;
  } | null>(null);
  const [newHost, setNewHost] = useState('');
  const [notice, setNotice] = useState('');
  const [expStats, setExpStats] = useState<ExpandedDictionaryStats | null>(null);
  const [expEntries, setExpEntries] = useState<ExpandedDictionaryEntry[]>([]);
  const [expSearch, setExpSearch] = useState('');
  const [showExpanded, setShowExpanded] = useState(false);
  const expFileRef = useRef<HTMLInputElement>(null);

  const loadExpandedInfo = async () => {
    try {
      const [sResp, lResp] = await Promise.all([
        chrome.runtime.sendMessage({ type: 'SABAQ_EXPANDED_STATS' }),
        chrome.runtime.sendMessage({ type: 'SABAQ_EXPANDED_LIST' }),
      ]);
      if (sResp?.ok) setExpStats(sResp.stats);
      if (lResp?.ok) setExpEntries(lResp.entries ?? []);
    } catch {
      // Ignore if SW asleep
    }
  };

  useEffect(() => {
    (async () => {
      const s = await getSettings();
      setSettings(s);
      document.documentElement.setAttribute('data-theme', s.theme);
      try {
        const resp = await chrome.runtime.sendMessage({ type: 'SABAQ_STATUS' });
        if (resp?.ok) setEngineInfo(resp);
      } catch {
        // Ignore if SW asleep
      }
      await loadExpandedInfo();
    })();
  }, []);

  const toggleOnlineFallback = async (checked: boolean) => {
    if (checked && chrome.permissions?.request) {
      try {
        const granted = await chrome.permissions.request({
          origins: ['https://api.dictionaryapi.dev/*', 'https://en.wiktionary.org/*'],
        });
        if (!granted) {
          setNotice('Online dictionary permission was not granted.');
          return;
        }
      } catch {
        // Proceed if browser already permits optional hosts
      }
    }
    await save({ enableOnlineFallback: checked, onlineConsentAnswered: true });
  };

  const save = async (patch: Partial<UserSettings>) => {
    const next = await updateSettings(patch);
    setSettings(next);
    if (patch.theme) document.documentElement.setAttribute('data-theme', patch.theme);
    setNotice('Saved locally.');
    setTimeout(() => setNotice(''), 1800);
  };

  const addHost = async () => {
    const clean = newHost.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0];
    if (!clean || settings.excludedHosts.includes(clean)) return;
    await save({ excludedHosts: [...settings.excludedHosts, clean] });
    setNewHost('');
  };

  const removeHost = async (host: string) => {
    await save({ excludedHosts: settings.excludedHosts.filter((h) => h !== host) });
  };

  return (
    <div style={{ maxWidth: 760, margin: '0 auto', padding: '32px 24px' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <img src="assets/icons/sabaq-48.png" alt="Sabaq" style={{ width: 40, height: 40, borderRadius: 10 }} />
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span className="sabaq-wordmark" lang="ur" dir="rtl" style={{ fontSize: 24, lineHeight: 1.75, color: 'var(--sabaq-green)' }}>سبق</span>
              <h1 className="sabaq-serif" style={{ margin: 0, fontSize: 24, lineHeight: 1.2 }}>Settings &amp; Privacy</h1>
            </div>
            <div style={{ fontSize: 13, color: 'var(--sabaq-text-muted)' }}>
              All preferences and vocabulary stay on your device.
            </div>
          </div>
        </div>
        <a href="dashboard.html" className="sabaq-btn" style={{ textDecoration: 'none' }}>Back to Library</a>
      </header>

      {notice && (
        <div style={{ marginBottom: 14, fontSize: 12.5, color: 'var(--sabaq-green)', fontWeight: 600 }}>{notice}</div>
      )}

      {/* General */}
      <Section title="General">
        <Row label="Enable Sabaq" desc="Show the floating icon when you select text on supported webpages.">
          <input type="checkbox" checked={settings.enabled} onChange={(e) => save({ enabled: e.target.checked })} />
        </Row>
        <Row label="Theme" desc="Match your reading room preference.">
          <select
            value={settings.theme}
            onChange={(e) => save({ theme: e.target.value as ThemeMode })}
            style={selectStyle}
          >
            <option value="system">System</option>
            <option value="light">Light (Cream &amp; Forest)</option>
            <option value="dark">Dark (Reading Room)</option>
          </select>
        </Row>
        <Row label="Floating icon size" desc="Diameter of the circular Sabaq icon near selected text.">
          <select
            value={settings.iconSize}
            onChange={(e) => save({ iconSize: e.target.value as UserSettings['iconSize'] })}
            style={selectStyle}
          >
            <option value="small">Small (30px)</option>
            <option value="medium">Medium (34px)</option>
            <option value="large">Large (40px)</option>
          </select>
        </Row>
        <Row label="Keyboard shortcut (Alt+S)" desc="Trigger contextual lookup for the current selection.">
          <input
            type="checkbox"
            checked={settings.enableKeyboardShortcut}
            onChange={(e) => save({ enableKeyboardShortcut: e.target.checked })}
          />
        </Row>
        <Row label="Optional learning mode" desc="Show spaced-repetition flashcard review inside the Vocabulary Library.">
          <input
            type="checkbox"
            checked={settings.enableLearningMode}
            onChange={(e) => save({ enableLearningMode: e.target.checked })}
          />
        </Row>
      </Section>

      {/* Intelligence */}
      <Section title="Intelligence &amp; Offline Resources">
        <Row label="Explanation level" desc="Adaptive gradually adjusts using your saved familiarity.">
          <select
            value={settings.readerLevel}
            onChange={(e) => save({ readerLevel: e.target.value as ReaderLevel })}
            style={selectStyle}
          >
            <option value="adaptive">Adaptive (Recommended)</option>
            <option value="simple">Simple English</option>
            <option value="intermediate">Intermediate English</option>
            <option value="advanced">Advanced English</option>
          </select>
        </Row>
        <div style={{ fontSize: 12.5, color: 'var(--sabaq-text-muted)', paddingTop: 10, borderTop: '1px solid var(--sabaq-border)' }}>
          {engineInfo ? (
            <>
              <div><strong>Offline dictionary:</strong> Open English WordNet ({engineInfo.dictionaryVersion}) — {engineInfo.uniqueLemmas.toLocaleString()} lemmas, {engineInfo.totalSenses.toLocaleString()} senses</div>
              <div><strong>Ranking model:</strong> {engineInfo.modelVersion} (100% local, zero API calls)</div>
            </>
          ) : (
            <div>Local dictionary and ranking model bundled inside extension.</div>
          )}
        </div>
      </Section>

      {/* Dictionary (V3.1 Hybrid Expansion) */}
      <Section title="Dictionary">
        <Row
          label="Online dictionary fallback"
          desc="Look up missing words online when the offline dictionary cannot provide a reliable meaning. Only the lookup term is shared."
        >
          <input
            type="checkbox"
            checked={settings.enableOnlineFallback}
            disabled={settings.strictOfflineMode}
            onChange={(e) => toggleOnlineFallback(e.target.checked)}
          />
        </Row>
        <Row
          label="Automatically expand offline dictionary"
          desc="Save newly discovered CC BY-SA dictionary entries on this device for future offline use."
        >
          <input
            type="checkbox"
            checked={settings.autoExpandDictionary}
            onChange={(e) => save({ autoExpandDictionary: e.target.checked })}
          />
        </Row>
        <Row
          label="Strict offline mode"
          desc="Prevent all external dictionary requests. Overrides online fallback completely."
        >
          <input
            type="checkbox"
            checked={settings.strictOfflineMode}
            onChange={(e) => save({ strictOfflineMode: e.target.checked })}
          />
        </Row>
        <Row label="Expanded storage limit" desc="Maximum local space allowed for newly discovered entries.">
          <select
            value={settings.expandedStorageLimitMB}
            onChange={(e) => save({ expandedStorageLimitMB: Number(e.target.value) })}
            style={selectStyle}
          >
            <option value={10}>10 MB</option>
            <option value={25}>25 MB</option>
            <option value={50}>50 MB</option>
            <option value={100}>100 MB</option>
          </select>
        </Row>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, padding: '12px 0', borderTop: '1px solid var(--sabaq-border)', fontSize: 12.5 }}>
          <div>
            <div style={{ color: 'var(--sabaq-text-muted)' }}>Base words</div>
            <strong>{engineInfo ? engineInfo.uniqueLemmas.toLocaleString() : '—'}</strong>
          </div>
          <div>
            <div style={{ color: 'var(--sabaq-text-muted)' }}>Discovered</div>
            <strong>{expStats ? expStats.expandedWords.toLocaleString() : '0'}</strong>
          </div>
          <div>
            <div style={{ color: 'var(--sabaq-text-muted)' }}>New meanings</div>
            <strong>{expStats ? expStats.expandedMeanings.toLocaleString() : '0'}</strong>
          </div>
          <div>
            <div style={{ color: 'var(--sabaq-text-muted)' }}>Storage used</div>
            <strong>{expStats ? `${(expStats.estimatedStorageBytes / 1024).toFixed(1)} KB` : '0 KB'}</strong>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, paddingTop: 8 }}>
          <button className="sabaq-btn" onClick={() => { setShowExpanded((v) => !v); loadExpandedInfo(); }}>
            {showExpanded ? 'Hide discovered words' : 'Manage discovered words'}
          </button>
          <button
            className="sabaq-btn"
            onClick={async () => {
              const resp = await chrome.runtime.sendMessage({ type: 'SABAQ_EXPANDED_EXPORT' });
              if (resp?.ok) {
                const blob = new Blob([resp.data], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = 'sabaq-expanded-dictionary.json';
                a.click();
                URL.revokeObjectURL(url);
                setNotice('Exported expanded dictionary.');
              }
            }}
          >
            Export JSON
          </button>
          <button className="sabaq-btn" onClick={() => expFileRef.current?.click()}>Import JSON</button>
          <input
            ref={expFileRef}
            type="file"
            accept=".json,application/json"
            style={{ display: 'none' }}
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              const raw = await f.text();
              const resp = await chrome.runtime.sendMessage({ type: 'SABAQ_EXPANDED_IMPORT', payload: { raw } });
              if (resp?.ok && resp.valid) {
                setNotice(`Imported ${resp.importedEntries} entries.`);
                await loadExpandedInfo();
              } else {
                setNotice(`Import failed: ${resp?.error ?? 'invalid file'}`);
              }
              if (expFileRef.current) expFileRef.current.value = '';
            }}
          />
          <button
            className="sabaq-btn sabaq-btn-danger"
            onClick={async () => {
              if (!confirm('Clear only the expanded offline dictionary? Your bundled dictionary and saved vocabulary stay untouched.')) return;
              await chrome.runtime.sendMessage({ type: 'SABAQ_EXPANDED_CLEAR' });
              await loadExpandedInfo();
              setNotice('Expanded dictionary cleared.');
            }}
          >
            Clear expanded
          </button>
        </div>

        {showExpanded && (
          <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--sabaq-border)' }}>
            <input
              type="search"
              value={expSearch}
              onChange={(e) => setExpSearch(e.target.value)}
              placeholder="Search discovered words…"
              style={{ width: '100%', padding: '7px 10px', borderRadius: 8, border: '1px solid var(--sabaq-border)', background: 'var(--sabaq-cream)', fontSize: 13, marginBottom: 8 }}
            />
            {expEntries.filter((x) => !expSearch || x.lemma.includes(expSearch.toLowerCase())).length === 0 ? (
              <div style={{ fontSize: 12.5, color: 'var(--sabaq-text-muted)' }}>No discovered entries yet.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 260, overflowY: 'auto' }}>
                {expEntries
                  .filter((x) => !expSearch || x.lemma.includes(expSearch.toLowerCase()))
                  .map((entry) => (
                    <div key={entry.lemma} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '8px 10px', borderRadius: 8, background: 'var(--sabaq-cream)', border: '1px solid var(--sabaq-border)', fontSize: 12.5 }}>
                      <div>
                        <strong className="sabaq-serif">{entry.lemma}</strong>{' '}
                        <span style={{ color: 'var(--sabaq-text-muted)' }}>({entry.meanings.length} meaning{entry.meanings.length === 1 ? '' : 's'} &middot; {entry.meanings[0]?.source})</span>
                      </div>
                      <button
                        className="sabaq-btn sabaq-btn-danger"
                        style={{ padding: '3px 8px', fontSize: 11 }}
                        onClick={async () => {
                          await chrome.runtime.sendMessage({ type: 'SABAQ_EXPANDED_DELETE', payload: { lemma: entry.lemma } });
                          await loadExpandedInfo();
                        }}
                      >
                        Remove
                      </button>
                    </div>
                  ))}
              </div>
            )}
          </div>
        )}
      </Section>

      {/* Privacy */}
      <Section title="Privacy &amp; Data Controls">
        <Row label="Adaptive personalization" desc="Remember words you find difficult so explanations avoid circular unfamiliar vocabulary.">
          <input
            type="checkbox"
            checked={settings.enablePersonalization}
            onChange={(e) => save({ enablePersonalization: e.target.checked })}
          />
        </Row>
        <Row label="Lookup history" desc="Keep a private local list of recently looked-up words.">
          <input
            type="checkbox"
            checked={settings.enableLookupHistory}
            onChange={(e) => save({ enableLookupHistory: e.target.checked })}
          />
        </Row>
        <Row label="Store original sentences" desc="Save the surrounding sentence alongside saved vocabulary items.">
          <input
            type="checkbox"
            checked={settings.enableOriginalSentenceStorage}
            onChange={(e) => save({ enableOriginalSentenceStorage: e.target.checked })}
          />
        </Row>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, paddingTop: 12, borderTop: '1px solid var(--sabaq-border)' }}>
          <button
            className="sabaq-btn"
            onClick={async () => {
              await chrome.runtime.sendMessage({ type: 'SABAQ_CLEAR_CACHE' });
              setNotice('Temporary cache cleared.');
            }}
          >
            Clear cache
          </button>
          <button
            className="sabaq-btn"
            onClick={async () => {
              await clearLookupHistory();
              setNotice('Lookup history cleared.');
            }}
          >
            Clear history
          </button>
          <button
            className="sabaq-btn"
            onClick={async () => {
              await clearFamiliarity();
              setNotice('Vocabulary profile reset.');
            }}
          >
            Reset personalization
          </button>
          <button
            className="sabaq-btn sabaq-btn-danger"
            onClick={async () => {
              if (!confirm('Delete ALL locally stored Sabaq data (saved words, history, profile, and settings)?')) return;
              await deleteAllLocalData();
              setSettings({ ...DEFAULT_SETTINGS });
              setNotice('All local data deleted.');
            }}
          >
            Delete all local data
          </button>
        </div>
      </Section>

      {/* Site exclusions */}
      <Section title="Website Exclusion List">
        <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
          <input
            type="text"
            value={newHost}
            onChange={(e) => setNewHost(e.target.value)}
            placeholder="example.com"
            style={{
              flex: 1,
              padding: '7px 10px',
              borderRadius: 8,
              border: '1px solid var(--sabaq-border)',
              background: 'var(--sabaq-cream)',
              fontSize: 13,
            }}
          />
          <button className="sabaq-btn" onClick={addHost}>Pause site</button>
        </div>
        {settings.excludedHosts.length === 0 ? (
          <div style={{ fontSize: 12.5, color: 'var(--sabaq-text-muted)' }}>No paused websites.</div>
        ) : (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {settings.excludedHosts.map((h) => (
              <span
                key={h}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  background: 'var(--sabaq-surface-alt)',
                  padding: '4px 10px',
                  borderRadius: 99,
                  fontSize: 12.5,
                }}
              >
                {h}
                <button
                  onClick={() => removeHost(h)}
                  style={{ border: 'none', background: 'none', cursor: 'pointer', fontSize: 14, lineHeight: 1 }}
                  aria-label={`Remove ${h}`}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
      </Section>

      {/* Permissions transparency */}
      <Section title="Permissions &amp; Pronunciation">
        <Row label="Preferred pronunciation accent" desc="Uses local device English voices only — no audio is sent over the network.">
          <select
            value={settings.preferredVoiceLang}
            onChange={(e) => save({ preferredVoiceLang: e.target.value as UserSettings['preferredVoiceLang'] })}
            style={selectStyle}
          >
            <option value="any">Default local English</option>
            <option value="en-US">English (US)</option>
            <option value="en-GB">English (UK)</option>
          </select>
        </Row>
        <div style={{ fontSize: 12.5, color: 'var(--sabaq-text-muted)', paddingTop: 10, borderTop: '1px solid var(--sabaq-border)', lineHeight: 1.65 }}>
          <div><strong>storage:</strong> Saves your settings, vocabulary library, and preferences locally.</div>
          <div><strong>activeTab:</strong> Reads the current site hostname only when you open the popup to pause/resume Sabaq.</div>
          <div><strong>Page access (http/https):</strong> Needed solely to show the floating icon and extract the sentence containing text you explicitly select. Zero data leaves your browser.</div>
        </div>
      </Section>
    </div>
  );
}

const selectStyle: React.CSSProperties = {
  padding: '6px 10px',
  borderRadius: 8,
  border: '1px solid var(--sabaq-border)',
  background: 'var(--sabaq-cream)',
  fontSize: 13,
};

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section
      style={{
        background: 'var(--sabaq-ivory)',
        border: '1px solid var(--sabaq-border)',
        borderRadius: 12,
        padding: 20,
        marginBottom: 16,
      }}
    >
      <h2 className="sabaq-serif" style={{ margin: '0 0 12px 0', fontSize: 19 }}>{title}</h2>
      {children}
    </section>
  );
}

function Row({ label, desc, children }: { label: string; desc: string; children: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, padding: '10px 0' }}>
      <div>
        <div style={{ fontSize: 13.5, fontWeight: 600 }}>{label}</div>
        <div style={{ fontSize: 12, color: 'var(--sabaq-text-muted)' }}>{desc}</div>
      </div>
      <div>{children}</div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<Settings />);
