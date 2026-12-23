/**
 * dsh-sandbox-legacy-acl-030
 *
 * Goal: restore the 0.1.5 (015) Windows ACL sandbox semantics on DSH 0.3.0-alpha.1.
 *
 *   0.1.5  writes ONLY the capability-SID allow ACE when granting a workspace
 *          (S-1-4-x-y:(OI)(CI)(W,D,DC)) and keeps the caller token at Medium.
 *   0.1.7+ also writes an Everyone FILE_DELETE_CHILD deny and an inheritable
 *          Low mandatory label, and lowers the token to Low integrity; those
 *          outlive the session and break Explorer delete/preview for children.
 *
 * This plugin is independent from dsh-sandbox-legacy-acl 0.2.0 (installed in the
 * 0.2.2-rc.3 home, must not be touched). It vendors its own copy of the 0.3.0
 * @deepseek-ai/dsh-sandbox-windows-acl package under vendor/acl030 and patches
 * exactly two things in that copy:
 *
 *   patch A  restrictTokenIntegrity() returns immediately (token stays Medium)
 *   patch B  grantWrite() writes only the capability allow ACE (no deny, no label)
 *
 * It then overrides two points on the live provider (ctx.sandbox):
 *
 *   1. provider.materializeAclGrant -> grants built from the vendored AclWriteGrant
 *   2. provider.internals.windowsAclRunnerArgs -> the vendored runner
 *
 * Both must be overridden together: ACE-only grants with a Low token would make
 * writes fail under no-write-up, which is worse than doing nothing. The install
 * is atomic: any failed preflight leaves the provider untouched and writes the
 * reason to $DSH_HOME/sandbox-legacy-acl-030/report.json.
 *
 * Switches:
 *   DSH_LEGACY_ACL_030=0   disable the takeover entirely.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ExitCoordinator, ExitError } from "./exit-coordinator.js";
import { createExitHost } from "./exit-host.js";

/** Cordis plugin name. */
export const name = "sandbox-legacy-acl-030";

/** Only inject the sandbox service; the callback runs once the provider is ready. */
export const inject = ["sandbox"];

const PROBE_VERSION = 1;
const ENABLED = process.env.DSH_LEGACY_ACL_030 !== "0";

const VENDOR_ENTRY = fileURLToPath(new URL("../vendor/acl030/lib/index.js", import.meta.url));
const VENDOR_RUNNER = fileURLToPath(new URL("../vendor/acl030/lib/runner.js", import.meta.url));
const VENDOR_PKG = fileURLToPath(new URL("../vendor/acl030/package.json", import.meta.url));

const REPORT_DIR = join(process.env.DSH_HOME ?? process.cwd(), "sandbox-legacy-acl-030");
const REPORT_PATH = join(REPORT_DIR, "report.json");

const REQUIRED_EXPORTS = ["AclWriteGrant", "AclSandbox", "assertTempRootOutsideWorkspace", "tempWriteSid", "workspaceWriteSid"];

const state = {
	probeVersion: PROBE_VERSION,
	plugin: "dsh-sandbox-legacy-acl-030",
	pluginVersion: readJsonField(fileURLToPath(new URL("../package.json", import.meta.url)), "version"),
	startedAt: new Date().toISOString(),
	node: process.version,
	execPath: process.execPath,
	host: hostVersion(),
	enabled: ENABLED,
	status: ENABLED ? "init" : "disabled",
	reason: ENABLED ? null : "DSH_LEGACY_ACL_030=0 - takeover disabled",
	vendor: {
		entry: VENDOR_ENTRY,
		runner: VENDOR_RUNNER,
		version: readJsonField(VENDOR_PKG, "version"),
		patches: "A: restrictTokenIntegrity no-op; B: grantWrite capability-ACE only",
	},
	provider: null,
	override: null,
	preflight: null,
	decisions: [],
	failures: [],
};

function readJsonField(path, field) {
	try {
		return JSON.parse(readFileSync(path, "utf8"))[field] ?? null;
	} catch {
		return null;
	}
}

function hostVersion() {
	try {
		const home = process.env.DSH_HOME;
		if (typeof home === "string" && home.length > 0) {
			const m = home.match(/[\\/]homes[\\/]([^\\/]+)[\\/]?$/u);
			if (m !== null && m[1]) return m[1];
		}
	} catch { /* ignore */ }
	return null;
}

function report(ctx, note) {
	if (ctx !== undefined && note !== undefined) state.decisions.push({ at: new Date().toISOString(), event: note });
	if (state.decisions.length > 200) state.decisions.splice(0, state.decisions.length - 200);
	try {
		mkdirSync(REPORT_DIR, { recursive: true });
		writeFileSync(REPORT_PATH, JSON.stringify(state, null, 2), "utf8");
	} catch (error) {
		try { ctx?.logger?.warn?.("sandbox-legacy-acl-030: report write failed: " + String(error)); } catch { /* ignore */ }
	}
}

function recordFailure(ctx, phase, error) {
	state.failures.push({ at: new Date().toISOString(), phase, message: error instanceof Error ? error.message : String(error) });
	try { ctx?.logger?.warn?.("sandbox-legacy-acl-030: " + phase + " failed: " + String(error)); } catch { /* ignore */ }
}

/**
 * Preflight: only take over when the 0.3.0 provider still exposes the two hook
 * points and the private caches the replacement writes into.
 */
function preflight(provider) {
	const problems = [];
	const fields = {};
	for (const [label, path] of [["aclEntry", VENDOR_ENTRY], ["aclRunner", VENDOR_RUNNER], ["aclPkg", VENDOR_PKG]]) {
		const exists = existsSync(path);
		fields[label] = exists;
		if (!exists) problems.push("vendor file missing: " + label + " (" + path + ")");
	}
	if (process.platform !== "win32") problems.push("platform is " + process.platform + "; the windows-acl rung is not in play");
	if (provider === undefined || provider === null || typeof provider !== "object") {
		problems.push("ctx.sandbox is not an object");
		return { problems, fields };
	}
	fields.materializeAclGrant = typeof provider.materializeAclGrant === "function";
	if (!fields.materializeAclGrant) problems.push("provider.materializeAclGrant is not a function");
	fields.removeTempDir = typeof provider.removeTempDir === "function";
	if (!fields.removeTempDir) problems.push("provider.removeTempDir is not a function");
	fields.workspaceGrantsIsMap = provider.workspaceGrants instanceof Map;
	if (!fields.workspaceGrantsIsMap) problems.push("provider.workspaceGrants is not a Map");
	fields.tempCapabilitiesIsMap = provider.tempCapabilities instanceof Map;
	if (!fields.tempCapabilitiesIsMap) problems.push("provider.tempCapabilities is not a Map");
	fields.internalsIsObject = typeof provider.internals === "object" && provider.internals !== null;
	if (!fields.internalsIsObject) problems.push("provider.internals is not an object");
	fields.ctorName = provider.constructor?.name ?? null;
	return { problems, fields };
}

/**
 * Replacement for provider.materializeAclGrant(sessionId, workspaceRoot).
 * Mirrors the 0.3.0 implementation but builds grants from the patched
 * vendored AclWriteGrant (capability ACE only) and keeps the provider's own
 * workspaceGrants / tempCapabilities caches so revocation still works.
 */
function buildMaterialize(legacy, ctx) {
	const { AclWriteGrant, assertTempRootOutsideWorkspace, tempWriteSid, workspaceWriteSid } = legacy;
	return function materializeAclGrant(sessionId, workspaceRoot) {
		assertTempRootOutsideWorkspace(workspaceRoot, tmpdir());
		const writeSid = workspaceWriteSid(workspaceRoot);
		if (!this.workspaceGrants.has(workspaceRoot)) {
			const grant = AclWriteGrant.create(writeSid);
			try {
				grant.add(workspaceRoot, true);
			} catch (error) {
				try {
					grant.dispose();
				} catch (cleanupError) {
					throw new AggregateError([error, cleanupError], "sandbox-legacy-acl-030: workspace grant failed and its cleanup also failed");
				}
				throw error;
			}
			this.workspaceGrants.set(workspaceRoot, grant);
			report(ctx, "ace-only workspace grant: " + workspaceRoot + " sid=" + writeSid);
		}
		const key = JSON.stringify([String(sessionId), workspaceRoot]);
		const existing = this.tempCapabilities.get(key);
		if (existing !== undefined) return existing;
		const tempDir = mkdtempSync(join(tmpdir(), "dsh-"));
		const tempSid = tempWriteSid(tempDir);
		let grant;
		try {
			grant = AclWriteGrant.create(tempSid);
			grant.add(tempDir);
		} catch (error) {
			const cleanupFailures = [];
			if (grant !== undefined) {
				try {
					grant.dispose();
				} catch (cleanupError) {
					cleanupFailures.push(cleanupError);
				}
			}
			try {
				this.removeTempDir(tempDir);
			} catch (cleanupError) {
				cleanupFailures.push(cleanupError);
			}
			if (cleanupFailures.length > 0) throw new AggregateError([error, ...cleanupFailures], "sandbox-legacy-acl-030: temp grant failed and its cleanup also failed");
			throw error;
		}
		const capability = { dir: tempDir, writeSid: tempSid, grant };
		this.tempCapabilities.set(key, capability);
		report(ctx, "ace-only temp grant: " + tempDir + " sid=" + tempSid);
		return capability;
	};
}

async function install(ctx, provider) {
	if (provider !== null && typeof provider === "object" && provider.materializeAclGrant?.__legacyAcl030 === true) {
		state.status = "installed";
		state.reason = "already installed (idempotent short-circuit)";
		report(ctx, "already-installed");
		return () => {};
	}
	const { problems, fields } = preflight(provider);
	state.preflight = { problems, fields };
	state.provider = { ctor: fields.ctorName, materializeAclGrant: fields.materializeAclGrant, removeTempDir: fields.removeTempDir, workspaceGrantsIsMap: fields.workspaceGrantsIsMap, tempCapabilitiesIsMap: fields.tempCapabilitiesIsMap, internalsIsObject: fields.internalsIsObject };
	if (problems.length > 0) {
		state.status = "refused";
		state.reason = "preflight failed (" + problems.length + ") - nothing changed, DSH keeps its native behavior";
		report(ctx, "refused: preflight");
		return null;
	}
	let legacy;
	try {
		legacy = await import(pathToFileURL(VENDOR_ENTRY).href);
	} catch (error) {
		recordFailure(ctx, "vendor import", error);
		state.status = "refused";
		state.reason = "vendored package failed to load: " + (error instanceof Error ? error.message : String(error));
		report(ctx, "refused: vendor import");
		return null;
	}
	const missing = REQUIRED_EXPORTS.filter((key) => typeof legacy[key] !== "function");
	if (missing.length > 0) {
		state.status = "refused";
		state.reason = "vendored package misses exports: " + missing.join(", ");
		report(ctx, "refused: vendor exports");
		return null;
	}

	const hadOwnMaterialize = Object.prototype.hasOwnProperty.call(provider, "materializeAclGrant");
	const originalMaterialize = provider.materializeAclGrant;
	const replacement = buildMaterialize(legacy, ctx);
	replacement.__legacyAcl030 = true;
	const previousRunnerArgs = provider.internals.windowsAclRunnerArgs;
	state.override = {
		runnerArgs: [process.execPath, VENDOR_RUNNER],
		previousRunnerArgs: previousRunnerArgs === undefined ? null : previousRunnerArgs,
		materializeOwn: hadOwnMaterialize,
	};

	try {
		provider.internals.windowsAclRunnerArgs = [process.execPath, VENDOR_RUNNER];
		provider.materializeAclGrant = replacement;
	} catch (error) {
		recordFailure(ctx, "override", error);
		try { provider.internals.windowsAclRunnerArgs = previousRunnerArgs; } catch { /* ignore */ }
		try { provider.materializeAclGrant = originalMaterialize; } catch { /* ignore */ }
		state.status = "refused";
		state.reason = "override threw, rolled back: " + (error instanceof Error ? error.message : String(error));
		report(ctx, "refused: override threw");
		return null;
	}

	providerRef = provider;
	state.status = "installed";
	state.reason = "both hook points overridden (materializeAclGrant -> patched AclWriteGrant; windowsAclRunnerArgs -> patched runner)";
	report(ctx, "installed");
	try { ctx.logger?.info?.("sandbox-legacy-acl-030: installed (ACE-only grants, Medium integrity)"); } catch { /* ignore */ }

	return function uninstall() {
		try {
			if (hadOwnMaterialize) provider.materializeAclGrant = originalMaterialize;
			else delete provider.materializeAclGrant;
		} catch (error) {
			recordFailure(ctx, "restore materializeAclGrant", error);
		}
		try {
			if (previousRunnerArgs === undefined) delete provider.internals.windowsAclRunnerArgs;
			else provider.internals.windowsAclRunnerArgs = previousRunnerArgs;
		} catch (error) {
			recordFailure(ctx, "restore windowsAclRunnerArgs", error);
		}
		state.status = "uninstalled";
		state.reason = "plugin unloaded: both hook points restored";
		report(ctx, "uninstalled");
	};
}

/* ------------------------------------------------------------------ */
/* 优雅退出（替代 dsh-sandbox-sweep 的「关闭DSH」）                      */
/* ------------------------------------------------------------------ */

let closing = false;
let providerRef = null;

function jsonReply(data, status) {
	return new Response(JSON.stringify(data), {
		status: status === undefined ? 200 : status,
		headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
	});
}

function errorText(error) {
	return String((error && error.message) || error);
}

function withTimeout(promise, ms, label) {
	return Promise.race([
		promise,
		new Promise(function (resolve) { setTimeout(function () { resolve(label + ": timeout " + ms + "ms"); }, ms); }),
	]);
}

/** Stop running work (turns, subagents, jobs) for every session, best effort. */
async function stopSessions(ctx) {
	const out = { total: 0, stopped: 0, errors: [] };
	let sessions = null;
	try { sessions = ctx.get("sessions"); } catch (error) { out.errors.push("sessions unavailable: " + errorText(error)); }
	if (!sessions || typeof sessions.list !== "function") {
		if (out.errors.length === 0) out.errors.push("sessions.list unavailable");
		return out;
	}
	let list = [];
	try { list = sessions.list() || []; } catch (error) { out.errors.push("list failed: " + errorText(error)); return out; }
	out.total = list.length;
	for (const session of list) {
		const id = session && session.id;
		try {
			await ctx.parallel("workspace/session-stop", { sessionId: id });
			out.stopped += 1;
		} catch (error) {
			out.errors.push("stop " + String(id) + ": " + errorText(error));
		}
	}
	return out;
}

/** Flush every session through the host's own session service. */
async function flushSessions(ctx) {
	const out = { total: 0, flushed: 0, errors: [] };
	let sessions = null;
	try { sessions = ctx.get("sessions"); } catch (error) { out.errors.push("sessions unavailable: " + errorText(error)); }
	if (!sessions || typeof sessions.list !== "function" || typeof sessions.flush !== "function") {
		out.errors.push("sessions.flush unavailable");
		return out;
	}
	let list = [];
	try { list = sessions.list() || []; } catch (error) { out.errors.push("list failed: " + errorText(error)); return out; }
	out.total = list.length;
	for (const session of list) {
		try {
			const ok = await sessions.flush(session);
			if (ok !== false) out.flushed += 1;
			else out.errors.push("flush returned false for " + String(session && session.id));
		} catch (error) {
			out.errors.push("flush " + String(session && session.id) + ": " + errorText(error));
		}
	}
	return out;
}

/** Run the host's own dispose chain so plugin effects (temp grant revocation) run. */
async function shutdownHost(ctx) {
	const attempts = [];
	const tryDispose = async function (label, getTarget) {
		let target = null;
		try { target = getTarget(); } catch (error) { attempts.push(label + ": unavailable (" + errorText(error) + ")"); return; }
		if (!target || typeof target.dispose !== "function") { attempts.push(label + ": no dispose()"); return; }
		try {
			const result = await withTimeout(Promise.resolve(target.dispose()), 5000, label);
			attempts.push(label + (typeof result === "string" ? " " + result : " ok"));
		} catch (error) {
			attempts.push(label + " failed: " + errorText(error));
		}
	};
	await tryDispose("loader.dispose", function () { return ctx.get("loader"); });
	await tryDispose("root.dispose", function () { return ctx.root; });
	await tryDispose("fiber.dispose", function () { return ctx.get("fiber"); });
	await tryDispose("scope.dispose", function () { return ctx.get("scope"); });
	return attempts;
}

async function closeInstance(ctx) {
	const t0 = Date.now();
	const report = { startedAt: new Date().toISOString(), steps: [], errors: [] };
	closing = true;
	report.steps.push({ name: "fence", ok: true });
	const stop = await stopSessions(ctx);
	report.steps.push({ name: "stop sessions", ok: stop.errors.length === 0, detail: stop.stopped + "/" + stop.total });
	const flush = await flushSessions(ctx);
	report.steps.push({ name: "flush sessions", ok: flush.errors.length === 0, detail: flush.flushed + "/" + flush.total });
	// Revoke this provider's revocable temp grants and remove the private temp
	// directories it created. Standing workspace ACEs stay (the reuse cache).
	let revoked = null;
	try {
		if (providerRef && typeof providerRef.revokeAclGrants === "function") {
			revoked = await Promise.resolve(providerRef.revokeAclGrants());
			report.steps.push({ name: "revoke temp grants", ok: true });
		} else {
			report.steps.push({ name: "revoke temp grants", ok: true, detail: "provider not attached" });
		}
	} catch (error) {
		report.steps.push({ name: "revoke temp grants", ok: false, detail: errorText(error) });
	}
	report.revoked = revoked === undefined ? null : revoked;
	report.errors = stop.errors.concat(flush.errors);
	report.elapsedMs = Date.now() - t0;
	return report;
}

/** POST /api/sandbox-legacy-acl-030/close : graceful shutdown of this instance. */
function installCloseRoute(ctx) {
	ctx.inject(["connection"], function (cctx) {
		cctx.effect(function () {
			return cctx.connection.fetch.register({
				path: "/api/sandbox-legacy-acl-030/close",
				methods: ["POST"],
				requestBody: "buffered",
				fetch: async function () {
					if (closing) return jsonReply({ error: "instance is closing" }, 409);
					let report = null;
					try {
						report = await closeInstance(ctx);
					} catch (error) {
						closing = false;
						return jsonReply({ error: errorText(error) }, 500);
					}
					setTimeout(function () {
						// Match dsh-sandbox-sweep: run the host dispose chain (plugin
						// effects, temp grant revocation), then exit(0) so the launcher
						// sees a clean exit code instead of a killed process (code 1).
						void shutdownHost(ctx)
							.then(function (attempts) {
								try { console.log("[sandbox-legacy-acl-030] shutdown: " + attempts.join(" | ")); } catch (error) { /* ignore */ }
							})
							.catch(function (error) {
								try { console.log("[sandbox-legacy-acl-030] shutdown failed: " + errorText(error)); } catch (inner) { /* ignore */ }
							})
							.finally(function () {
								try { console.log("[sandbox-legacy-acl-030] exit(0)"); } catch (inner) { /* ignore */ }
								try { process.exit(0); } catch (inner) { /* ignore */ }
							});
					}, 2500);
					return jsonReply(report, 200);
				},
			});
		}, "sandbox-legacy-acl-030: close route");
	});
}

const EXIT_API = "/api/sandbox-legacy-acl-030/exit";

async function readExitBody(request) {
	let text = "";
	try { text = await request.text(); } catch (error) { throw new ExitError("INVALID_BODY", "could not read request body", 400); }
	if (!text.trim()) return {};
	try { const value = JSON.parse(text); if (value && typeof value === "object" && !Array.isArray(value)) return value; } catch (error) { /* handled below */ }
	throw new ExitError("INVALID_BODY", "request body must be a JSON object", 400);
}

/** Versioned graceful exit: read-only inventory → explicit confirm → frozen recheck → verified cleanup → appExit. */
function installExitRoutes(ctx) {
	ctx.inject(["connection"], function (cctx) {
		cctx.effect(function () {
			const host = createExitHost({ ctx, providerRef });
			const coordinator = new ExitCoordinator({ host });
			const disposers = [];
			const fail = function (error) { return jsonReply({ ok: false, error: { code: error instanceof ExitError ? error.code : "EXIT_INTERNAL", message: errorText(error) }, state: coordinator.getState() }, error instanceof ExitError ? error.status : 500); };
			const register = function (suffix, methods, handler) {
				disposers.push(cctx.connection.fetch.register({ path: EXIT_API + suffix, methods: methods, requestBody: "buffered", fetch: handler }));
			};
			register("", ["GET"], async function () { return jsonReply(coordinator.getState(), 200); });
			register("/prepare", ["POST"], async function (request) { try { await readExitBody(request); return jsonReply(await coordinator.prepare(), 200); } catch (error) { return fail(error); } });
			register("/confirm", ["POST"], async function (request) { try { const body = await readExitBody(request); const result = await coordinator.confirm({ snapshotVersion: body.snapshotVersion, snapshotId: body.snapshotId, digest: body.digest }); return jsonReply(result, 200); } catch (error) { return fail(error); } });
			register("/cancel", ["POST"], async function (request) { try { await readExitBody(request); return jsonReply(await coordinator.cancel(), 200); } catch (error) { return fail(error); } });
			return function () { for (const dispose of disposers) { try { if (typeof dispose === "function") dispose(); } catch (error) { /* ignore */ } } };
		}, "sandbox-legacy-acl-030: versioned exit routes");
	});
}

export function createExitRoutesForTest(ctx) { const host = createExitHost({ ctx, providerRef }); return new ExitCoordinator({ host }); }

const installs = new WeakMap();

/** Test seam: exposes the internals without touching the provider. */
export const __internals = { preflight, buildMaterialize, install, state, VENDOR_ENTRY, VENDOR_RUNNER };

export function apply(ctx) {
	report(ctx, ENABLED ? "apply" : "apply (disabled)");
	installExitRoutes(ctx);
	if (!ENABLED) return;
	ctx.inject(["sandbox"], (sctx) => {
		sctx.effect(() => {
			let dispose = null;
			const provider = sctx.get("sandbox");
			const keyable = provider !== null && (typeof provider === "object" || typeof provider === "function");
			let pending = keyable ? installs.get(provider) : undefined;
			if (pending === undefined) {
				pending = install(sctx, provider)
					.then((result) => {
						if (result === null && keyable) installs.delete(provider);
						return result;
					})
					.catch((error) => {
						recordFailure(sctx, "install", error);
						state.status = "error";
						state.reason = "install threw (DSH keeps native behavior): " + (error instanceof Error ? error.message : String(error));
						report(sctx, "install threw");
						if (keyable) installs.delete(provider);
						return null;
					});
				if (keyable) installs.set(provider, pending);
			}
			pending.then((result) => {
				dispose = result;
			});
			return () => {
				try {
					if (typeof dispose === "function") dispose();
				} catch { /* ignore */ }
			};
		});
	});
}
