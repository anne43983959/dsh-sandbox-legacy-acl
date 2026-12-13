/**
 * dsh-sandbox-legacy-acl-030 - client half
 *
 * Sidebar footer action styled after the dsh-sandbox-sweep close button
 * (same .dss-btn geometry: 38px, 14px/500, danger tint) and single-click:
 * one press posts /api/sandbox-legacy-acl-030/close, no second confirmation.
 */
window.__ModuleLoader__.load({
	id: "dsh-sandbox-legacy-acl-030",
	factory: function (require) {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		var React = require("react");
		var jsx = require("react/jsx-runtime").jsx;
		var jsxs = require("react/jsx-runtime").jsxs;
		var CLOSE_URL = "/api/sandbox-legacy-acl-030/close";
		var STYLE_ID = "dsh-sandbox-legacy-acl-030-style";
		var ICON_PX = 20;
		var CSS = [
			".dla-wrap{display:flex;box-sizing:border-box;flex:1 1 auto;min-width:0}",
			".dla-wrap.dla-wide{flex-direction:row;gap:8px;margin:0 2px 8px}",
			".dla-wrap.dla-rail{flex-direction:column;align-items:center;gap:6px;margin:0 0 8px;flex:none}",
			".dla-btn{box-sizing:border-box;border:1px solid var(--dsw-alias-border-l3,rgba(127,127,127,.32));border-radius:var(--dsw-radius-md,10px);",
			"background:var(--dsw-alias-button-elevated-fill,rgba(127,127,127,.08));color:var(--dsw-alias-label-primary,inherit);cursor:pointer;font:inherit;",
			"font-size:14px;font-weight:500;line-height:22px;display:flex;align-items:center;justify-content:center;gap:6px;",
			"height:38px;padding:8px 12px;overflow:hidden;position:relative;min-width:0;flex:1 1 0}",
			".dla-btn:hover{background:var(--dsw-alias-button-floating-hover,rgba(127,127,127,.16))}",
			".dla-btn:disabled{opacity:.5;cursor:not-allowed}",
			".dla-btn>svg{flex:none}",
			".dla-btn .dla-label{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
			".dla-btn.dla-danger{color:var(--dsw-alias-label-error,#e5484d);border-color:var(--dsw-alias-state-error-primary,#e5484d);background:var(--dsw-alias-state-error-tertiary,rgba(229,72,77,.10))}",
			".dla-btn.dla-danger:hover{background:var(--dsw-alias-state-error-secondary,rgba(229,72,77,.18))}",
			".dla-rail .dla-btn{flex:none;width:36px;height:36px;padding:0;gap:0;background:transparent;border-color:transparent;border-radius:var(--dsw-radius-md,10px)}",
			".dla-rail .dla-btn:hover{background:var(--dsw-alias-interactive-bg-hover)}",
			".dla-rail .dla-btn.dla-danger{border-color:transparent}",
			".dla-rail .dla-btn .dla-label{max-width:0;overflow:hidden}"
		].join("");

		function ensureStyle() {
			if (document.getElementById(STYLE_ID)) return;
			var el = document.createElement("style");
			el.id = STYLE_ID;
			el.textContent = CSS;
			document.head.appendChild(el);
		}

		function PowerIcon() {
			return jsxs("svg", {
				viewBox: "0 0 16 16",
				width: ICON_PX,
				height: ICON_PX,
				fill: "none",
				stroke: "currentColor",
				strokeWidth: 1.4,
				strokeLinecap: "round",
				"aria-hidden": "true",
				children: [
					jsx("path", { d: "M8 2.6v5" }),
					jsx("path", { d: "M5.4 4.4a4.4 4.4 0 1 0 5.2 0" })
				]
			});
		}

		function CloseAction(props) {
			var wide = props.wide !== false;
			var state = React.useState({ busy: false, failed: false, detail: "" });
			var cur = state[0];
			var set = state[1];

			function onClick() {
				if (cur.busy) return;
				set({ busy: true, failed: false, detail: "" });
				fetch(CLOSE_URL, {
					method: "POST",
					headers: { "content-type": "application/json" },
					body: "{}"
				})
					.then(function (res) {
						return res.text().then(function (text) {
							return { ok: res.ok, text: text };
						});
					})
					.then(function (r) {
						if (r.ok) {
							set({ busy: true, failed: false, detail: "已请求关闭，窗口即将断开" });
						} else {
							set({ busy: false, failed: true, detail: String(r.text).slice(0, 180) });
						}
					})
					.catch(function (error) {
						set({ busy: false, failed: true, detail: String(error) });
					});
			}

			var label = cur.busy ? "正在关闭…" : cur.failed ? "关闭失败" : "关闭DSH";
			return jsxs("div", {
				className: wide ? "dla-wrap dla-wide" : "dla-wrap dla-rail",
				children: [
					jsxs("button", {
						type: "button",
						className: "dla-btn dla-danger",
						title: cur.detail || "关闭 DeepSeek Harness 实例（单击立即关闭）",
						"aria-label": "关闭DSH",
						disabled: cur.busy,
						onClick: onClick,
						children: [
							jsx(PowerIcon, {}),
							jsx("span", { className: "dla-label", children: label })
						]
					})
				]
			});
		}

		function apply(ctx) {
			ensureStyle();
			ctx.slots.inject("sidebar.footer.action", function () {
				return ctx.slots.register(
					{ name: "sidebar.footer.action", id: "sandbox-legacy-acl-030", order: 30 },
					CloseAction
				);
			});
		}

		exports.apply = apply;
		exports.inject = ["slots"];
		exports.CloseAction = CloseAction;
		return module.exports;
	}
});
