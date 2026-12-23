import { readProcessTable, treeForRoots, verifyIdentitiesGone } from './process-table.js';

export const ADVISOR_CONTROL_KEY = Symbol.for('dsh.advisor-orchestrator.exit-control.v1');
const RUNNING_JOB = new Set(['running', 'stopping']);
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const safeText = error => String(error?.message || error || 'unknown error').slice(0, 600);
const errs = result => Array.isArray(result?.errors) ? result.errors.map(safeText) : result?.error ? [safeText(result.error)] : [];

export function createExitHost({ ctx, providerRef = null, readTable = readProcessTable, control = null, waitMs = 5000, pollMs = 75, setTimeoutFn = setTimeout, closeDelayMs = 80, forceExitGraceMs = 5500, forceExit = code => process.exit(code), scheduleHardExit = setTimeout } = {}) {
  if (!ctx) throw new TypeError('ctx required');
  if (!Number.isFinite(forceExitGraceMs) || forceExitGraceMs <= 0) throw new TypeError('forceExitGraceMs must be > 0');
  let closeScheduled = false; let forced = false;
  const get = name => { try { return typeof ctx.get === 'function' ? ctx.get(name) : null; } catch { return null; } };
  const advisorControl = () => control ?? get('advisorExitControl') ?? globalThis[ADVISOR_CONTROL_KEY] ?? null;
  const listAgents = () => { const agents = get('agents'); return agents && typeof agents.list === 'function' ? agents.list() || [] : []; };
  const listSessions = () => { const sessions = get('sessions'); return sessions && typeof sessions.list === 'function' ? sessions.list() || [] : []; };
  const activeJobs = () => {
    const jobs = get('jobs'); const out = new Map(); if (!jobs || typeof jobs.list !== 'function') return out;
    for (const agent of listAgents()) {
      const id = agent?.id ?? agent?.session?.id; if (typeof id !== 'string') continue; let rows = [];
      try { rows = jobs.list(id) || []; } catch { continue; }
      for (const job of rows) {
        if (!job || !RUNNING_JOB.has(job.status)) continue;
        if (job.owner !== undefined && job.owner !== id) continue;
        out.set(job.id, { id: job.id, kind: 'job', label: String(job.label || job.kind || 'background job').slice(0, 160), owner: job.owner ?? null, status: job.status, action: 'cancel' });
      }
    }
    return out;
  };

  const host = {
    async inventory() {
      const agents = listAgents(); const agentById = new Map(agents.map(a => [a?.id ?? a?.session?.id, a]));
      const sessions = listSessions().map(session => {
        const id = session?.id; const agent = agentById.get(id);
        return { id, status: agent?.status === 'running' ? 'running' : 'idle', action: agent?.status === 'running' ? 'cancel-turn' : 'none' };
      }).filter(item => typeof item.id === 'string');
      for (const agent of agents) {
        const id = agent?.id ?? agent?.session?.id;
        if (typeof id === 'string' && !sessions.some(item => item.id === id)) sessions.push({ id, status: agent.status === 'running' ? 'running' : 'idle', action: agent.status === 'running' ? 'cancel-turn' : 'none' });
      }
      const tasks = [...activeJobs().values()]; const table = await readTable(); let roots = []; const ctl = advisorControl();
      if (ctl && typeof ctl.inventory === 'function') {
        try { roots = await ctl.inventory() || []; } catch (error) { throw new Error('advisor owned-process inventory failed: ' + safeText(error)); }
      }
      const rootCandidates = roots.filter(item => item && Number.isInteger(Number(item.pid))).map(item => {
        const pid = Number(item.pid); const row = table.find(candidate => candidate.pid === pid);
        return { pid, creationTime: String(item.creationTime ?? row?.creationTime ?? '') };
      }).filter(item => item.creationTime.length > 0 && item.creationTime !== '0');
      const ownedProcesses = treeForRoots(table, rootCandidates).map(item => ({ ...item, action: 'stop-own-tree' }));
      const rootMeta = new Map(roots.map(item => [Number(item.pid), item]));
      for (const proc of ownedProcesses) {
        const meta = rootMeta.get(proc.rootPid); if (!meta) continue;
        proc.purpose = String(meta.purpose || 'advisor-cli'); proc.provider = meta.provider ? String(meta.provider) : null;
        proc.ownerSession = meta.sessionId ? String(meta.sessionId) : null; proc.runtimeId = meta.runtimeId ? String(meta.runtimeId) : null;
      }
      // Desktop Codex/Antigravity apps are the user's own entry points, not orphaned CLI runtimes.
      // Never scan or report them as exit inventory; without owned CLI work the exit is a normal clean exit.
      return { sessions, tasks, ownedProcesses, unknownProcesses: [] };
    },
    async freeze(frozen) { const ctl = advisorControl(); if (ctl && typeof ctl.freeze === 'function') await ctl.freeze(Boolean(frozen)); return { ok: true }; },
    async cancelAndVerify(plan) {
      const errors = []; let remaining = []; const ctl = advisorControl();
      if (ctl && typeof ctl.cancelAndReap === 'function') {
        try { const result = await ctl.cancelAndReap('graceful-exit'); if (result && result.ok === false) errors.push(...(errs(result).length ? errs(result) : ['advisor cancel/reap failed'])); } catch (error) { errors.push('advisor cancel/reap: ' + safeText(error)); }
      }
      const sessionIds = new Set((plan.sessions || []).map(item => item.id));
      for (const id of sessionIds) {
        try { if (typeof ctx.parallel === 'function') await ctx.parallel('workspace/session-stop', { sessionId: id }); else { const agents = get('agents'); agents?.get?.(id)?.cancel?.({ kind: 'user' }); } } catch (error) { errors.push('stop session ' + id + ': ' + safeText(error)); }
      }
      const jobs = get('jobs');
      for (const task of plan.tasks || []) {
        if (!jobs || typeof jobs.kill !== 'function') { errors.push('jobs.kill unavailable for ' + task.id); continue; }
        try { const current = typeof jobs.get === 'function' ? jobs.get(task.id, task.owner ?? undefined) : null; if (current && RUNNING_JOB.has(current.status)) jobs.kill(task.id, task.owner ?? undefined, 'graceful exit confirmed'); } catch (error) { errors.push('kill job ' + task.id + ': ' + safeText(error)); }
      }
      const deadline = Date.now() + waitMs;
      for (;;) {
        const liveAgents = listAgents().filter(agent => agent?.status === 'running').map(agent => agent?.id ?? agent?.session?.id).filter(Boolean);
        const newSessions = liveAgents.filter(id => !sessionIds.has(id)); const stillSessions = liveAgents.filter(id => sessionIds.has(id));
        const currentJobs = activeJobs(); const stillJobs = [...currentJobs.values()].filter(job => (plan.tasks || []).some(task => task.id === job.id)); const newJobs = [...currentJobs.values()].filter(job => !stillJobs.some(item => item.id === job.id));
        let aliveProcesses = []; let tableError = null;
        try { aliveProcesses = verifyIdentitiesGone(await readTable(), plan.ownedProcesses || []).alive; } catch (error) { tableError = safeText(error); }
        remaining = [...stillSessions.map(id => ({ kind: 'turn', id })), ...newSessions.map(id => ({ kind: 'new-turn', id })), ...stillJobs.map(job => ({ kind: 'job', id: job.id, status: job.status })), ...newJobs.map(job => ({ kind: 'new-job', id: job.id })), ...aliveProcesses.map(proc => ({ kind: 'owned-process', pid: proc.pid, name: proc.name }))];
        if (tableError) remaining.push({ kind: 'process-enumeration', error: tableError });
        if (remaining.length === 0) break;
        if (Date.now() >= deadline) { errors.push('cleanup readback still shows ' + remaining.length + ' active/new item(s)'); break; }
        await delay(pollMs);
      }
      return { ok: errors.length === 0 && remaining.length === 0, errors, remaining };
    },
    async flush(plan) {
      const sessions = get('sessions'); const errors = []; if (!sessions || typeof sessions.flush !== 'function') return { ok: false, errors: ['sessions.flush unavailable'] };
      const live = new Map(listSessions().map(session => [session?.id, session]));
      for (const item of plan.sessions || []) {
        const session = live.get(item.id); if (!session) continue;
        try { const ok = await sessions.flush(session); if (ok === false) errors.push('flush returned false for ' + item.id); } catch (error) { errors.push('flush ' + item.id + ': ' + safeText(error)); }
      }
      return { ok: errors.length === 0, errors };
    },
    async revoke() {
      try { if (providerRef && typeof providerRef.revokeAclGrants === 'function') await Promise.resolve(providerRef.revokeAclGrants()); return { ok: true, detail: providerRef && typeof providerRef.revokeAclGrants === 'function' ? 'provider revoke invoked; internal failures are not observable through the legacy API' : 'provider not attached' }; } catch (error) { return { ok: false, errors: [safeText(error)] }; }
    },
    async verifyFinal(plan) {
      const errors = []; const agentIds = new Set(plan.sessions.map(item => item.id));
      const running = listAgents().filter(agent => agent?.status === 'running').map(agent => agent?.id ?? agent?.session?.id).filter(id => id && !agentIds.has(id)); if (running.length) errors.push('new running agent(s): ' + running.join(','));
      const active = [...activeJobs().values()]; if (active.length) errors.push('new background job(s): ' + active.map(job => job.id).join(','));
      const ctl = advisorControl(); if (ctl && typeof ctl.inventory === 'function') { try { const roots = await ctl.inventory() || []; if (roots.length) errors.push('new advisor CLI runtime(s): ' + roots.map(item => item.pid).join(',')); } catch (error) { errors.push('advisor inventory: ' + safeText(error)); } }
      return { ok: errors.length === 0, errors };
    },
    async close(report) {
      if (closeScheduled) return { ok: true, detail: 'host close already scheduled after verified cleanup' };
      const exit = get('appExit'); if (typeof exit !== 'function') return { ok: false, errors: ['host appExit is unavailable; refusing direct process.exit fallback'] };
      closeScheduled = true;
      setTimeoutFn(() => {
        try { exit(0); } catch (error) { try { console.log('[sandbox-legacy-acl-030] appExit failed: ' + safeText(error)); } catch {} return; }
        // DSH appExit may resolve disposal yet leave a listening handle or other referenced resource alive.
        // Arm an independent, unref'ed hard-exit watchdog only after verified cleanup and a returned appExit.
        try {
          const timer = scheduleHardExit(() => {
            if (forced) return; forced = true;
            try { console.log('[sandbox-legacy-acl-030] host appExit did not terminate process within ' + forceExitGraceMs + 'ms; forcing process exit(0) after verified cleanup'); } catch {}
            try { forceExit(0); } catch (error) { try { console.log('[sandbox-legacy-acl-030] forced process exit failed: ' + safeText(error)); } catch {} }
          }, forceExitGraceMs);
          if (timer && typeof timer.unref === 'function') timer.unref();
        } catch (error) { try { console.log('[sandbox-legacy-acl-030] could not arm hard-exit watchdog: ' + safeText(error)); } catch {} }
      }, closeDelayMs);
      return { ok: true, detail: 'host appExit(0) scheduled after successful verified cleanup; independent hard-exit watchdog armed after appExit returns' };
    },
  };
  return host;
}
