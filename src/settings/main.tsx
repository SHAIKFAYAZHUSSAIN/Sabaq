import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  clearFamiliarity,
  clearLookupHistory,
  deleteAllLocalData,
  getSettings,
  updateSettings,
} from '../storage/index';
import '../styles/theme.css';
import { DEFAULT_SETTINGS, ReaderLevel, ThemeMode, UserSettings } from '../types/index';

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
    })();
  }, []);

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
