/**
 * filecoin-storage.js
 * Filecoin S3 integration for SocialCalc.
 * Depends on window.MeshkitS3 (lib/meshkit-browser.js) and window.spreadsheet.
 */
(function (global) {
  'use strict';

  var STORAGE_KEY_CONFIG = 'filecoin_s3_config';
  var STORAGE_KEY_CIDS   = 'filecoin_s3_cids';

  // ── localStorage ────────────────────────────────────────────────────────────
  function loadConfig() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY_CONFIG) || 'null'); }
    catch (e) { return null; }
  }
  function saveConfig(cfg) {
    localStorage.setItem(STORAGE_KEY_CONFIG, JSON.stringify(cfg));
  }
  function loadCidHistory() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY_CIDS) || '[]'); }
    catch (e) { return []; }
  }
  function saveCidHistory(list) {
    localStorage.setItem(STORAGE_KEY_CIDS, JSON.stringify(list.slice(-50)));
  }

  // ── S3 client ───────────────────────────────────────────────────────────────
  function getClient() {
    var cfg = loadConfig();
    if (!cfg || !cfg.accessKeyId || !cfg.secretAccessKey || !cfg.bucket || !cfg.endpoint) {
      return null;
    }
    // createFilOneClient is the fil.one preset from meshkit.
    // It calls createS3Client internally but is the intended API for fil.one buckets.
    return window.MeshkitS3.createFilOneClient({
      accessKeyId:     cfg.accessKeyId,
      secretAccessKey: cfg.secretAccessKey,
      bucket:          cfg.bucket,
      endpoint:        cfg.endpoint.trim(), // user's region endpoint e.g. https://us-east-1.s3.fil.one
    });
  }

  // ── Spreadsheet data ────────────────────────────────────────────────────────
  function getSpreadsheetData() {
    var ss = global.spreadsheet;
    if (!ss) return null;
    try {
      var editor = ss.editor;
      if (editor && editor.state !== 'start' && editor.inputBox) {
        editor.EditorSaveEdit(editor.inputBox.text);
        if (editor.inputEcho) editor.inputEcho.ShowInputEcho(false);
        editor.state = 'start';
      }
    } catch (e) {}
    return ss.CreateSpreadsheetSave();
  }

  // ── DOM helpers ─────────────────────────────────────────────────────────────
  function el(id) { return document.getElementById(id); }

  function disableSocialCalcKeys() {
    if (typeof SocialCalc !== 'undefined' && SocialCalc.Keyboard) {
      SocialCalc.Keyboard.passThru = true;
    }
  }
  function restoreSocialCalcKeys() {
    if (typeof SocialCalc !== 'undefined' && SocialCalc.Keyboard) {
      SocialCalc.Keyboard.passThru = null;
    }
  }

  function showOverlay(id) {
    var e = el(id);
    if (e) e.style.display = 'flex';
    disableSocialCalcKeys();
  }
  function hideOverlay(id) {
    var e = el(id);
    if (e) e.style.display = 'none';
    restoreSocialCalcKeys();
  }

  function setStatus(msg, isError) {
    var s = el('fc-status');
    if (!s) return;
    s.textContent = msg;
    s.style.color   = isError ? '#c0392b' : '#1e8449';
    s.style.display = msg ? 'block' : 'none';
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // ── Settings dialog ─────────────────────────────────────────────────────────
  function openSettings() {
    var cfg = loadConfig() || {};
    el('fc-access-key').value = cfg.accessKeyId     || '';
    el('fc-secret-key').value = cfg.secretAccessKey || '';
    el('fc-bucket').value     = cfg.bucket          || '';
    el('fc-endpoint').value   = cfg.endpoint        || '';
    setStatus('');
    showOverlay('fc-settings-overlay');
    setTimeout(function () { el('fc-access-key').focus(); }, 50);
  }

  function closeSettings() {
    hideOverlay('fc-settings-overlay');
  }

  function saveSettings() {
    var cfg = {
      accessKeyId:     el('fc-access-key').value.trim(),
      secretAccessKey: el('fc-secret-key').value.trim(),
      bucket:          el('fc-bucket').value.trim(),
      endpoint:        el('fc-endpoint').value.trim(),
    };
    if (!cfg.accessKeyId || !cfg.secretAccessKey || !cfg.bucket || !cfg.endpoint) {
      setStatus('All four fields are required.', true);
      return;
    }
    if (cfg.endpoint.indexOf('http') !== 0) {
      setStatus('Endpoint must start with https://', true);
      return;
    }
    saveConfig(cfg);
    setStatus('Settings saved!', false);
    setTimeout(closeSettings, 900);
  }

  // ── Test connection ─────────────────────────────────────────────────────────
  function testConnection() {
    var cfg = {
      accessKeyId:     el('fc-access-key').value.trim(),
      secretAccessKey: el('fc-secret-key').value.trim(),
      bucket:          el('fc-bucket').value.trim(),
      endpoint:        el('fc-endpoint').value.trim(),
    };
    if (!cfg.accessKeyId || !cfg.secretAccessKey || !cfg.bucket || !cfg.endpoint) {
      setStatus('Fill all fields first.', true);
      return;
    }
    setStatus('Testing…', false);
    try {
      var client = window.MeshkitS3.createFilOneClient(cfg);
      client.list().then(function (objects) {
        setStatus('Connected! ' + objects.length + ' object(s) in bucket.', false);
      }).catch(function (err) {
        var msg = err && err.message ? err.message : String(err);
        if (msg.indexOf('403') >= 0)      setStatus('Access denied (403) — wrong credentials?', true);
        else if (msg.indexOf('404') >= 0) setStatus('Bucket not found (404) — check name/region.', true);
        else if (msg.indexOf('Failed to fetch') >= 0 || msg.indexOf('NetworkError') >= 0)
          setStatus('Network error — restart app with "npm start" (CORS issue in browser).', true);
        else setStatus('Error: ' + msg, true);
      });
    } catch (e) {
      setStatus('Error: ' + e.message, true);
    }
  }

  // ── Save to Filecoin ────────────────────────────────────────────────────────
  function saveToFilecoin() {
    var client = getClient();
    if (!client) {
      openSettings();
      setStatus('Configure your credentials first.', true);
      return;
    }
    var data = getSpreadsheetData();
    if (!data) { alert('No spreadsheet data to save.'); return; }

    // Show filename dialog
    el('fc-saveas-input').value = 'spreadsheet-' + Date.now() + '.sc';
    el('fc-saveas-overlay')._pendingBytes = new TextEncoder().encode(data);
    showOverlay('fc-saveas-overlay');
    setTimeout(function () {
      el('fc-saveas-input').focus();
      el('fc-saveas-input').select();
    }, 50);
  }

  function doUpload(filename, bytes) {
    var client = getClient();
    if (!client) { alert('No credentials configured.'); return; }

    el('fc-save-btn').disabled = true;
    el('fc-save-btn').textContent = 'Saving…';
    console.log('[Filecoin] Uploading', bytes.length, 'bytes as "' + filename + '"');

    client.upload(bytes).then(function (cid) {
      console.log('[Filecoin] Upload SUCCESS, CID:', cid);

      var history = loadCidHistory();
      history.push({ cid: cid, name: filename, savedAt: new Date().toISOString() });
      saveCidHistory(history);

      el('fc-save-btn').disabled = false;
      el('fc-save-btn').textContent = 'Save to Filecoin';
      el('fc-result-name').textContent = filename;
      el('fc-result-cid').textContent  = cid;
      showOverlay('fc-result-overlay');
    }).catch(function (err) {
      console.error('[Filecoin] Upload FAILED:', err);
      el('fc-save-btn').disabled = false;
      el('fc-save-btn').textContent = 'Save to Filecoin';
      alert('Upload failed: ' + (err && err.message ? err.message : String(err)));
    });
  }

  // ── Copy CID ────────────────────────────────────────────────────────────────
  function copyCid() {
    var cid = el('fc-result-cid').textContent;
    if (navigator.clipboard) {
      navigator.clipboard.writeText(cid).then(function () {
        el('fc-copy-btn').textContent = 'Copied!';
        setTimeout(function () { el('fc-copy-btn').textContent = 'Copy CID'; }, 1500);
      });
    } else {
      var ta = document.createElement('textarea');
      ta.value = cid;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      el('fc-copy-btn').textContent = 'Copied!';
      setTimeout(function () { el('fc-copy-btn').textContent = 'Copy CID'; }, 1500);
    }
  }

  // ── Load from Filecoin ──────────────────────────────────────────────────────
  function openLoadDialog() {
    var client = getClient();
    if (!client) {
      openSettings();
      setStatus('Configure your credentials first.', true);
      return;
    }
    var listEl = el('fc-file-list');
    listEl.innerHTML = '<li class="fc-list-loading">Loading files…</li>';
    el('fc-load-cid-input').value = '';
    showOverlay('fc-load-overlay');

    client.list().then(function (objects) {
      var nameMap = {};
      loadCidHistory().forEach(function (h) { nameMap[h.cid] = h; });
      listEl.innerHTML = '';

      if (!objects || objects.length === 0) {
        listEl.innerHTML = '<li class="fc-list-empty">No files found in bucket.</li>';
        return;
      }
      objects.sort(function (a, b) {
        if (a.uploadedAt && b.uploadedAt) return b.uploadedAt.localeCompare(a.uploadedAt);
        return b.cid.localeCompare(a.cid);
      });
      objects.forEach(function (obj) {
        var li  = document.createElement('li');
        li.className = 'fc-file-item';
        var info = nameMap[obj.cid];
        var displayName = info ? info.name : obj.cid.substring(0, 22) + '…';
        var date = obj.uploadedAt ? new Date(obj.uploadedAt).toLocaleString() : '';
        var size = obj.size ? (obj.size / 1024).toFixed(1) + ' KB' : '';
        li.innerHTML =
          '<span class="fc-file-name">' + escapeHtml(displayName) + '</span>' +
          '<span class="fc-file-meta">' + escapeHtml(date) + (size ? ' · ' + size : '') + '</span>';
        li.addEventListener('click', function () {
          listEl.querySelectorAll('.fc-file-item').forEach(function (i) { i.classList.remove('fc-file-selected'); });
          li.classList.add('fc-file-selected');
          el('fc-load-cid-input').value = obj.cid;
        });
        li.addEventListener('dblclick', function () {
          el('fc-load-cid-input').value = obj.cid;
          loadFromFilecoin();
        });
        listEl.appendChild(li);
      });
    }).catch(function (err) {
      listEl.innerHTML = '<li class="fc-list-error">Error: ' + escapeHtml(String(err)) + '</li>';
    });
  }

  function loadFromFilecoin() {
    var cid = el('fc-load-cid-input').value.trim();
    if (!cid) { alert('Select a file or enter a CID.'); return; }
    var client = getClient();
    if (!client) { alert('No credentials configured.'); return; }

    var btn = el('fc-load-confirm-btn');
    btn.disabled = true;
    btn.textContent = 'Loading…';

    client.retrieve(cid).then(function (bytes) {
      btn.disabled = false;
      btn.textContent = 'Load';

      var savestr = new TextDecoder().decode(bytes);
      function replaceAll(s, a, b) { while (s.indexOf(a) !== -1) s = s.replace(a, b); return s; }
      savestr = replaceAll(savestr, 'B_SLASH', '\\');
      savestr = replaceAll(savestr, 'DECNEWLINE', '\\n');
      savestr = replaceAll(savestr, 'NEWLINE', '\n');

      var ss = global.spreadsheet;
      if (!ss) { alert('Spreadsheet not ready.'); return; }
      var parts = ss.DecodeSpreadsheetSave(savestr);
      if (parts) {
        if (parts.sheet) { ss.sheet.ResetSheet(); ss.ParseSheetSave(savestr.substring(parts.sheet.start, parts.sheet.end)); }
        if (parts.edit)  { ss.editor.LoadEditorSettings(savestr.substring(parts.edit.start, parts.edit.end)); }
      }
      ss.ExecuteCommand(ss.editor.context.sheetobj.attribs.recalc === 'off' ? 'redisplay' : 'recalc', '');
      hideOverlay('fc-load-overlay');
    }).catch(function (err) {
      btn.disabled = false;
      btn.textContent = 'Load';
      alert('Load failed: ' + (err && err.message ? err.message : String(err)));
    });
  }

  // ── Wire up ─────────────────────────────────────────────────────────────────
  function init() {
    // Prevent SocialCalc from stealing keystrokes when a dialog is open
    ['fc-settings-overlay', 'fc-saveas-overlay', 'fc-result-overlay', 'fc-load-overlay']
      .forEach(function (id) {
        var overlay = el(id);
        if (!overlay) return;
        overlay.addEventListener('mousedown', function (e) { e.stopPropagation(); });
        overlay.addEventListener('focusin',   function ()  { disableSocialCalcKeys(); });
      });

    // Settings
    el('fc-settings-btn').addEventListener('click', openSettings);
    el('fc-settings-cancel').addEventListener('click', closeSettings);
    el('fc-settings-save').addEventListener('click', saveSettings);
    el('fc-settings-test').addEventListener('click', testConnection);
    el('fc-settings-clear').addEventListener('click', function () {
      localStorage.removeItem(STORAGE_KEY_CONFIG);
      localStorage.removeItem(STORAGE_KEY_CIDS);
      el('fc-access-key').value = '';
      el('fc-secret-key').value = '';
      el('fc-bucket').value     = '';
      el('fc-endpoint').value   = '';
      setStatus('Credentials cleared.', false);
    });
    el('fc-settings-overlay').addEventListener('click', function (e) { if (e.target === this) closeSettings(); });

    // Save As
    el('fc-save-btn').addEventListener('click', saveToFilecoin);
    el('fc-saveas-cancel').addEventListener('click', function () { hideOverlay('fc-saveas-overlay'); });
    el('fc-saveas-confirm').addEventListener('click', function () {
      var filename = el('fc-saveas-input').value.trim();
      if (!filename) { el('fc-saveas-input').focus(); return; }
      var bytes = el('fc-saveas-overlay')._pendingBytes;
      el('fc-saveas-overlay')._pendingBytes = null;
      hideOverlay('fc-saveas-overlay');
      doUpload(filename, bytes);
    });
    el('fc-saveas-input').addEventListener('keydown', function (e) {
      if (e.keyCode === 13) el('fc-saveas-confirm').click();
      if (e.keyCode === 27) hideOverlay('fc-saveas-overlay');
    });
    el('fc-saveas-overlay').addEventListener('click', function (e) { if (e.target === this) hideOverlay('fc-saveas-overlay'); });

    // Result
    el('fc-result-close').addEventListener('click', function () { hideOverlay('fc-result-overlay'); });
    el('fc-copy-btn').addEventListener('click', copyCid);
    el('fc-result-overlay').addEventListener('click', function (e) { if (e.target === this) hideOverlay('fc-result-overlay'); });

    // Load
    el('fc-load-btn').addEventListener('click', openLoadDialog);
    el('fc-load-cancel').addEventListener('click', function () { hideOverlay('fc-load-overlay'); });
    el('fc-load-confirm-btn').addEventListener('click', loadFromFilecoin);
    el('fc-load-overlay').addEventListener('click', function (e) { if (e.target === this) hideOverlay('fc-load-overlay'); });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  global.FilecoinStorage = { openSettings: openSettings, saveToFilecoin: saveToFilecoin, openLoadDialog: openLoadDialog };

}(window));
