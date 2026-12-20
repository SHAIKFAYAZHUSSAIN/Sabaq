import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { getSettings, updateSettings } from '../storage/index';
import '../styles/theme.css';
import { LookupResponse } from '../types/index';

const DEMO_SENTENCES = [
  {
    word: 'bank',
    sentence: 'He deposited money in the bank.',
    label: 'Financial context',
  },
  {
    word: 'bank',
    sentence: 'He sat on the bank of the river.',
    label: 'Geographical context',
  },
  {
    word: 'gave',
    sentence: 'He finally gave up smoking.',
    label: 'Phrasal verb detection',
  },
];

function Onboarding() {
  const [page, setPage] = useState(0);
  const [activeDemo, setActiveDemo] = useState<number>(0);
  const [demoResult, setDemoResult] = useState<LookupResponse | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    getSettings().then((s) => document.documentElement.setAttribute('data-theme', s.theme));
  }, []);

  useEffect(() => {
    if (page !== 1) return;
    runDemo(activeDemo);
  }, [page, activeDemo]);

  const runDemo = async (idx: number) => {
    setLoading(true);
    const d = DEMO_SENTENCES[idx];
    const start = d.sentence.toLowerCase().indexOf(d.word.toLowerCase());
    try {
      const resp = await chrome.runtime.sendMessage({
        type: 'SABAQ_LOOKUP',
        payload: {
          selectedText: d.word,
          sentence: d.sentence,
          selectionStart: start,
          selectionEnd: start + d.word.length,
        },
      });
      if (resp?.ok && resp.result) {
        setDemoResult(resp.result);
      } else {
        setDemoResult(null);
      }
    } catch {
      setDemoResult(null);
    } finally {
      setLoading(false);
    }
  };

  const finish = async () => {
    await updateSettings({ onboardingCompleted: true });
    window.close();
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <div
        style={{
          maxWidth: 560,
          width: '100%',
          background: 'var(--sabaq-ivory)',
          border: '1px solid var(--sabaq-border)',
          borderRadius: 16,
          padding: 36,
          boxShadow: 'var(--sabaq-shadow)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
            <img src="assets/icons/sabaq-48.png" alt="Sabaq" style={{ width: 38, height: 38, borderRadius: 10 }} />
            <span className="sabaq-wordmark" lang="ur" dir="rtl" style={{ fontSize: 24, lineHeight: 1.85, color: 'var(--sabaq-green)' }}>سبق</span>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                style={{
                  width: i === page ? 20 : 8,
                  height: 8,
                  borderRadius: 99,
                  background: i === page ? 'var(--sabaq-green)' : 'var(--sabaq-border)',
                  transition: 'all 160ms ease',
                }}
              />
            ))}
          </div>
        </div>

        {page === 0 && (
          <div>
            <div className="sabaq-wordmark" lang="ur" dir="rtl" style={{ fontSize: 44, lineHeight: 1.9, color: 'var(--sabaq-green)', marginBottom: 4 }}>
              سبق
            </div>
            <h1 className="sabaq-serif" style={{ fontSize: 28, margin: '0 0 12px 0', lineHeight: 1.25 }}>
              Every word, in your words.
            </h1>
            <p style={{ fontSize: 15.5, color: 'var(--sabaq-text-muted)', margin: '0 0 24px 0' }}>
              Sabaq is a quiet, offline-capable reading companion. Select any unfamiliar word or phrase on a webpage,
              click the small green Sabaq icon, and understand what it means right inside its original sentence.
            </p>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <button className="sabaq-btn" onClick={finish}>Skip</button>
              <button className="sabaq-btn sabaq-btn-primary" onClick={() => setPage(1)}>See how it works</button>
            </div>
          </div>
        )}

        {page === 1 && (
          <div>
            <h2 className="sabaq-serif" style={{ fontSize: 26, margin: '0 0 10px 0' }}>
              Select. Understand. Continue.
            </h2>
            <p style={{ fontSize: 14, color: 'var(--sabaq-text-muted)', margin: '0 0 16px 0' }}>
              Click a sentence below — the real local Sabaq engine will analyze it right now on your device.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
              {DEMO_SENTENCES.map((d, idx) => (
                <button
                  key={idx}
                  className="sabaq-btn"
                  onClick={() => setActiveDemo(idx)}
                  style={{
                    justifyContent: 'space-between',
                    textAlign: 'left',
                    padding: '10px 12px',
                    borderColor: activeDemo === idx ? 'var(--sabaq-green)' : 'var(--sabaq-border)',
                    background: activeDemo === idx ? 'var(--sabaq-surface-alt)' : 'var(--sabaq-ivory)',
                  }}
                >
                  <span>“{d.sentence}”</span>
                  <span style={{ fontSize: 11, color: 'var(--sabaq-text-muted)', marginLeft: 8 }}>{d.label}</span>
                </button>
              ))}
            </div>

            <div
              style={{
                background: 'var(--sabaq-cream)',
                border: '1px solid var(--sabaq-border)',
                borderLeft: '3px solid var(--sabaq-gold)',
                borderRadius: '0 10px 10px 0',
                padding: 14,
                marginBottom: 20,
                minHeight: 82,
              }}
            >
              {loading ? (
                <span style={{ fontSize: 13, color: 'var(--sabaq-text-muted)' }}>Analyzing locally…</span>
              ) : demoResult ? (
                <>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 4 }}>
                    <strong className="sabaq-serif" style={{ fontSize: 17 }}>{demoResult.resolvedExpression}</strong>
                    <span style={{ fontSize: 11.5, fontStyle: 'italic', color: 'var(--sabaq-text-muted)' }}>
                      {demoResult.partOfSpeech}
                    </span>
                  </div>
                  <div style={{ fontSize: 14 }}>{demoResult.contextualMeaning}</div>
                </>
              ) : (
                <span style={{ fontSize: 13, color: 'var(--sabaq-text-muted)' }}>
                  Local engine is waking up — click a sentence above again.
                </span>
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <button className="sabaq-btn" onClick={() => setPage(0)}>Back</button>
              <button className="sabaq-btn sabaq-btn-primary" onClick={() => setPage(2)}>Next</button>
            </div>
          </div>
        )}

        {page === 2 && (
          <div>
            <h2 className="sabaq-serif" style={{ fontSize: 26, margin: '0 0 12px 0' }}>
              Your reading stays yours.
            </h2>
            <p style={{ fontSize: 14.5, color: 'var(--sabaq-text-muted)', margin: '0 0 18px 0' }}>
              Everything runs locally inside your browser using the bundled Open English WordNet dictionary and
              Sabaq’s offline contextual ranking model.
            </p>
            <ul style={{ margin: '0 0 24px 0', paddingLeft: 20, fontSize: 14, lineHeight: 1.75 }}>
              <li>No API keys, no user accounts, no subscriptions.</li>
              <li>No ads, no tracking scripts, no daily lookup limits.</li>
              <li>No text you read is ever sent to external servers.</li>
              <li>Full controls to pause, clear history, or delete all local data.</li>
            </ul>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <button className="sabaq-btn" onClick={() => setPage(1)}>Back</button>
              <button className="sabaq-btn sabaq-btn-primary" onClick={finish}>Start reading</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<Onboarding />);
