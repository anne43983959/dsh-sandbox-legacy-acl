/** dsh-sandbox-legacy-acl-030 client: versioned graceful-exit preview, explicit confirmation, failure report and cancel/unfreeze. */
window.__ModuleLoader__.load({
  id: 'dsh-sandbox-legacy-acl-030',
  factory: function (require) {
    var module = { exports: {} }; var exports = module.exports; Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });
    var React = require('react'); var ReactDOM = require('react-dom'); var h = React.createElement;
    var API = '/api/sandbox-legacy-acl-030/exit'; var STYLE_ID = 'dsh-sandbox-legacy-acl-030-style'; var ICON_PX = 20;
    var CSS = [
      '.dla-wrap{display:flex;box-sizing:border-box;flex:1 1 auto;min-width:0}.dla-wrap.dla-wide{flex-direction:row;gap:8px;margin:0 2px 8px}.dla-wrap.dla-rail{flex-direction:column;align-items:center;gap:6px;margin:0 0 8px;flex:none}',
      '.dla-btn{box-sizing:border-box;border:1px solid var(--dsw-alias-border-l3,rgba(127,127,127,.32));border-radius:var(--dsw-radius-md,10px);background:var(--dsw-alias-button-elevated-fill,rgba(127,127,127,.08));color:var(--dsw-alias-label-primary,inherit);cursor:pointer;font:inherit;font-size:14px;font-weight:500;line-height:22px;display:flex;align-items:center;justify-content:center;gap:6px;height:38px;padding:8px 12px;overflow:hidden;position:relative;min-width:0;flex:1 1 0}',
      '.dla-btn:hover{background:var(--dsw-alias-button-floating-hover,rgba(127,127,127,.16))}.dla-btn:disabled{opacity:.5;cursor:not-allowed}.dla-btn>svg{flex:none}.dla-btn .dla-label{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.dla-btn.dla-danger{color:var(--dsw-alias-label-error,#e5484d);border-color:var(--dsw-alias-state-error-primary,#e5484d);background:var(--dsw-alias-state-error-tertiary,rgba(229,72,77,.10))}.dla-btn.dla-danger:hover{background:var(--dsw-alias-state-error-secondary,rgba(229,72,77,.18))}',
      '.dla-rail .dla-btn{flex:none;width:36px;height:36px;padding:0;gap:0;background:transparent;border-color:transparent;border-radius:var(--dsw-radius-md,10px)}.dla-rail .dla-btn:hover{background:var(--dsw-alias-interactive-bg-hover)}.dla-rail .dla-btn.dla-danger{border-color:transparent}.dla-rail .dla-btn .dla-label{max-width:0;overflow:hidden}',
      '.dla-overlay{position:fixed;inset:0;z-index:2147483000;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:24px;box-sizing:border-box}',
      '.dla-modal{width:min(860px,96vw);max-height:88vh;overflow:auto;border-radius:14px;padding:20px 22px;background:var(--dsw-alias-surface-primary,#1f2024);color:var(--dsw-alias-label-primary,#eee);border:1px solid var(--dsw-alias-border-l3,rgba(127,127,127,.35));box-shadow:0 20px 60px rgba(0,0,0,.45);font:14px/1.55 system-ui,sans-serif}',
      '.dla-modal h2{margin:0 0 6px;font-size:19px}.dla-modal h3{margin:16px 0 6px;font-size:14px}.dla-muted{opacity:.75;font-size:12px}.dla-banner{padding:9px 11px;border-radius:8px;margin:10px 0;background:rgba(127,127,127,.12)}.dla-banner.err{background:rgba(229,72,77,.14);color:var(--dsw-alias-label-error,#ff8a8f)}.dla-banner.warn{background:rgba(240,173,78,.16)}',
      '.dla-section{border:1px solid var(--dsw-alias-border-l3,rgba(127,127,127,.28));border-radius:9px;padding:8px 11px;margin:8px 0}.dla-row{display:grid;grid-template-columns:1fr auto;gap:10px;padding:4px 0;border-bottom:1px dashed rgba(127,127,127,.18)}.dla-row:last-child{border-bottom:0}.dla-mono{font-family:ui-monospace,Consolas,monospace;font-size:12px;opacity:.85;word-break:break-all}.dla-ack{display:flex;gap:8px;align-items:flex-start;margin:14px 0;cursor:pointer}.dla-actions{display:flex;justify-content:flex-end;gap:10px;margin-top:16px}.dla-actions .dla-btn{flex:none;min-width:130px}',
    ].join('');
    function ensureStyle() { if (document.getElementById(STYLE_ID)) return; var el = document.createElement('style'); el.id = STYLE_ID; el.textContent = CSS; document.head.appendChild(el); }
    function PowerIcon() { return h('svg', { viewBox: '0 0 16 16', width: ICON_PX, height: ICON_PX, fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', 'aria-hidden': 'true' }, h('path', { d: 'M8 2.6v5' }), h('path', { d: 'M5.4 4.4a4.4 4.4 0 1 0 5.2 0' })); }
    async function request(path, body) { var res = await fetch(API + path, body === undefined ? { method: 'GET' } : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) }); var text = await res.text(); var data; try { data = JSON.parse(text); } catch (e) { throw new Error('服务返回非 JSON（HTTP ' + res.status + '）：' + text.slice(0, 180)); } return { ok: res.ok, status: res.status, data: data }; }
    function Row(props) { return h('div', { className: 'dla-row' }, h('div', null, props.title, props.detail ? h('div', { className: 'dla-mono' }, props.detail) : null), h('div', { className: 'dla-muted' }, props.side || '')); }
    function SnapshotView(props) { var s = props.snapshot; if (!s) return null;
      var list = function (items, title, render) { return h('div', { className: 'dla-section' }, h('strong', null, title + '（' + (items || []).length + '）'), (items || []).length === 0 ? h('div', { className: 'dla-muted' }, '无') : (items || []).map(render)); };
      return h('div', null, h('div', { className: 'dla-muted' }, '快照版本 v' + s.snapshotVersion + ' · ' + s.snapshotId + ' · 摘要 ' + String(s.digest || '').slice(0, 16) + '…'),
        list(s.sessions, 'DSH 会话', function (x, i) { return h(Row, { key: 's' + i, title: x.id, detail: '动作：' + x.action, side: x.status }); }),
        list(s.tasks, '后台任务', function (x, i) { return h(Row, { key: 't' + i, title: (x.label || x.kind || 'job') + ' · ' + x.id, detail: '归属：' + String(x.owner || '未归属') + ' · 动作：' + (x.action || 'cancel'), side: x.status }); }),
        list(s.ownedProcesses, '插件自有 CLI 进程树（确认后取消并回读）', function (x, i) { return h(Row, { key: 'p' + i, title: (x.name || '进程') + ' · PID ' + x.pid, detail: '创建时间 ' + x.creationTime + ' · 父 PID ' + x.parentPid + ' · 根 PID ' + x.rootPid + ' · 用途 ' + (x.purpose || 'owned-runtime') + ' · 动作：' + (x.action || 'stop-own-tree'), side: x.provider || '' }); }));
    }
    function ReportView(props) { var r = props.report; if (!r) return null; return h('div', null, h('div', { className: 'dla-muted' }, '报告：' + String(r.code || (r.ok ? '已清理，正在调用宿主关闭' : '未完成')) + ' · 快照 v' + r.snapshotVersion + ' · ' + r.snapshotId), (r.errors || []).length ? h('div', { className: 'dla-banner err' }, r.errors.join('；')) : null, (r.steps || []).map(function (step, i) { return h('div', { key: 'step' + i, className: 'dla-section' }, h('strong', null, (step.ok ? '✓ ' : '✗ ') + step.name), step.detail ? h('div', { className: 'dla-muted' }, step.detail) : null, step.errors && step.errors.length ? h('div', { className: 'dla-mono' }, step.errors.join(' | ')) : null, (step.remaining || []).length ? h('div', { className: 'dla-mono' }, '仍活跃/新增：' + JSON.stringify(step.remaining)) : null); })); }
    function CloseAction(props) {
      var wide = props.wide !== false; var s = React.useState({ open: false, busy: false, phase: 'review', snapshot: null, report: null, error: '', acknowledged: false }); var cur = s[0]; var set = s[1];
      function patch(next) { set(Object.assign({}, cur, next)); }
      function failFrom(r, fallbackSnapshot, fallbackReport) { var d = r.data || {}; return { busy: false, phase: d.error && d.error.code === 'SNAPSHOT_STALE' ? 'stale' : 'failed', snapshot: d.state && d.state.snapshot ? d.state.snapshot : (fallbackSnapshot !== undefined ? fallbackSnapshot : cur.snapshot), report: d.state && d.state.report ? d.state.report : (fallbackReport !== undefined ? fallbackReport : cur.report), error: (d.error && d.error.message) || '请求失败（HTTP ' + r.status + '）', acknowledged: false }; }
      function needsConfirm(snapshot) { if (!snapshot) return true; var ss = snapshot.sessions || []; for (var i = 0; i < ss.length; i++) { var it = ss[i] || {}; if (it.status === 'running' || (it.action && it.action !== 'none')) return true; } return (snapshot.tasks || []).length > 0 || (snapshot.ownedProcesses || []).length > 0; }
      function tokenOf(snapshot) { return { snapshotVersion: snapshot.snapshotVersion, snapshotId: snapshot.snapshotId, digest: snapshot.digest }; }
      function directConfirm(snapshot, retries) {
        request('/confirm', tokenOf(snapshot)).then(function (r) {
          if (r.ok) return patch({ open: false, busy: true, phase: 'closing', report: r.data.report || null, snapshot: r.data.snapshot || snapshot, error: '', acknowledged: false });
          var d = r.data || {}; var ns = d.state && d.state.snapshot; var code = d.error && d.error.code;
          if (code === 'SNAPSHOT_STALE' && ns && retries > 0 && needsConfirm(ns) === false) return directConfirm(ns, retries - 1);
          var f = failFrom(r, snapshot, null); f.open = true; f.busy = false; f.acknowledged = false; if (code === 'SNAPSHOT_STALE') { f.phase = 'stale'; f.error = (d.error && d.error.message) || '清单已变化，请重新确认'; } patch(f);
        }).catch(function (e) { patch({ open: true, busy: false, phase: 'failed', snapshot: snapshot, error: String(e && e.message || e), acknowledged: false }); });
      }
      function afterPrepare(p) {
        if (!p.ok) { var f = failFrom(p, null, null); f.open = true; f.busy = false; return patch(f); }
        var st = p.data || {}; var snap = st.snapshot; var need = st.requiresConfirmation === true || (st.requiresConfirmation === undefined && needsConfirm(snap));
        if (need) return patch({ open: true, busy: false, phase: 'review', snapshot: snap, report: null, acknowledged: false, error: '' });
        patch({ busy: true, phase: 'confirming', error: '', report: null }); directConfirm(snap, 1);
      }
      function openFlow() {
        if (cur.busy) return; patch({ busy: true, error: '', report: null });
        request('').then(function (r) { if (!r.ok) throw new Error('读取退出状态失败'); var st = r.data; if (st.state === 'cleaning' || st.state === 'closing' || st.state === 'closed') return patch({ open: true, busy: true, phase: 'closing', snapshot: st.snapshot, report: st.report }); if (st.state === 'failed') return patch({ open: true, busy: false, phase: 'failed', snapshot: st.snapshot, report: st.report, acknowledged: false }); if (st.state === 'reviewing') { var need = st.requiresConfirmation === true || (st.requiresConfirmation === undefined && needsConfirm(st.snapshot)); if (need) return patch({ open: true, busy: false, phase: 'review', snapshot: st.snapshot, acknowledged: false }); patch({ busy: true, phase: 'confirming', error: '' }); return directConfirm(st.snapshot, 1); } return request('/prepare', {}).then(afterPrepare); }).catch(function (e) { patch({ open: false, busy: false, error: String(e && e.message || e) }); });
      }
      function confirmFlow() { if (!cur.snapshot || !cur.acknowledged || cur.busy || cur.phase === 'failed') return; var tok = { snapshotVersion: cur.snapshot.snapshotVersion, snapshotId: cur.snapshot.snapshotId, digest: cur.snapshot.digest }; patch({ busy: true, phase: 'confirming', error: '' }); request('/confirm', tok).then(function (r) { if (r.ok) return patch({ busy: true, phase: 'closing', report: r.data.report, snapshot: r.data.snapshot || cur.snapshot, error: '' }); var f = failFrom(r); patch(f); }).catch(function (e) { patch({ busy: false, phase: 'failed', error: String(e && e.message || e), acknowledged: false }); }); }
      function cancelFlow() { if (cur.busy) return; patch({ busy: true, error: '' }); request('/cancel', {}).then(function (r) { if (r.ok) return set({ open: false, busy: false, phase: 'review', snapshot: null, report: null, error: '', acknowledged: false }); patch(Object.assign({ busy: false }, failFrom(r))); }).catch(function (e) { patch({ busy: false, error: String(e && e.message || e) }); }); }
      React.useEffect(function () { if (!cur.open) return; function onKey(e) { if (e.key === 'Escape' && !cur.busy) cancelFlow(); } window.addEventListener('keydown', onKey); return function () { window.removeEventListener('keydown', onKey); }; }, [cur.open, cur.busy, cur.snapshot]);
      var locked = cur.busy || cur.phase === 'cleaning' || cur.phase === 'closing'; var modal = null;
      if (cur.open) {
        var failed = cur.phase === 'failed'; var stale = cur.phase === 'stale'; var closing = cur.phase === 'closing'; var confirming = cur.phase === 'confirming';
        var body = h('div', { className: 'dla-overlay', onMouseDown: function (e) { if (e.target === e.currentTarget && !cur.busy) cancelFlow(); } }, h('div', { className: 'dla-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': '确认优雅退出' },
          h('h2', null, closing ? '正在关闭 DeepSeek Harness…' : failed ? '退出清理未完成 · 应用仍在运行' : '确认终止清单中的工作并退出 DeepSeek Harness'),
          h('div', { className: 'dla-muted' }, '清单中有需要中断或回收的工作，请核对后确认。仅处于 idle / 动作 none 的会话不会被中断，退出时只正常落盘；桌面 Codex/Antigravity app 不归退出流程管理，也不会出现在清单中。'),
          stale ? h('div', { className: 'dla-banner warn' }, '清单已变化，已刷新为新版本。请重新核对并再次确认。') : null, cur.error ? h('div', { className: 'dla-banner err' }, cur.error) : null,
          cur.snapshot ? h(SnapshotView, { snapshot: cur.snapshot }) : null, cur.report ? h(ReportView, { report: cur.report }) : null,
          closing ? h('div', { className: 'dla-banner' }, '全部自有清理与回读已通过，已请求宿主关闭；请等待窗口断开。') : confirming ? h('div', { className: 'dla-banner' }, '正在冻结新工作、重核清单并清理，请勿关闭窗口…') : failed ? h('div', { className: 'dla-muted' }, '失败时不会调用宿主关闭。可解除冻结返回应用；如仍有自有工作阻断，请保留现场后重试。') : h('label', { className: 'dla-ack' }, h('input', { type: 'checkbox', checked: cur.acknowledged, disabled: locked, onChange: function (e) { patch({ acknowledged: e.target.checked }); } }), h('span', null, '我已核对 v' + (cur.snapshot ? cur.snapshot.snapshotVersion : '?') + ' 清单，确认取消/停止标为需处理的工作、清理自有 CLI 并回读，全部成功后关闭应用。')),
          h('div', { className: 'dla-actions' }, !closing ? h('button', { type: 'button', className: 'dla-btn', disabled: cur.busy, onClick: cancelFlow }, failed ? '解除冻结并返回' : '取消') : null, !failed && !closing ? h('button', { type: 'button', className: 'dla-btn dla-danger', disabled: cur.busy || !cur.acknowledged || confirming, onClick: confirmFlow }, confirming ? '正在清理…' : '确认退出并清理') : null)));
        modal = ReactDOM.createPortal ? ReactDOM.createPortal(body, document.body) : body;
      }
      var label = cur.busy ? (cur.phase === 'closing' ? '正在关闭…' : cur.phase === 'confirming' ? '正在优雅退出…' : '正在处理…') : cur.error && !cur.open ? '关闭失败' : '关闭DSH';
      return h(React.Fragment, null, h('div', { className: wide ? 'dla-wrap dla-wide' : 'dla-wrap dla-rail' }, h('button', { type: 'button', className: 'dla-btn dla-danger', title: cur.error || '优雅退出：只有需要终止或回收工作时才要求确认', 'aria-label': '关闭DSH', disabled: cur.busy, onClick: openFlow }, h(PowerIcon, {}), h('span', { className: 'dla-label' }, label))), modal);
    }
    function apply(ctx) { ensureStyle(); ctx.slots.inject('sidebar.footer.action', function () { return ctx.slots.register({ name: 'sidebar.footer.action', id: 'sandbox-legacy-acl-030', order: 30 }, CloseAction); }); }
    exports.apply = apply; exports.inject = ['slots']; exports.CloseAction = CloseAction; return module.exports;
  }
});
