import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  clearVocabulary,
  deleteVocabularyItem,
  exportVocabularyAsCsv,
  exportVocabularyAsJson,
  getAllVocabulary,
  getLookupHistory,
  getSettings,
  HistoryEntry,
  saveVocabularyItem,
  validateImportedJson,
} from '../storage/index';
import '../styles/theme.css';
import { DEFAULT_SETTINGS, UserSettings, VocabularyItem } from '../types/index';

type Tab = 'all' | 'phrases' | 'favorites' | 'familiar' | 'difficult' | 'history' | 'review';

function downloadFile(name: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

function speak(text: string) {
  if (!('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-US';
  u.rate = 0.95;
  window.speechSynthesis.speak(u);
}

function Dashboard() {
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [items, setItems] = useState<VocabularyItem[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [tab, setTab] = useState<Tab>('all');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'alpha'>('newest');
  const [statusMsg, setStatusMsg] = useState('');
  const [reviewIdx, setReviewIdx] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const reload = async () => {
    const [s, v, h] = await Promise.all([getSettings(), getAllVocabulary(), getLookupHistory(100)]);
    setSettings(s);
    document.documentElement.setAttribute('data-theme', s.theme);
    setItems(v);
    setHistory(h);
  };

  useEffect(() => { reload(); }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = items.filter((it) => {
      if (tab === 'phrases' && !it.isPhrase && !it.isIdiom) return false;
      if (tab === 'favorites' && !it.isFavorite) return false;
      if (tab === 'familiar' && it.familiarity !== 'familiar') return false;
      if (tab === 'difficult' && it.familiarity !== 'difficult') return false;
      if (q) {
        return (
          it.expression.toLowerCase().includes(q) ||
          it.contextualMeaning.toLowerCase().includes(q) ||
          (it.note ?? '').toLowerCase().includes(q)
        );
      }
      return true;
    });
    if (sortBy === 'oldest') list = [...list].reverse();
    if (sortBy === 'alpha') list = [...list].sort((a, b) => a.expression.localeCompare(b.expression));
    return list;
  }, [items, tab, search, sortBy]);

  const dueForReview = useMemo(
    () => items.filter((it) => it.familiarity !== 'familiar'),
    [items]
  );

  const updateItem = async (item: VocabularyItem, patch: Partial<VocabularyItem>) => {
    const updated = { ...item, ...patch };
    await saveVocabularyItem(updated);
    setItems((prev) => prev.map((x) => (x.id === item.id ? updated : x)));
  };

  const removeItem = async (id: string) => {
    await deleteVocabularyItem(id);
    setItems((prev) => prev.filter((x) => x.id !== id));
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = validateImportedJson(text);
    if (!res.valid) {
      setStatusMsg(`Import failed: ${res.error}`);
      return;
    }
    for (const it of res.items) {
      await saveVocabularyItem(it);
    }
    await reload();
    setStatusMsg(`Imported ${res.items.length} vocabulary entries.`);
    if (fileRef.current) fileRef.current.value = '';
  };

  const handleClearAll = async () => {
    if (!confirm('Clear all saved vocabulary? This cannot be undone.')) return;
    await clearVocabulary();
    await reload();
    setStatusMsg('Vocabulary library cleared.');
  };

  const gradeReview = async (item: VocabularyItem, known: boolean) => {
    const nextInterval = known ? Math.max(2, Math.round(item.intervalDays * item.easeFactor)) : 1;
    await updateItem(item, {
      reviewCount: item.reviewCount + 1,
      lastReviewedAt: Date.now(),
      intervalDays: nextInterval,
      nextReviewAt: Date.now() + nextInterval * 86400000,
      familiarity: known ? 'familiar' : 'difficult',
    });
    setShowAnswer(false);
    setReviewIdx((prev) => (prev + 1) % Math.max(1, dueForReview.length));
  };

  const navItems: Array<{ id: Tab; label: string; count?: number }> = [
    { id: 'all', label: 'Saved words', count: items.length },
    { id: 'phrases', label: 'Phrases & idioms', count: items.filter((x) => x.isPhrase || x.isIdiom).length },
    { id: 'favorites', label: 'Favorites', count: items.filter((x) => x.isFavorite).length },
    { id: 'familiar', label: 'Familiar', count: items.filter((x) => x.familiarity === 'familiar').length },
    { id: 'difficult', label: 'Difficult', count: items.filter((x) => x.familiarity === 'difficult').length },
    { id: 'history', label: 'Recently viewed', count: history.length },
    ...(settings.enableLearningMode ? [{ id: 'review' as Tab, label: 'Flashcard review', count: dueForReview.length }] : []),
  ];

  return (
    <div style={{ display: 'flex', minHeight: '100vh', background: 'var(--sabaq-cream)' }}>
      {/* Sidebar */}
      <aside
        style={{
          width: 248,
          background: 'var(--sabaq-ivory)',
          borderRight: '1px solid var(--sabaq-border)',
          padding: 20,
          display: 'flex',
          flexDirection: 'column',
          gap: 18,
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <img src="assets/icons/sabaq-48.png" alt="Sabaq" style={{ width: 36, height: 36, borderRadius: 9 }} />
          <div>
            <div className="sabaq-wordmark" lang="ur" dir="rtl" style={{ fontSize: 22, lineHeight: 1.75, color: 'var(--sabaq-green)' }}>سبق</div>
            <div style={{ fontSize: 11, color: 'var(--sabaq-text-muted)', marginTop: -2 }}>Vocabulary Library</div>
          </div>
        </div>

        <nav style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {navItems.map((n) => (
            <button
              key={n.id}
              onClick={() => setTab(n.id)}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '9px 12px',
                borderRadius: 8,
                border: 'none',
                background: tab === n.id ? 'var(--sabaq-green)' : 'transparent',
                color: tab === n.id ? '#f8f5ec' : 'var(--sabaq-text)',
                fontSize: 13.5,
                fontWeight: tab === n.id ? 600 : 500,
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              <span>{n.label}</span>
              <span style={{ fontSize: 11.5, opacity: 0.8 }}>{n.count}</span>
            </button>
          ))}
        </nav>

        <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <a href="settings.html" className="sabaq-btn" style={{ textDecoration: 'none' }}>Settings &amp; Privacy</a>
        </div>
      </aside>

      {/* Main content */}
      <main style={{ flex: 1, padding: '28px 36px', maxWidth: 960 }}>
        <header style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 20 }}>
          <h1 className="sabaq-serif" style={{ margin: 0, fontSize: 28 }}>
            {navItems.find((n) => n.id === tab)?.label ?? 'Library'}
          </h1>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button className="sabaq-btn" onClick={() => downloadFile('sabaq-vocabulary.json', exportVocabularyAsJson(items), 'application/json')}>
              Export JSON
            </button>
            <button className="sabaq-btn" onClick={() => downloadFile('sabaq-vocabulary.csv', exportVocabularyAsCsv(items), 'text/csv;charset=utf-8')}>
              Export CSV
            </button>
            <button className="sabaq-btn" onClick={() => fileRef.current?.click()}>Import JSON</button>
            <input ref={fileRef} type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={handleImport} />
            {items.length > 0 && (
              <button className="sabaq-btn sabaq-btn-danger" onClick={handleClearAll}>Clear all</button>
            )}
          </div>
        </header>

        {statusMsg && (
          <div style={{ background: 'var(--sabaq-surface-alt)', border: '1px solid var(--sabaq-gold)', borderRadius: 8, padding: '8px 12px', marginBottom: 16, fontSize: 13 }}>
            {statusMsg}
          </div>
        )}

        {tab === 'history' ? (
          history.length === 0 ? (
            <EmptyState title="No recent lookups yet" text="Words you look up appear here locally when lookup history is enabled." />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {history.map((h) => (
                <div key={h.id} style={cardStyle}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                    <span className="sabaq-serif" style={{ fontSize: 17, fontWeight: 600 }}>
                      {h.expression} <em style={{ fontSize: 12, color: 'var(--sabaq-text-muted)', fontFamily: 'var(--sabaq-font-sans)' }}>{h.partOfSpeech}</em>
                    </span>
                    <span style={{ fontSize: 11.5, color: 'var(--sabaq-text-muted)' }}>
                      {new Date(h.lookedUpAt).toLocaleDateString()}
                    </span>
                  </div>
                  <p style={{ margin: '4px 0 0 0', fontSize: 14 }}>{h.contextualMeaning}</p>
                </div>
              ))}
            </div>
          )
        ) : tab === 'review' ? (
          dueForReview.length === 0 ? (
            <EmptyState title="Nothing to review right now" text="Save new words while reading to build your spaced-repetition deck." />
          ) : (
            (() => {
              const card = dueForReview[reviewIdx % dueForReview.length];
              return (
                <div style={{ ...cardStyle, maxWidth: 520, margin: '24px auto', textAlign: 'center', padding: 32 }}>
                  <div style={{ fontSize: 11.5, color: 'var(--sabaq-text-muted)', marginBottom: 8 }}>
                    Card {(reviewIdx % dueForReview.length) + 1} of {dueForReview.length}
                  </div>
                  <div className="sabaq-serif" style={{ fontSize: 30, fontWeight: 700, marginBottom: 12 }}>
                    {card.expression}
                  </div>
                  {card.originalSentence && (
                    <p style={{ fontSize: 14, color: 'var(--sabaq-text-muted)', fontStyle: 'italic', marginBottom: 16 }}>
                      “{card.originalSentence}”
                    </p>
                  )}
                  {showAnswer ? (
                    <>
                      <p style={{ fontSize: 15.5, margin: '12px 0 20px 0' }}>{card.contextualMeaning}</p>
                      <div style={{ display: 'flex', justifyContent: 'center', gap: 10 }}>
                        <button className="sabaq-btn" onClick={() => gradeReview(card, false)}>Still learning</button>
                        <button className="sabaq-btn sabaq-btn-primary" onClick={() => gradeReview(card, true)}>I know this</button>
                      </div>
                    </>
                  ) : (
                    <button className="sabaq-btn sabaq-btn-primary" onClick={() => setShowAnswer(true)}>Show meaning</button>
                  )}
                </div>
              );
            })()
          )
        ) : (
          <>
            <div style={{ display: 'flex', gap: 10, marginBottom: 18 }}>
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search saved words, meanings, or notes…"
                style={{
                  flex: 1,
                  padding: '9px 12px',
                  borderRadius: 8,
                  border: '1px solid var(--sabaq-border)',
                  background: 'var(--sabaq-ivory)',
                  fontSize: 13.5,
                }}
              />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'newest' | 'oldest' | 'alpha')}
                style={{
                  padding: '9px 12px',
                  borderRadius: 8,
                  border: '1px solid var(--sabaq-border)',
                  background: 'var(--sabaq-ivory)',
                  fontSize: 13.5,
                }}
              >
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
                <option value="alpha">A – Z</option>
              </select>
            </div>

            {filtered.length === 0 ? (
              <EmptyState
                title={items.length === 0 ? 'Your reading library is empty' : 'No matching words'}
                text={
                  items.length === 0
                    ? 'Select any unfamiliar word on a webpage, click the green Sabaq icon, and press Save to build your personal vocabulary locally.'
                    : 'Try clearing your search or switching filters.'
                }
              />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {filtered.map((item) => (
                  <div key={item.id} style={cardStyle}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                      <div>
                        <span className="sabaq-serif" style={{ fontSize: 19, fontWeight: 600 }}>{item.expression}</span>
                        <span style={{ marginLeft: 8, fontSize: 12, fontStyle: 'italic', color: 'var(--sabaq-text-muted)' }}>
                          {item.partOfSpeech}
                        </span>
                      </div>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button className="sabaq-btn" style={{ padding: '4px 9px', fontSize: 11.5 }} onClick={() => speak(item.expression)}>
                          Listen
                        </button>
                        <button
                          className="sabaq-btn"
                          style={{ padding: '4px 9px', fontSize: 11.5 }}
                          onClick={() => updateItem(item, { isFavorite: !item.isFavorite })}
                        >
                          {item.isFavorite ? 'Unfavorite' : 'Favorite'}
                        </button>
                        <button
                          className="sabaq-btn"
                          style={{ padding: '4px 9px', fontSize: 11.5 }}
                          onClick={() =>
                            updateItem(item, {
                              familiarity: item.familiarity === 'familiar' ? 'learning' : 'familiar',
                            })
                          }
                        >
                          {item.familiarity === 'familiar' ? 'Familiar' : 'Mark understood'}
                        </button>
                        <button
                          className="sabaq-btn sabaq-btn-danger"
                          style={{ padding: '4px 9px', fontSize: 11.5 }}
                          onClick={() => removeItem(item.id)}
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                    <p style={{ margin: '6px 0', fontSize: 14.5 }}>{item.contextualMeaning}</p>
                    {item.originalSentence && (
                      <p style={{ margin: '4px 0', fontSize: 13, color: 'var(--sabaq-text-muted)', fontStyle: 'italic' }}>
                        “{item.originalSentence}”
                      </p>
                    )}
                    <input
                      type="text"
                      defaultValue={item.note ?? ''}
                      placeholder="Add a personal note…"
                      onBlur={(e) => {
                        if (e.target.value !== (item.note ?? '')) {
                          updateItem(item, { note: e.target.value });
                        }
                      }}
                      style={{
                        marginTop: 8,
                        width: '100%',
                        padding: '6px 9px',
                        fontSize: 12.5,
                        borderRadius: 6,
                        border: '1px solid var(--sabaq-border)',
                        background: 'var(--sabaq-cream)',
                      }}
                    />
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}

const cardStyle: React.CSSProperties = {
  background: 'var(--sabaq-ivory)',
  border: '1px solid var(--sabaq-border)',
  borderRadius: 12,
  padding: 16,
};

function EmptyState({ title, text }: { title: string; text: string }) {
  return (
    <div style={{ ...cardStyle, textAlign: 'center', padding: 48 }}>
      <div className="sabaq-serif" style={{ fontSize: 20, fontWeight: 600, marginBottom: 8 }}>{title}</div>
      <p style={{ margin: 0, color: 'var(--sabaq-text-muted)', fontSize: 14, maxWidth: 420, marginInline: 'auto' }}>{text}</p>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<Dashboard />);
