import { createHash, randomUUID } from 'node:crypto';
export class ExitError extends Error { constructor(code, message, status = 409) { super(message); this.name = 'ExitError'; this.code = code; this.status = status; } }
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
const sha256 = value => createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
const clone = value => JSON.parse(JSON.stringify(value));
const resultOk = result => result === undefined || result === true || result?.ok === true;
const errorsOf = result => Array.isArray(result?.errors) ? result.errors.map(String) : result?.error ? [String(result.error)] : [];
/** Only running/actionable sessions, active tasks, or owned CLI trees require explicit termination confirmation. Idle sessions are merely flushed. */
export function requiresExitConfirmation(snapshot) { if (!snapshot) return true; const sessions = Array.isArray(snapshot.sessions) ? snapshot.sessions : []; return sessions.some(item => item && (item.status === 'running' || (typeof item.action === 'string' && item.action !== 'none'))) || (Array.isArray(snapshot.tasks) && snapshot.tasks.length > 0) || (Array.isArray(snapshot.ownedProcesses) && snapshot.ownedProcesses.length > 0); }

/**
 * Single-flight graceful exit state machine. The host adapter owns all OS/host I/O:
 * inventory(), freeze(bool), cancelAndVerify(plan), flush(plan), revoke(), close(report).
 */
export class ExitCoordinator {
  constructor({ host, now = () => Date.now(), idFactory = () => randomUUID(), schemaVersion = 1 } = {}) { if (!host) throw new TypeError('ExitCoordinator requires a host'); this.host = host; this.now = now; this.idFactory = idFactory; this.schemaVersion = schemaVersion; this.state = 'idle'; this.frozen = false; this.version = 0; this.snapshot = null; this.report = null; this._queue = Promise.resolve(); }
  _exclusive(fn) { const run = this._queue.then(fn, fn); this._queue = run.then(() => undefined, () => undefined); return run; }
  _digest(inventory) { const stable = { schemaVersion: this.schemaVersion, sessions: inventory.sessions, tasks: inventory.tasks, ownedProcesses: inventory.ownedProcesses, unknownProcesses: inventory.unknownProcesses }; return sha256(stable); }
  _normalize(raw) { const inventory = raw && typeof raw === 'object' ? raw : {}; return { sessions: [...(inventory.sessions || [])], tasks: [...(inventory.tasks || [])], ownedProcesses: [...(inventory.ownedProcesses || [])], unknownProcesses: [...(inventory.unknownProcesses || [])] }; }
  _publish(inventory) { this.version += 1; const data = this._normalize(inventory); const snapshot = { schemaVersion: this.schemaVersion, snapshotVersion: this.version, snapshotId: 'exit-' + this.idFactory(), capturedAt: new Date(this.now()).toISOString(), digest: this._digest(data), ...data }; this.snapshot = snapshot; return snapshot; }
  getState() { return { ok: true, state: this.state, frozen: this.frozen, requiresConfirmation: this.snapshot ? requiresExitConfirmation(this.snapshot) : false, snapshot: this.snapshot ? clone(this.snapshot) : null, report: this.report ? clone(this.report) : null }; }
  async inventory() { return this._normalize(await this.host.inventory()); }
  prepare() { return this._exclusive(async () => { if (this.state === 'cleaning' || this.state === 'closing' || this.state === 'closed') throw new ExitError('EXIT_COMMITTED', '退出清理已开始，不能重新盘点', 409); if (this.frozen) throw new ExitError('EXIT_FROZEN', '当前已冻结，请取消或完成退出', 409); this.report = null; const snapshot = this._publish(await this.inventory()); this.state = 'reviewing'; return this.getState(); }); }
  confirm(token) { return this._exclusive(async () => {
    if (this.state !== 'reviewing' || !this.snapshot) throw new ExitError('NO_ACTIVE_REVIEW', '没有待确认的退出清单', 409);
    if (!token || typeof token !== 'object' || token.snapshotVersion !== this.snapshot.snapshotVersion || token.snapshotId !== this.snapshot.snapshotId || token.digest !== this.snapshot.digest) throw new ExitError('EXIT_TOKEN_INVALID', '确认凭据与当前清单不匹配', 409);
    if (!this.frozen) { let freezeResult; try { freezeResult = await this.host.freeze(true); } catch (error) { this.state = 'failed'; this.report = { ok: false, code: 'FREEZE_FAILED', errors: [String(error?.message || error)], steps: [] }; throw new ExitError('FREEZE_FAILED', '冻结新工作失败，未执行任何清理', 500); } if (!resultOk(freezeResult)) { this.state = 'failed'; this.report = { ok: false, code: 'FREEZE_FAILED', errors: errorsOf(freezeResult), steps: [] }; throw new ExitError('FREEZE_FAILED', '冻结新工作失败，未执行任何清理', 500); } this.frozen = true; }
    let rawCurrent; try { rawCurrent = await this.inventory(); } catch (error) { this.state = 'failed'; this.report = { ok: false, code: 'INVENTORY_FAILED', errors: [String(error?.message || error)], steps: [] }; throw new ExitError('INVENTORY_FAILED', '重新核对清单失败，未执行任何清理', 500); }
    let current = this.snapshot; if (this._digest(rawCurrent) !== current.digest) { current = this._publish(rawCurrent); this.state = 'reviewing'; throw new ExitError('SNAPSHOT_STALE', '清单已变化，已刷新版本，请重新确认', 409); }
    if (current.snapshotId !== token.snapshotId || current.snapshotVersion !== token.snapshotVersion || current.digest !== token.digest) { this.state = 'reviewing'; throw new ExitError('SNAPSHOT_STALE', '确认凭据已过期，请重新确认', 409); }
    this.state = 'cleaning'; const report = { ok: false, snapshotVersion: current.snapshotVersion, snapshotId: current.snapshotId, digest: current.digest, startedAt: new Date(this.now()).toISOString(), steps: [] }; this.report = report;
    const step = async (name, fn) => { let res; try { res = await fn(current); } catch (error) { res = { ok: false, errors: [String(error?.message || error)] }; } const ok = resultOk(res); report.steps.push({ name, ok, ...(errorsOf(res).length ? { errors: errorsOf(res) } : {}), ...(res && Array.isArray(res.remaining) && res.remaining.length ? { remaining: res.remaining } : {}), ...(res && Array.isArray(res.survivors) && res.survivors.length ? { survivors: res.survivors } : {}), ...(res && res.unverified === true ? { unverified: true } : {}), ...(res?.detail ? { detail: String(res.detail) } : {}) }); return ok; };
    let ok = await step('cancel-and-verify', plan => this.host.cancelAndVerify(plan));
    if (ok) ok = await step('flush-sessions', plan => this.host.flush(plan));
    if (ok) ok = await step('revoke-temp-grants', () => this.host.revoke());
    if (ok && typeof this.host.verifyFinal === 'function') ok = await step('final-recheck', plan => this.host.verifyFinal(plan));
    if (!ok) { const failed = report.steps.find(item => !item.ok); report.code = failed?.name === 'cancel-and-verify' ? 'CLEANUP_FAILED' : failed?.name === 'flush-sessions' ? 'SESSION_FLUSH_FAILED' : failed?.name === 'revoke-temp-grants' ? 'GRANT_REVOKE_FAILED' : 'FINAL_RECHECK_FAILED'; report.errors = report.steps.flatMap(item => item.errors || []); report.finishedAt = new Date(this.now()).toISOString(); this.state = 'failed'; throw new ExitError(report.code, '退出清理未全部成功，应用保持运行并保留已记录的安全阻断', 409); }
    this.state = 'closing';
    try { const closed = await this.host.close(report); if (!resultOk(closed)) throw new Error(errorsOf(closed).join('; ') || 'close rejected'); report.ok = true; report.finishedAt = new Date(this.now()).toISOString(); this.state = 'closed'; return { ok: true, state: this.state, ...this.getState() }; }
    catch (error) { report.ok = false; report.code = 'CLOSE_FAILED'; report.errors = [String(error?.message || error)]; report.finishedAt = new Date(this.now()).toISOString(); this.state = 'failed'; throw new ExitError('CLOSE_FAILED', '调用宿主关闭失败：' + String(error?.message || error), 500); }
  }); }
  cancel() { return this._exclusive(async () => { if (this.state === 'cleaning' || this.state === 'closing' || this.state === 'closed') throw new ExitError('EXIT_COMMITTED', '清理已开始，不能再取消退出', 409); if (this.frozen) { try { await this.host.freeze(false); } catch (error) { throw new ExitError('UNFREEZE_FAILED', '解除冻结失败：' + String(error?.message || error), 500); } this.frozen = false; } const hadReview = this.state === 'reviewing' || this.state === 'failed'; this.state = 'idle'; this.report = null; if (hadReview) { this.version += 1; this.snapshot = null; } return this.getState(); }); }
}
