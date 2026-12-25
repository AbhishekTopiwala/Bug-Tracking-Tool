import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Zap, Wand2, Loader2, Copy, CheckCheck, ChevronRight,
  RotateCcw, AlertCircle, ArrowRight, ImagePlus, X
} from 'lucide-react';
import Topbar from '../components/Topbar';
import { generateBugFromNote } from '../services/geminiService';
import { getAllBugs } from '../services/firestoreService';
import toast from 'react-hot-toast';
import { usePlanLimits } from '../hooks/usePlanLimits';

export default function AIGeneratorPage() {
  const [note, setNote] = useState('');
  const [imageBase64, setImageBase64] = useState(null);
  const [imageMimeType, setImageMimeType] = useState(null);
  const [imagePreview, setImagePreview] = useState(null);
  const [imageName, setImageName] = useState('');
  const fileInputRef = useRef(null);
  const inFlightRef = useRef(false);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [history, setHistory] = useState([]);
  const navigate = useNavigate();
  const { canUseAI, incrementAIUsage, aiUsed, aiQuota, isUnlimitedAI } = usePlanLimits();

  const processImageFile = (file) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Please upload a valid image file (PNG, JPG, WEBP)');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      toast.error('Image must be under 4 MB');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result;
      const base64 = String(dataUrl).split(',')[1];
      setImageBase64(base64);
      setImageMimeType(file.type);
      setImagePreview(dataUrl);
      setImageName(file.name || 'pasted-screenshot.png');
    };
    reader.readAsDataURL(file);
  };

  const clearImage = () => {
    setImageBase64(null);
    setImageMimeType(null);
    setImagePreview(null);
    setImageName('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const examples = [
    'video selects 360p instead of 720p when auto quality is enabled',
    'login button not responding on mobile Safari when password autofill is used',
    'search results show deleted items when filtering by date',
    'notification count resets to 0 after page refresh even with unread items',
    'PDF export cuts off last page when document exceeds 10 pages',
  ];

  const handleGenerate = async () => {
    if (inFlightRef.current || loading) return;
    if (!note.trim() && !imageBase64) return toast.error('Please enter a QA note or upload a screenshot');

    // ── Plan limit enforcement ──
    if (!canUseAI()) return;

    inFlightRef.current = true;
    setLoading(true);
    setResult(null);
    try {
      const bug = await generateBugFromNote(note.trim(), imageBase64, imageMimeType);
      setResult(bug);
      setHistory((h) => [{ note: note.trim() || imageName || 'Screenshot Bug', bug, timestamp: new Date() }, ...h.slice(0, 4)]);
      toast.success('Bug report generated! ✨');
      // Track usage AFTER successful generation
      if (!bug?.cached) {
        await incrementAIUsage();
      }
    } catch (err) {
      console.error(err);
      toast.error(err?.message || 'AI generation failed. Check your Gemini API key.');
    } finally {
      inFlightRef.current = false;
      setLoading(false);
    }
  };

  const handleCopy = () => {
    if (!result) return;
    const text = `**${result.title}**\n\nDescription: ${result.description}\n\nSteps:\n${result.stepsToReproduce?.map((s, i) => `${i + 1}. ${s}`).join('\n')}\n\nExpected: ${result.expectedResult}\nActual: ${result.actualResult}\nPriority: ${result.priority}`;
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    toast.success('Copied to clipboard');
  };

  const handleUseInReport = () => {
    navigate('/qa/bugs/new', { state: { prefilled: result } });
  };

  return (
    <>
      <Topbar title="AI Bug Generator" subtitle="Turn your quick QA notes into structured, professional bug reports instantly" />
      <div className="page-container">

        <div className="grid-2" style={{ alignItems: 'start' }}>
          {/* Input Panel */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <div className="ai-panel">
              <div className="ai-label">
                <Zap size={14} className="ai-sparkle" />
                Powered by Gemini AI
              </div>

              <div className="form-group">
                <label className="form-label">Your QA Note</label>
                <textarea
                  id="ai-note-input"
                  className="form-control"
                  placeholder="Describe the bug in your own words... or paste/upload a screenshot below"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  rows={4}
                  style={{ resize: 'none' }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) handleGenerate();
                  }}
                  onPaste={(e) => {
                    const imgItem = Array.from(e.clipboardData?.items || []).find((i) => i.type.startsWith('image/'));
                    if (imgItem) {
                      const file = imgItem.getAsFile();
                      if (file) processImageFile(file);
                    }
                  }}
                />
                <p style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Press Ctrl+Enter to generate • Supports Ctrl+V image paste</p>
              </div>

              {/* Screenshot Upload */}
              <div className="form-group" style={{ marginTop: 4 }}>
                <label className="form-label">Bug Screenshot (Optional)</label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  style={{ display: 'none' }}
                  onChange={(e) => processImageFile(e.target.files?.[0])}
                />
                {!imagePreview ? (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    style={{
                      width: '100%',
                      padding: '14px 16px',
                      borderRadius: 10,
                      border: '1.5px dashed var(--border)',
                      background: 'var(--bg-primary)',
                      color: 'var(--text-secondary)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 8,
                      fontSize: '0.84rem',
                      cursor: 'pointer',
                    }}
                  >
                    <ImagePlus size={16} style={{ color: 'var(--accent)' }} />
                    Upload Screenshot (PNG, JPG, WEBP up to 4 MB)
                  </button>
                ) : (
                  <div
                    style={{
                      position: 'relative',
                      borderRadius: 10,
                      border: '1px solid var(--border)',
                      background: 'var(--bg-primary)',
                      padding: 8,
                    }}
                  >
                    <img
                      src={imagePreview}
                      alt="Bug screenshot preview"
                      style={{ width: '100%', maxHeight: 180, objectFit: 'contain', borderRadius: 6, display: 'block' }}
                    />
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 6, padding: '0 4px' }}>
                      <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {imageName}
                      </span>
                      <button
                        type="button"
                        onClick={clearImage}
                        className="btn btn-ghost btn-sm"
                        style={{ padding: '2px 8px', fontSize: '0.74rem', color: 'var(--danger)', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                      >
                        <X size={13} /> Remove
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
                <button
                  id="ai-generate-btn"
                  className="btn btn-primary"
                  style={{ flex: 1, justifyContent: 'center' }}
                  onClick={handleGenerate}
                  disabled={loading || (!note.trim() && !imageBase64)}
                >
                  {loading ? (
                    <>
                      Generating...
                    </>
                  ) : (
                    <>
                      <Wand2 size={16} />
                      Generate Bug Report
                    </>
                  )}
                </button>
                {(note || imageBase64) && (
                  <button className="btn btn-secondary btn-icon" onClick={() => { setNote(''); clearImage(); setResult(null); }}>
                    <RotateCcw size={16} />
                  </button>
                )}
              </div>

              {/* AI Quota Usage Bar */}
              {!isUnlimitedAI && (
                <div style={{ marginTop: 12, padding: '10px 14px', background: 'var(--bg-primary)', borderRadius: 12, border: '1px solid var(--border-light)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                      AI Credits Used
                    </span>
                    <span style={{ fontSize: '0.78rem', fontWeight: 700, color: aiUsed >= aiQuota ? 'var(--danger)' : 'var(--text-secondary)' }}>
                      {aiUsed} / {aiQuota}
                    </span>
                  </div>
                  <div style={{ height: 5, background: 'var(--border)', borderRadius: 10, overflow: 'hidden' }}>
                    <div style={{
                      height: '100%', borderRadius: 10, transition: 'width 0.4s ease',
                      width: `${Math.min(100, Math.round((aiUsed / aiQuota) * 100))}%`,
                      background: aiUsed >= aiQuota
                        ? 'var(--danger)'
                        : aiUsed / aiQuota > 0.8
                          ? '#f59e0b'
                          : 'var(--accent)',
                    }} />
                  </div>
                  {aiUsed >= aiQuota && (
                    <p style={{ fontSize: '0.7rem', color: 'var(--danger)', marginTop: 6, fontWeight: 600 }}>
                      Monthly quota exhausted. Upgrade your plan to continue.
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Examples */}
            <div className="card" style={{ padding: 20 }}>
              <h4 style={{ color: 'var(--text-secondary)', marginBottom: 12, fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                💡 Try These Examples
              </h4>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {examples.map((ex, i) => (
                  <button
                    key={i}
                    className="btn btn-ghost"
                    style={{ justifyContent: 'flex-start', textAlign: 'left', padding: '8px 12px', fontSize: '0.82rem', gap: 8 }}
                    onClick={() => setNote(ex)}
                  >
                    <ChevronRight size={12} style={{ color: 'var(--accent)', flexShrink: 0 }} />
                    {ex}
                  </button>
                ))}
              </div>
            </div>

            {/* History */}
            {history.length > 0 && (
              <div className="card" style={{ padding: 20 }}>
                <h4 style={{ color: 'var(--text-secondary)', marginBottom: 12, fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                  🕐 Recent Generations
                </h4>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {history.map((h, i) => (
                    <button
                      key={i}
                      className="btn btn-ghost"
                      style={{ justifyContent: 'flex-start', textAlign: 'left', padding: '8px 12px', fontSize: '0.8rem' }}
                      onClick={() => { setNote(h.note); setResult(h.bug); }}
                    >
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {h.bug.title}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Result Panel */}
          <div>
            {loading && (
              <div className="card" style={{ padding: 40, textAlign: 'center' }}>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}>
                  <div style={{ position: 'relative', height: 40, width: 40, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-secondary)', borderRadius: '50%' }}>
                    <Zap size={18} style={{ color: 'var(--accent)' }} />
                  </div>
                  <div>
                    <p style={{ fontWeight: 600, marginBottom: 4 }}>AI is analyzing your note...</p>
                    <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>This takes just a few seconds</p>
                  </div>
                </div>
              </div>
            )}

            {!loading && !result && (
              <div className="empty-state" style={{ padding: 60 }}>
                <Wand2 size={64} />
                <h3>Ready to generate</h3>
                <p>Enter a short QA note on the left and click "Generate Bug Report" to see the magic happen</p>
              </div>
            )}

            {!loading && result && (
              <div className="card animate-slide" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                {/* Header */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                      <span className={`badge badge-${result.priority?.toLowerCase()}`}>{result.priority}</span>
                      <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>AI Generated</span>
                    </div>
                    <h2 style={{ fontSize: '1.1rem', fontWeight: 700, lineHeight: 1.4 }}>{result.title}</h2>
                  </div>
                  <button className="btn btn-ghost btn-icon" onClick={handleCopy} title="Copy">
                    {copied ? <CheckCheck size={16} style={{ color: 'var(--success)' }} /> : <Copy size={16} />}
                  </button>
                </div>

                <div className="divider" />

                {/* Description */}
                {result.description && (
                  <div>
                    <p style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 8 }}>
                      Description
                    </p>
                    <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>{result.description}</p>
                  </div>
                )}

                {/* Steps */}
                {result.stepsToReproduce?.length > 0 && (
                  <div>
                    <p style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 10 }}>
                      Steps to Reproduce
                    </p>
                    <div className="steps-list">
                      {result.stepsToReproduce.map((step, i) => (
                        <div key={i} className="step-item">
                          <div className="step-bullet">{i + 1}</div>
                          <p className="step-text">{step}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Expected vs Actual */}
                <div className="grid-2" style={{ gap: 16 }}>
                  <div style={{ background: 'rgba(34,197,94,0.05)', border: '1px solid rgba(34,197,94,0.15)', borderRadius: 'var(--radius-sm)', padding: 14 }}>
                    <p style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--success)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6 }}>
                      ✓ Expected
                    </p>
                    <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>{result.expectedResult}</p>
                  </div>
                  <div style={{ background: 'rgba(239,68,68,0.05)', border: '1px solid rgba(239,68,68,0.15)', borderRadius: 'var(--radius-sm)', padding: 14 }}>
                    <p style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--danger)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6 }}>
                      ✗ Actual
                    </p>
                    <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>{result.actualResult}</p>
                  </div>
                </div>

                {/* Actions */}
                <div style={{ display: 'flex', gap: 10 }}>
                  <button
                    id="ai-use-report-btn"
                    className="btn btn-primary"
                    style={{ flex: 1, justifyContent: 'center' }}
                    onClick={handleUseInReport}
                  >
                    <ArrowRight size={16} />
                    Use in Bug Report
                  </button>
                  <button className="btn btn-secondary" onClick={handleGenerate}>
                    <RotateCcw size={15} />
                    Regenerate
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
