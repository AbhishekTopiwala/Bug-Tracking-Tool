import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bot, Play, ExternalLink, RefreshCw, CheckCircle2, XCircle, Clock, Sparkles, Zap, Trash2 } from 'lucide-react';
import { useAgent } from '../../contexts/AgentContext';
import { toast } from 'react-hot-toast';

const PRESETS = [
  {
    label: 'User Signup Validation',
    module: 'Authentication',
    url: 'https://staging-app.example.com/signup',
    instructions: 'Go to the signup page, type invalid email "test@invalid", leave password empty, click Submit, and assert that validation error messages appear for both fields.'
  },
  {
    label: 'Login Flow',
    module: 'Authentication',
    url: 'https://staging-app.example.com/login',
    instructions: 'Type email "qa.user@example.com", password "Password123!", click Login, and check if user is redirected to the dashboard page.'
  },
  {
    label: 'Checkout Coupon Validation',
    module: 'Checkout',
    url: 'https://staging-app.example.com/cart',
    instructions: 'Click Proceed to Checkout, enter discount code "DISCOUNT10", click Apply, and verify that the 10% discount is applied to the total amount.'
  },
  {
    label: 'Navigation Health Check',
    module: 'Navigation',
    url: 'https://staging-app.example.com',
    instructions: 'Click all top navbar links (Pricing, Features, Contact), and verify that no 404 error pages appear.'
  }
];

export default function AgentDashboardPage() {
  const navigate = useNavigate();
  const { runs, loading, triggerRun, refreshRuns, deleteRun, deleteAllRuns } = useAgent();

  const [targetUrl, setTargetUrl] = useState('');
  const [instructions, setInstructions] = useState('');
  const [moduleCategory, setModuleCategory] = useState('Authentication');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  const handleApplyPreset = (preset) => {
    setTargetUrl(preset.url);
    setInstructions(preset.instructions);
    setModuleCategory(preset.module);
    toast.success(`Applied preset: ${preset.label}`);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!targetUrl || !instructions) {
      toast.error('Please provide both Target URL and Test Instructions');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await triggerRun({
        targetUrl,
        instructions,
        moduleCategory,
      });

      toast.success('AI Test Run Launched!');
      if (res?.scanId) {
        navigate(`/qa/agent/runs/${res.scanId}`);
      }
    } catch (err) {
      toast.error(err.message || 'Failed to start AI test run');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteRun = async (e, scanId) => {
    e.stopPropagation();
    if (!window.confirm('Are you sure you want to delete this test run?')) return;
    setDeletingId(scanId);
    try {
      await deleteRun(scanId);
      toast.success('Test run deleted successfully');
    } catch (err) {
      toast.error('Failed to delete test run: ' + err.message);
    } finally {
      setDeletingId(null);
    }
  };

  const handleClearAllRuns = async () => {
    if (!window.confirm(`Are you sure you want to delete all ${runs.length} test runs? This action cannot be undone.`)) return;
    try {
      await deleteAllRuns();
      toast.success('All test runs cleared successfully');
    } catch (err) {
      toast.error('Failed to clear test runs: ' + err.message);
    }
  };

  return (
    <div className="agent-container">
      {/* Header */}
      <div className="agent-header">
        <div className="agent-title-group">
          <div className="agent-icon-badge">
            <Bot size={28} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <h1>AI Testing Bot</h1>
              <span
                style={{
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  padding: '3px 10px',
                  borderRadius: 999,
                  background: 'rgba(79, 70, 229, 0.12)',
                  color: '#4f46e5',
                  border: '1px solid rgba(79, 70, 229, 0.25)',
                }}
              >
                Coming Soon
              </span>
            </div>
            <p>Execute autonomous web scenario tests using natural language instructions</p>
          </div>
        </div>
      </div>

      {/* Coming Soon Card */}
      <div
        className="agent-card"
        style={{
          textAlign: 'center',
          padding: '56px 28px',
          maxWidth: 680,
          margin: '24px auto',
        }}
      >
        <div
          style={{
            width: 64,
            height: 64,
            borderRadius: 16,
            background: 'rgba(79, 70, 229, 0.1)',
            color: '#4f46e5',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: 18,
          }}
        >
          <Sparkles size={30} />
        </div>
        <h2 style={{ fontSize: '1.5rem', fontWeight: 700, marginBottom: 10 }}>
          AI Testing Bot is Coming Soon
        </h2>
        <p style={{ color: '#64748b', lineHeight: 1.6, maxWidth: 500, margin: '0 auto 24px' }}>
          We are upgrading our autonomous browser testing engine for reliable multi-step execution
          and live screenshot telemetry. In the meantime, you can generate formal bug reports and
          test cases instantly using AI.
        </p>
        <div style={{ display: 'inline-flex', gap: 12, flexWrap: 'wrap', justifyContent: 'center' }}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => navigate('/qa/ai-generator')}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}
          >
            <Zap size={16} />
            Open AI Bug Generator
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => navigate('/qa/test-cases')}
          >
            Go to Test Cases
          </button>
        </div>
      </div>

      {/* Inactive / Commented out until AI Testing Bot v2 launch
      <div className="agent-card">
        ...
      </div>
      */}
    </div>
  );
}
/*
  Legacy active JSX kept for reference:
  PRESETS, handleApplyPreset, handleSubmit, handleDeleteRun, handleClearAllRuns,
  runs-table, agent-run-btn — disabled while AI Testing Bot is marked Coming Soon.
*/
