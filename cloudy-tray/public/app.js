let currentConfig = null;
let presetList = [];

window.addEventListener('DOMContentLoaded', init);

function init() {
  document.getElementById('btn-minimize').addEventListener('click', () => window.cloudyTray.minimizeWindow());
  document.getElementById('btn-close').addEventListener('click', () => window.cloudyTray.closeWindow());
  document.getElementById('btn-toggle-key').addEventListener('click', toggleKey);
  document.getElementById('btn-scan').addEventListener('click', scanModels);
  document.getElementById('apply-btn').addEventListener('click', applyConfig);
  document.getElementById('test-btn').addEventListener('click', testConnection);
  document.getElementById('preset-select').addEventListener('change', onPresetChange);
  document.getElementById('envvars-toggle').addEventListener('change', onToggleEnvVars);

  for (const id of ['provider-name', 'provider-url', 'provider-key', 'proxy-port', 'model-select', 'vision-toggle', 'autostart-toggle']) {
    const el = document.getElementById(id);
    if (el) el.addEventListener('input', onFieldChange);
    if (el) el.addEventListener('change', onFieldChange);
  }

  loadData();
}

async function loadData() {
  presetList = await window.cloudyTray.getProviders() || [];
  populatePresets();

  currentConfig = await window.cloudyTray.getConfig();
  loadConfigToUI(currentConfig);
  updateProxyStatus(await window.cloudyTray.getProxyStatus());

  window.cloudyTray.onConfigChanged((cfg) => {
    currentConfig = cfg;
    loadConfigToUI(cfg);
  });

  window.cloudyTray.onProxyStatus((status) => {
    updateProxyStatus(status);
  });
}

function populatePresets() {
  const sel = document.getElementById('preset-select');
  sel.innerHTML = '<option value="">— Select a provider preset —</option>';
  for (const p of presetList) {
    const opt = document.createElement('option');
    opt.value = p.name;
    opt.textContent = p.name + ' (' + p.baseUrl + ')';
    sel.appendChild(opt);
  }
}

function loadConfigToUI(cfg) {
  if (!cfg) return;
  document.getElementById('provider-name').value = cfg.provider?.name || '';
  document.getElementById('provider-url').value = cfg.provider?.baseUrl || '';
  document.getElementById('provider-key').value = cfg.provider?.apiKey || '';
  document.getElementById('proxy-port').value = cfg.port || 3456;
  document.getElementById('vision-toggle').checked = cfg.vision || false;
  document.getElementById('autostart-toggle').checked = cfg.autoStartProxy !== false;
  document.getElementById('envvars-toggle').checked = cfg.setEnvVars !== false;

  const sel = document.getElementById('preset-select');
  const match = presetList.find(p => p.baseUrl === cfg.provider?.baseUrl);
  sel.value = match ? match.name : '';

  populateModels(cfg.provider?.model || '');
}

function populateModels(selectedModel) {
  const sel = document.getElementById('model-select');
  sel.innerHTML = '<option value="">— Select model —</option>';
  const preset = presetList.find(p => p.name === document.getElementById('preset-select').value);
  const known = preset?.knownModels || [];

  for (const m of known) {
    const opt = document.createElement('option');
    opt.value = m;
    opt.textContent = m + ' (known)';
    if (m === selectedModel) opt.selected = true;
    sel.appendChild(opt);
  }

  if (selectedModel && !known.includes(selectedModel)) {
    const opt = document.createElement('option');
    opt.value = selectedModel;
    opt.textContent = selectedModel + ' (custom)';
    opt.selected = true;
    sel.appendChild(opt);
  }
}

function updateProxyStatus(status) {
  const indicator = document.getElementById('status-indicator');
  const text = document.getElementById('status-text');
  const count = document.getElementById('request-count');

  if (!status) {
    indicator.className = 'status-indicator loading';
    text.textContent = 'Loading...';
    return;
  }

  if (status.running) {
    indicator.className = 'status-indicator running';
    text.textContent = 'Proxy running on :' + (status.config?.port || 3456) + ' — ' + (status.config?.provider?.name || '?') + ' / ' + (status.config?.provider?.model || '?');
    count.textContent = (status.requestCount || 0) + ' requests';
  } else {
    indicator.className = 'status-indicator stopped';
    text.textContent = status.error ? 'Error: ' + status.error : 'Proxy stopped';
    count.textContent = '';
  }

  if (status.envSet !== undefined) {
    document.getElementById('envvars-toggle').checked = status.envSet;
  }
}

function onPresetChange() {
  const sel = document.getElementById('preset-select');
  const preset = presetList.find(p => p.name === sel.value);
  if (preset) {
    document.getElementById('provider-name').value = preset.name;
    document.getElementById('provider-url').value = preset.baseUrl;
    populateModels('');
    const firstModel = preset.knownModels?.[0] || '';
    document.getElementById('model-select').value = firstModel;
    document.getElementById('scan-msg').textContent = '';
  }
}

function onFieldChange() {
  document.getElementById('result-msg').className = 'result-msg';
  document.getElementById('result-msg').textContent = '';
}

function toggleKey() {
  const el = document.getElementById('provider-key');
  el.type = el.type === 'password' ? 'text' : 'password';
}

async function scanModels() {
  const url = document.getElementById('provider-url').value.trim();
  const key = document.getElementById('provider-key').value.trim();
  const msg = document.getElementById('scan-msg');
  if (!url || !key) {
    msg.textContent = 'Enter both URL and API key first';
    return;
  }
  msg.textContent = 'Scanning...';
  const result = await window.cloudyTray.listRemoteModels({ baseUrl: url, apiKey: key });
  if (result.success && result.models.length > 0) {
    const sel = document.getElementById('model-select');
    sel.innerHTML = '<option value="">— Select model —</option>';
    for (const id of result.models) {
      const opt = document.createElement('option');
      opt.value = id;
      opt.textContent = id;
      sel.appendChild(opt);
    }
    msg.textContent = result.models.length + ' models found. Select one above.';
  } else {
    const preset = presetList.find(p => p.baseUrl === url.replace(/\/+$/, ''));
    if (preset?.knownModels?.length) {
      populateModels(preset.knownModels[0]);
      msg.textContent = 'Using ' + preset.knownModels.length + ' known models for ' + preset.name;
    } else {
      msg.textContent = 'Connection failed: ' + (result.error || 'No compatible models');
    }
  }
}

async function applyConfig() {
  const name = document.getElementById('provider-name').value.trim();
  const url = document.getElementById('provider-url').value.trim();
  const key = document.getElementById('provider-key').value.trim();
  const model = document.getElementById('model-select').value;
  const port = parseInt(document.getElementById('proxy-port').value) || 3456;
  const vision = document.getElementById('vision-toggle').checked;
  const autoStart = document.getElementById('autostart-toggle').checked;
  const setEnv = document.getElementById('envvars-toggle').checked;

  if (!name || !url || !key || !model) {
    showResult('Please fill in all fields: name, URL, API key, and model.', 'error');
    return;
  }

  document.getElementById('apply-btn').disabled = true;
  document.getElementById('result-msg').className = 'result-msg';
  document.getElementById('result-msg').textContent = 'Applying...';

  try {
    await window.cloudyTray.updateConfig({
      provider: { name, baseUrl: url, apiKey: key, model },
      port,
      vision,
      autoStartProxy: autoStart,
      setEnvVars: setEnv,
    });
    await window.cloudyTray.restartProxy();
    showResult('Proxy restarted on :' + port + ' → ' + name + ' / ' + model, 'success');
  } catch (e) {
    showResult('Error: ' + e.message, 'error');
  } finally {
    document.getElementById('apply-btn').disabled = false;
  }
}

async function testConnection() {
  const key = document.getElementById('provider-key').value.trim();
  const url = document.getElementById('provider-url').value.trim();
  const model = document.getElementById('model-select').value;

  if (!url || !key || !model) {
    showResult('Enter provider URL, API key, and select a model first', 'error');
    return;
  }

  showResult('Testing connection...', '');
  document.getElementById('test-btn').disabled = true;

  const result = await window.cloudyTray.testConnection({ baseUrl: url, apiKey: key, model });
  if (result.success) {
    showResult('Connected! Response: ' + result.reply, 'success');
  } else {
    showResult('Connection failed: ' + result.error, 'error');
  }
  document.getElementById('test-btn').disabled = false;
}

function onToggleEnvVars() {
  const checked = document.getElementById('envvars-toggle').checked;
  document.getElementById('env-notice').style.display = checked ? 'block' : 'none';
}

function showResult(msg, type) {
  const el = document.getElementById('result-msg');
  el.textContent = msg;
  el.className = 'result-msg' + (type ? ' ' + type : '');
}
