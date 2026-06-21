import React, { useState, useEffect } from 'react';
import { PROVIDER_PRESETS, filterCompatibleModels } from '../../data/providerPresets';
import './ProviderModal.css';

interface SavedProvider {
  id: string;
  name: string;
  baseUrl: string;
  apiKey: string;
}

interface ProviderModalProps {
  open: boolean;
  onClose: () => void;
  onSave: (data: { name: string; baseUrl: string; apiKey: string; models: Array<{ name: string; supportsVision: boolean; contextWindow: number }> }) => void;
  onDelete: (id: string) => void;
  savedProviders: SavedProvider[];
  onRefresh: () => void;
}

function ProviderModal({ open, onClose, onSave, onDelete, savedProviders, onRefresh }: ProviderModalProps) {
  const [selectedSaved, setSelectedSaved] = useState('');
  const [apiName, setApiName] = useState('');
  const [apiUrl, setApiUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [scanning, setScanning] = useState(false);
  const [scanMsg, setScanMsg] = useState('');
  const [scanOk, setScanOk] = useState(false);
  const [models, setModels] = useState<Array<{ name: string; supportsVision: boolean; contextWindow: number; status?: string }>>([]);
  const [showPresets, setShowPresets] = useState(false);

  useEffect(() => {
    if (open) {
      setSelectedSaved('');
      setApiName(''); setApiUrl(''); setApiKey('');
      setScanMsg(''); setScanOk(false); setModels([]);
      setShowPresets(false);
    }
  }, [open]);

  if (!open) return null;

  const handleSelectSaved = (id: string) => {
    const p = savedProviders.find(sp => sp.id === id);
    if (p) {
      setSelectedSaved(id);
      setApiName(p.name);
      setApiUrl(p.baseUrl);
      setApiKey(p.apiKey);
      setScanMsg(''); setScanOk(false); setModels([]);
    }
  };

  const handleSelectPreset = (preset: typeof PROVIDER_PRESETS[0]) => {
    setApiName(preset.name);
    setApiUrl(preset.baseUrl);
    setApiKey('');
    setScanMsg(''); setScanOk(false); setModels([]);
    setShowPresets(false);
  };

  const handleScan = async () => {
    if (!apiUrl) { setScanMsg('Enter a base URL'); setScanOk(false); return; }
    if (!apiKey) { setScanMsg('Enter an API key'); setScanOk(false); return; }
    setScanning(true);
    setScanMsg('Scanning models...');
    setScanOk(false);
    try {
      const modelNames: string[] = await window.cloudyAPI.listRemoteModels({ baseUrl: apiUrl, apiKey });
      if (modelNames.length === 0) {
        // Fallback to known models from matching preset
        const preset = PROVIDER_PRESETS.find(p => p.baseUrl === apiUrl.replace(/\/+$/, '') || p.name === apiName);
        if (preset) {
          modelNames.push(...preset.knownModels);
        }
      }
      const filtered = filterCompatibleModels(modelNames);
      if (filtered.length === 0) {
        setScanMsg('No compatible models found');
        setScanning(false);
        return;
      }
      // Merge with existing statuses if editing a saved provider
      let statuses: Record<string, string> = {};
      if (selectedSaved) {
        try {
          statuses = await window.cloudyAPI.getModelStatuses(selectedSaved) || {};
        } catch {}
      }
      const preset = PROVIDER_PRESETS.find(p => p.baseUrl === apiUrl.replace(/\/+$/, ''));
      const knownSet = new Set(preset?.knownModels || []);
      setModels(filtered.map(name => ({
        name,
        supportsVision: !!(name.includes('vision') || name.includes('gpt-4o') || name.includes('gemini-2') || name.includes('claude-3')),
        contextWindow: 8192,
        status: statuses[name] || (knownSet.has(name) ? 'recommended' : 'pending'),
      })));
      setScanMsg(`${filtered.length} models found`);
      setScanOk(true);
    } catch (e: any) {
      setScanMsg(e?.message || 'Connection failed');
    }
    setScanning(false);
  };

  const handleSave = () => {
    const selectedModels = models.length > 0 ? models : [{ name: 'default', supportsVision: false, contextWindow: 8192 }];
    onSave({ name: apiName, baseUrl: apiUrl, apiKey: apiKey, models: selectedModels });
    onClose();
  };

  const handleDeleteSaved = (id: string) => {
    onDelete(id);
    if (selectedSaved === id) {
      setSelectedSaved('');
      setApiName(''); setApiUrl(''); setApiKey('');
    }
    onRefresh();
  };

  const modelStatusColor = (status?: string): string => {
    switch (status) {
      case 'verified': return 'var(--green)';
      case 'low_balance': return 'var(--amber)';
      case 'recommended': return 'var(--accent-primary)';
      case 'pending': return 'var(--text-muted)';
      default: return 'var(--text-muted)';
    }
  };

  const modelStatusLabel = (status?: string): string => {
    switch (status) {
      case 'verified': return '✓ works';
      case 'low_balance': return '⚠ add balance';
      case 'recommended': return 'recommended';
      case 'pending': return '';
      default: return '';
    }
  };

  return (
    <div className="provmodal-overlay" onClick={onClose}>
      <div className="provmodal" onClick={e => e.stopPropagation()}>
        <div className="provmodal-header">
          <h3>Providers</h3>
          <button onClick={onClose} className="provmodal-close-btn">&times;</button>
        </div>

        <div className="provmodal-body">
          {/* Preset selector */}
          <div className="provmodal-field">
            <label>Quick-add preset</label>
            <div className="provmodal-preset-row">
              <button className="provmodal-preset-toggle" onClick={() => setShowPresets(!showPresets)}>
                {showPresets ? 'Hide presets' : 'Choose provider preset...'}
              </button>
            </div>
            {showPresets && (
              <div className="provmodal-preset-dropdown">
                {PROVIDER_PRESETS.map(p => (
                  <button key={p.name} className="provmodal-preset-option" onClick={() => handleSelectPreset(p)}>
                    <span className="provmodal-preset-name">{p.name}</span>
                    <span className="provmodal-preset-url">{p.baseUrl}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Saved providers */}
          {savedProviders.length > 0 && (
            <div className="provmodal-field">
              <label>Saved Providers</label>
              <div className="provmodal-saved-row">
                <select value={selectedSaved} onChange={e => handleSelectSaved(e.target.value)} className="provmodal-select">
                  <option value="">— Select saved —</option>
                  {savedProviders.map(sp => (
                    <option key={sp.id} value={sp.id}>{sp.name}</option>
                  ))}
                </select>
                {selectedSaved && (
                  <button className="provmodal-delete-btn" onClick={() => handleDeleteSaved(selectedSaved)} title="Remove provider">Remove</button>
                )}
              </div>
            </div>
          )}

          <div className="provmodal-field">
            <label>Name</label>
            <input value={apiName} onChange={e => setApiName(e.target.value)} placeholder="My Provider" />
          </div>
          <div className="provmodal-field">
            <label>Base URL</label>
            <input value={apiUrl} onChange={e => setApiUrl(e.target.value)} placeholder="https://api.example.com/v1" />
          </div>
          <div className="provmodal-field">
            <label>API Key</label>
            <input type="password" value={apiKey} onChange={e => setApiKey(e.target.value)} placeholder="sk-..." />
          </div>

          {scanMsg && <div className={`provmodal-msg ${scanOk ? 'ok' : ''}`}>{scanMsg}</div>}

          {models.length > 0 && (
            <div className="provmodal-model-list">
              {models.map(m => (
                <div key={m.name} className="provmodal-model-item">
                  <span className="provmodal-model-dot" style={{ background: modelStatusColor(m.status) }} />
                  <span>{m.name}</span>
                  {m.supportsVision && <span className="provmodel-tag">vision</span>}
                  {m.status && m.status !== 'pending' && (
                    <span className="provmodel-tag" style={{ color: modelStatusColor(m.status) }}>
                      {modelStatusLabel(m.status)}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="provmodal-actions">
            <button className="provmodal-btn secondary" onClick={handleScan} disabled={scanning}>
              {scanning ? 'Scanning...' : 'Scan Models'}
            </button>
            <button className="provmodal-btn primary" onClick={handleSave} disabled={!apiName || !apiUrl || !apiKey}>
              Save
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default ProviderModal;