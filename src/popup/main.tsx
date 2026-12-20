import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { getAllVocabulary, getSettings, updateSettings } from '../storage/index';
import '../styles/theme.css';
import { DEFAULT_SETTINGS, ThemeMode, UserSettings, VocabularyItem } from '../types/index';

function Popup() {
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [recentWords, setRecentWords] = useState<VocabularyItem[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [currentHost, setCurrentHost] = useState<string>('');
  const [currentTabUrl, setCurrentTabUrl] = useState<string>('');
  const [wordCount, setWordCount] = useState<number>(0);

  useEffect(() => {
    (async () => {
      const s = await getSettings();
      setSettings(s);
      document.documentElement.setAttribute('data-theme', s.theme);

      const vocab = await getAllVocabulary();
      setRecentWords(vocab.slice(0, 4));
      setWordCount(vocab.length);

      try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (tab?.url && /^https?:\/\//.test(tab.url)) {
          setCurrentHost(new URL(tab.url).hostname);
          setCurrentTabUrl(tab.url);
        }
      } catch {
        // Ignore restricted tabs
      }

      try {
        const resp = await chrome.runtime.sendMessage({ type: 'SABAQ_STATUS' });
        if (resp?.ok) setStatus('ready');
        else setStatus('error');
      } catch {
        setStatus('error');
      }
    })();
  }, []);

  const toggleEnabled = async () => {
    const next = await updateSettings({ enabled: !settings.enabled });
    setSettings(next);
  };

  const toggleSiteExclusion = async () => {
    if (!currentHost) return;
    const isExcluded = settings.excludedHosts.includes(currentHost);
    const excludedHosts = isExcluded
      ? settings.excludedHosts.filter((h) => h !== currentHost)
      : [...settings.excludedHosts, currentHost];
    const next = await updateSettings({ excludedHosts });
    setSettings(next);
  };

  const cycleTheme = async () => {
    const order: ThemeMode[] = ['light', 'dark', 'system'];
    const idx = order.indexOf(settings.theme);
    const theme = order[(idx + 1) % order.length];
    const next = await updateSettings({ theme });
    setSettings(next);
    document.documentElement.setAttribute('data-theme', theme);
  };

  const openPage = (page: string) => {
    chrome.tabs.create({ url: chrome.runtime.getURL(page) });
  };

  const sitePaused = Boolean(currentHost && settings.excludedHosts.includes(currentHost));

  return (
    <div style={{ width: 320, padding: 16, background: 'var(--sabaq-cream)', color: 'var(--sabaq-text)' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <img
            src="assets/icons/sabaq-48.png"
            alt="Sabaq"
            style={{ width: 36, height: 36, borderRadius: 10, border: '1px solid var(--sabaq-border)' }}
          />
          <div>
            <div className="sabaq-wordmark" lang="ur" dir="rtl" style={{ fontSize: 22, lineHeight: 1.75, color: 'var(--sabaq-green)' }}>
              سبق
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--sabaq-text-muted)', marginTop: -2 }}>
              Every word, in your words.
            </div>
          </div>
        </div>
        <button className="sabaq-btn" onClick={cycleTheme} title="Switch theme" style={{ padding: '5px 9px', fontSize: 11.5 }}>
          {settings.theme === 'light' ? 'Light' : settings.theme === 'dark' ? 'Dark' : 'Auto'}
        </button>
      </div>

      {/* Status + Enable toggle */}
      <div
        style={{
          background: 'var(--sabaq-ivory)',
          border: '1px solid var(--sabaq-border)',
          borderRadius: 10,
          padding: 12,
          marginBottom: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
          <div>
            <div style={{ fontSize: 13, fontWeight: 600 }}>Reading companion</div>
            <div style={{ fontSize: 11.5, color: 'var(--sabaq-text-muted)' }}>
              {status === 'ready'
                ? 'Ready offline on this device'
                : status === 'loading'
                  ? 'Preparing local dictionary…'
                  : 'Tap retry to wake local engine'}
            </div>
          </div>
          <button
            className={`sabaq-btn ${settings.enabled ? 'sabaq-btn-primary' : ''}`}
            onClick={toggleEnabled}
            style={{ padding: '5px 12px', fontSize: 12 }}
          >
            {settings.enabled ? 'On' : 'Off'}
          </button>
        </div>

        {currentHost && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 8, borderTop: '1px solid var(--sabaq-border)' }}>
            <span style={{ fontSize: 11.5, color: 'var(--sabaq-text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 180 }}>
              {currentHost}
            </span>
            <button className="sabaq-btn" onClick={toggleSiteExclusion} style={{ padding: '3px 8px', fontSize: 11 }}>
              {sitePaused ? 'Resume here' : 'Pause here'}
            </button>
          </div>
        )}
      </div>

      {/* Recent saved words */}
      <div style={{ marginBottom: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <span style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.07em', textTransform: 'uppercase', color: 'var(--sabaq-text-muted)' }}>
            Recent words ({wordCount})
          </span>
        </div>
        {recentWords.length === 0 ? (
          <div style={{ fontSize: 12.5, color: 'var(--sabaq-text-muted)', background: 'var(--sabaq-ivory)', border: '1px solid var(--sabaq-border)', borderRadius: 10, padding: 12 }}>
            Select any word on a webpage and click the green Sabaq icon to understand it in context.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {recentWords.map((w) => (
              <div
                key={w.id}
                style={{
                  background: 'var(--sabaq-ivory)',
                  border: '1px solid var(--sabaq-border)',
                  borderRadius: 8,
                  padding: '8px 10px',
                }}
              >
                <div className="sabaq-serif" style={{ fontSize: 13.5, fontWeight: 600 }}>{w.expression}</div>
                <div style={{ fontSize: 11.5, color: 'var(--sabaq-text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {w.contextualMeaning}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Navigation */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 8 }}>
        <button
          className="sabaq-btn sabaq-btn-primary"
          onClick={() => openPage('reader.html')}
          style={{ width: '100%' }}
        >
          Open PDF Reader
        </button>
        {currentTabUrl && /\.pdf($|\?)/i.test(currentTabUrl) && (
          <button
            className="sabaq-btn"
            onClick={() => chrome.tabs.create({ url: `${chrome.runtime.getURL('reader.html')}?url=${encodeURIComponent(currentTabUrl)}` })}
            style={{ width: '100%', borderColor: 'var(--sabaq-gold)' }}
          >
            Open this PDF
          </button>
        )}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <button className="sabaq-btn" onClick={() => openPage('dashboard.html')}>
          Vocabulary Library
        </button>
        <button className="sabaq-btn" onClick={() => openPage('settings.html')}>
          Settings &amp; Privacy
        </button>
      </div>
      <div style={{ textAlign: 'center', marginTop: 10 }}>
        <button
          onClick={() => openPage('onboarding.html')}
          style={{ background: 'none', border: 'none', color: 'var(--sabaq-text-muted)', fontSize: 11.5, cursor: 'pointer', textDecoration: 'underline' }}
        >
          Open interactive guide
        </button>
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<Popup />);
