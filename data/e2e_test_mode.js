(function () {
	if (window.VVZ_E2E) return;
	var state = { actions: [], fields: 0, clicked: 0 };
	window.__VVZ_E2E_ACTIONS = state.actions;
	function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }
	function describe(el) {
		if (!el) return 'unknown';
		var tag = (el.tagName || '').toLowerCase();
		var id = el.id ? '#' + el.id : '';
		var name = el.getAttribute && el.getAttribute('name') ? '[name="' + el.getAttribute('name') + '"]' : '';
		var text = (el.innerText || el.value || el.getAttribute && el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 60);
		return tag + id + name + (text ? ' "' + text + '"' : '');
	}
	function ensureStyle() {
		if (document.getElementById('vvz-e2e-style')) return;
		var st = document.createElement('style');
		st.id = 'vvz-e2e-style';
		st.textContent = '#vvz-e2e-cursor{position:fixed;z-index:2147483647;pointer-events:none;border:3px solid #ff2d55;background:rgba(255,45,85,.18);border-radius:5px;transition:all .10s ease;box-shadow:0 0 0 4px rgba(255,45,85,.25)}#vvz-e2e-cursor:after{content:attr(data-label);position:absolute;left:-3px;top:-22px;background:#ff2d55;color:#fff;font:bold 11px/1 monospace;padding:4px 6px;border-radius:3px;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,.3)}#vvz-e2e-activity{position:fixed;right:8px;bottom:8px;z-index:2147483647;max-width:420px;max-height:220px;overflow:auto;background:rgba(10,20,35,.94);color:#fff;font:12px/1.4 monospace;padding:8px 10px;border-radius:6px;box-shadow:0 2px 12px rgba(0,0,0,.35)}';
		(document.head || document.documentElement).appendChild(st);
		var cursor = document.createElement('div');
		cursor.id = 'vvz-e2e-cursor';
		cursor.style.display = 'none';
		document.documentElement.appendChild(cursor);
		var log = document.createElement('div');
		log.id = 'vvz-e2e-activity';
		log.textContent = 'VVZ E2E test mode';
		document.documentElement.appendChild(log);
	}
	function logAction(type, target, detail) {
		ensureStyle();
		var entry = { type: type, target: describe(target), detail: detail || '', path: location.pathname + location.search, time: Date.now() };
		state.actions.push(entry);
		if(type !== 'field') {
			try { console.info('[VVZ_E2E] ' + type + ': ' + entry.target + (detail ? ' => ' + detail : '')); } catch (e) {}
		}
		var log = document.getElementById('vvz-e2e-activity');
		if (log) {
			var line = document.createElement('div');
			line.textContent = type + ': ' + entry.target;
			log.appendChild(line);
			while (log.childNodes.length > 14) log.removeChild(log.firstChild);
			log.scrollTop = log.scrollHeight;
		}
		return entry;
	}
	function overlay(el, label, skipScroll) {
		ensureStyle();
		if (!el || !el.getBoundingClientRect) return;
		if (!skipScroll) {
			try { el.scrollIntoView({ block: 'center', inline: 'center' }); } catch (e) {}
		}
		var r = el.getBoundingClientRect();
		var cur = document.getElementById('vvz-e2e-cursor');
		if (cur) {
			cur.style.display = 'block';
			cur.style.left = Math.max(0, r.left - 2) + 'px';
			cur.style.top = Math.max(0, r.top - 2) + 'px';
			cur.style.width = Math.max(8, r.width + 4) + 'px';
			cur.style.height = Math.max(8, r.height + 4) + 'px';
			cur.setAttribute('data-label', label || '');
		}
	}
	function isVisible(el) {
		if (!el || !el.getBoundingClientRect) return false;
		var style = window.getComputedStyle(el);
		if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity || '1') === 0) return false;
		var r = el.getBoundingClientRect();
		return r.width > 0 && r.height > 0;
	}
	function find(selector) {
		if (!selector) return null;
		if (selector instanceof Element) return selector;
		var el = document.querySelector(selector);
		if (el) return el;
		return this.findByText(selector);
	}
	function findByText(text, selector) {
		var s = selector || 'a,button,input,label,select,textarea,h1,h2,h3,h4,summary,td,th,li,span,div';
		var exact = (text || '').trim().toLowerCase();
		var nodes = Array.prototype.slice.call(document.querySelectorAll(s));
		var best = null;
		var bestlen = 1e9;
		nodes.forEach(function (el) {
			if (!isVisible(el)) return;
			var t = (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') ? (el.value || el.getAttribute('placeholder') || el.getAttribute('aria-label') || '') : (el.innerText || el.textContent || '');
			t = t.trim().toLowerCase();
			if (!t) return;
			if (t === exact || t.indexOf(exact) !== -1) {
				if (t.length < bestlen) { best = el; bestlen = t.length; }
			}
		});
		return best;
	}

	function availableControls(limit) {
		var out = [];
		var nodes = document.querySelectorAll('input,select,textarea,button,a');
		for (var i = 0; i < nodes.length && out.length < (limit || 12); i++) {
			var el = nodes[i];
			if (!isVisible(el)) continue;
			var tag = el.tagName.toLowerCase();
			var name = el.getAttribute('name');
			var id = el.id;
			if (!name && !id && tag !== 'button' && tag !== 'a') continue;
			out.push(tag + (id ? '#' + id : '') + (name ? '[name="' + name + '"]' : ''));
		}
		return out.join(', ') || '(keine sichtbaren Felder)';
	}
	function notFoundError(method, target) {
		return new Error('VVZ_E2E.' + method + ': not found: ' + (target && target.tagName ? describe(target) : target) + ' | URL: ' + location.href + ' | Titel: ' + document.title + ' | sichtbare Felder: ' + availableControls(15));
	}
	var api = {
		version: '1.0',
		actions: state.actions,
		find: find,
		findByText: findByText,
		overlay: overlay,
		isVisible: isVisible,
		click: function (target) {
			var el = find.call(api, target);
			if (!el) throw notFoundError('click', target);
			overlay(el, 'click');
			logAction('click', el);
			el.focus && el.focus();
			el.click();
			return true;
		},
		clickAt: function (target) {
			var el = find.call(api, target);
			if (!el) throw notFoundError('clickAt', target);
			var r = el.getBoundingClientRect();
			overlay(el, 'clickAt');
			logAction('clickAt', el);
			window.__VVZ_E2E_LAST_CLICK = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
			el.click();
			return true;
		},
		fill: function (target, value) {
			var el = find.call(api, target);
			if (!el) throw notFoundError('fill', target);
			overlay(el, 'fill');
			el.focus && el.focus();
			if (el.tagName === 'SELECT') {
				el.value = value;
			} else {
				el.value = value == null ? '' : String(value);
			}
			el.dispatchEvent(new Event('input', { bubbles: true }));
			el.dispatchEvent(new Event('change', { bubbles: true }));
			logAction('fill', el, String(value));
			return true;
		},
		select: function (target, value) {
			var el = find.call(api, target);
			if (!el) throw notFoundError('select', target);
			overlay(el, 'select');
			el.focus && el.focus();
			if (value !== undefined && value !== null) {
				var opts = Array.prototype.slice.call(el.options || []);
				var match = opts.find(function (o) { return o.value == value || (o.text || '').trim() === String(value); });
				if (match) el.value = match.value;
			}
			el.dispatchEvent(new Event('input', { bubbles: true }));
			el.dispatchEvent(new Event('change', { bubbles: true }));
			logAction('select', el, String(el.value));
			return true;
		},
		check: function (target, checked) {
			var el = find.call(api, target);
			if (!el) throw notFoundError('check', target);
			overlay(el, 'check');
			el.focus && el.focus();
			if (!!el.checked !== !!checked) el.click();
			logAction('check', el, checked ? 'true' : 'false');
			return true;
		},
		search: function (text) {
			var input = document.querySelector('#filter_vltitel, input[name="vltitel"], input[type="search"], input[name="term"]');
			if (!input) throw notFoundError('search', '#filter_vltitel/input[name=vltitel]/input[type=search]/input[name=term]');
			return api.fill(input, text);
		},
		exerciseControls: async function (options) {
			ensureStyle();
			options = options || {};
			function triggersNavigation(el) {
				if (options.allowAutoNavigate) return false;
				var attrs = ['onchange', 'onclick', 'oninput'];
				for (var i = 0; i < attrs.length; i++) {
					var code = el.getAttribute(attrs[i]) || '';
					if (/submit\s*\(|(?:window\.|document\.)?location(?:\.[A-Za-z_$][\w$]*)?\s*=|location\.(?:assign|replace)\s*\(|window\.open\s*\(/i.test(code)) return true;
				}
				if (el.form && /(?:^|\s)(?:form_autosubmit|autosubmit)(?:\s|$)/.test(el.form.className || '')) return true;
				return false;
			}
			var allControls = Array.prototype.slice.call(document.querySelectorAll('input,textarea,select,button')).filter(function (el) {
				if (!isVisible(el) || el.disabled) return false;
				var type = (el.getAttribute('type') || '').toLowerCase();
				if (options.skipCheckboxes && type === 'checkbox') return false;
				if (triggersNavigation(el)) return false;
				return type !== 'hidden' && type !== 'submit' && type !== 'reset' && type !== 'button' && type !== 'file';
			});
			var groups = {};
			allControls.forEach(function (el, idx) {
				var tag = el.tagName.toLowerCase();
				var type = (el.getAttribute('type') || '').toLowerCase();
				var namePat = (el.getAttribute('name') || '').replace(/\d+/g, '#').replace(/\[[^\]]*\]/g, '[]');
				var key = tag + '|' + type + '|' + namePat;
				if (!groups[key]) groups[key] = [];
				groups[key].push({ el: el, idx: idx });
			});
			var sampled = [];
			Object.keys(groups).forEach(function (key) {
				var arr = groups[key];
				if (arr.length <= 3) { sampled = sampled.concat(arr); return; }
				var picks = [arr[0], arr[Math.floor(arr.length / 2)], arr[arr.length - 1]];
				sampled = sampled.concat(picks);
			});
			sampled.sort(function (a, b) { return a.idx - b.idx; });
			var total = 0;
			var clicked = 0;
			var filled = 0;
			var skipped = allControls.length - sampled.length;
			var baseDelay = Number(window.__VVZ_E2E_STEP_DELAY || 0);
			var delay = baseDelay > 0 ? Math.min(baseDelay, Math.floor(8000 / Math.max(1, sampled.length))) : 0;
			function sampleValue(el, tag, type) {
				var name = (el.getAttribute('name') || '').toLowerCase();
				if (name.indexOf('email') !== -1 || type === 'email') return 'e2e-test@example.org';
				if (name.indexOf('pass') !== -1 || type === 'password') return 'E2Epass123!';
				if (type === 'number' || type === 'range') return '42';
				if (type === 'date') return '2099-12-31';
				if (type === 'time') return '12:00';
				if (type === 'datetime-local') return '2099-12-31T12:00';
				if (type === 'month') return '2099-12';
				if (type === 'week') return '2099-W01';
				if (type === 'url' || name.indexOf('url') !== -1) return 'https://example.org/e2e';
				if (type === 'search') return 'E2E Suche';
				if (tag === 'textarea') return 'E2E Testtext ' + (name || 'feld');
				if (/(datum|termin|date)/.test(name)) return '2099-12-31';
				if (/(nummer|_nr$|count|order|stunde|woche|semester|jahr)/.test(name)) return '42';
				return 'E2E ' + (name || 'Test');
			}
			for (var idx = 0; idx < sampled.length; idx++) {
				var el = sampled[idx].el;
				var tag = el.tagName.toLowerCase();
				var type = (el.getAttribute('type') || '').toLowerCase();
				total++;
				overlay(el, 'field ' + total + '/' + sampled.length);
				if (el.focus) el.focus();
				if (type === 'checkbox' || type === 'radio') {
					if (type === 'radio') {
						try { el.click(); } catch (e) {}
					} else if (!!el.checked !== !el.defaultChecked) {
						try { el.click(); } catch (e) {}
					}
					logAction('check', el, el.checked ? 'true' : 'false');
					clicked++;
				} else if (tag === 'select') {
					var opts = Array.prototype.slice.call(el.options || []).filter(function (o) { return !o.disabled; });
					var pick = opts.find(function (o) { return o.value && o.value !== el.value; }) || opts[0];
					if (pick) {
						try { el.value = pick.value; } catch (e) {}
						el.dispatchEvent(new Event('input', { bubbles: true }));
						el.dispatchEvent(new Event('change', { bubbles: true }));
						logAction('fill', el, String(el.value));
						filled++;
					}
					clicked++;
				} else if (tag === 'textarea' || ['text', 'search', 'email', 'password', 'number', 'url', 'tel', 'date', 'time', 'datetime-local', 'month', 'week', 'range'].indexOf(type) !== -1) {
					var val = sampleValue(el, tag, type);
					try { el.value = val; } catch (e) {}
					el.dispatchEvent(new Event('input', { bubbles: true }));
					el.dispatchEvent(new Event('change', { bubbles: true }));
					logAction('fill', el, val);
					filled++;
					clicked++;
				} else {
					logAction('field', el, type || tag);
					clicked++;
				}
				if (delay > 0) await new Promise(function (resolve) { setTimeout(resolve, delay); });
				else await Promise.resolve();
			}
			state.fields += total;
			state.clicked += clicked;
			try {
				console.info('[VVZ_E2E] fields exercised: ' + total + ' (smart sampled from ' + allControls.length + ' controls, ' + skipped + ' gleiche Typen übersprungen)');
			} catch (e) {}
			return { fields: total, clicked: clicked, filled: filled, actions: state.actions.length, totalControls: allControls.length, skipped: skipped };
		},
		snapshot: function () {
			return { fields: state.fields, clicked: state.clicked, actions: state.actions.slice() };
		}
	};
	window.VVZ_E2E = api;
	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ensureStyle); else ensureStyle();

	function revealHeadedField(el) {
		if (!window.__VVZ_E2E_HEADED || !el) return;
		var tag = (el.tagName || '').toLowerCase();
		if (tag !== 'input' && tag !== 'textarea' && tag !== 'select') return;
		var type = (el.getAttribute('type') || '').toLowerCase();
		if (type === 'hidden' || type === 'submit' || type === 'button' || type === 'reset') return;
		if (!isVisible(el)) return;
		var name = el.getAttribute('name') || el.getAttribute('id') || tag;
		var value = tag === 'select' ? (el.value || '') : (el.value || '');
		if (value.length > 32) value = value.slice(0, 32) + '…';
		var label = tag === 'select' ? ('Auswahl: ' + name + ' = ' + value) : (tag === 'textarea' ? ('Text: ' + name) : ('Eingabe: ' + name + (value ? ' = ' + value : '')));
		if (label.length > 80) label = label.slice(0, 80) + '…';
		overlay(el, label, true);
	}
	document.addEventListener('focusin', function (e) { revealHeadedField(e.target); }, true);
	document.addEventListener('input', function (e) { revealHeadedField(e.target); }, true);
})();
