/*
 * "Mein Tag" support:
 * - Persists the generated/selected timetable for the next visit.
 * - Keeps countdowns and the offline indicator up to date.
 */
(function () {
	'use strict';

	var COOKIE_NAME = 'additiver_stundenplan';
	var STORAGE_KEY = 'vvz_mein_stundenplan';

	function normalizeIds(value) {
		var result = [];
		var parts = String(value || '').split(/[\s,;]+/);
		for (var i = 0; i < parts.length; i++) {
			var part = parts[i].trim();
			if(!/^\d+$/.test(part)) {
				continue;
			}
			var id = parseInt(part, 10);
			if(id > 0 && result.indexOf(id) === -1) {
				result.push(id);
			}
		}
		return result;
	}

	function readCookie(name) {
		var cookies = document.cookie ? document.cookie.split(';') : [];
		for (var i = 0; i < cookies.length; i++) {
			var cookie = cookies[i].replace(/^\s+/, '');
			if(cookie.indexOf(name + '=') === 0) {
				try {
					return decodeURIComponent(cookie.substring(name.length + 1));
				} catch (e) {
					return cookie.substring(name.length + 1);
				}
			}
		}
		return '';
	}

	function writeCookie(name, value) {
		document.cookie = name + '=' + encodeURIComponent(value) +
			'; path=/; max-age=31536000; SameSite=Lax';
	}

	function saveIds(ids) {
		ids = normalizeIds(ids);
		if(!ids.length) {
			return;
		}
		var joined = ids.join(',');
		try {
			localStorage.setItem(STORAGE_KEY, joined);
		} catch (e) {
			/* Storage can be unavailable in private mode. */
		}
		writeCookie(COOKIE_NAME, joined);
	}

	function syncStoredIds() {
		var syncNodes = document.querySelectorAll('[data-mein-tag-ids]');
		for (var i = 0; i < syncNodes.length; i++) {
			saveIds(syncNodes[i].getAttribute('data-mein-tag-ids'));
		}
		if(!readCookie(COOKIE_NAME)) {
			try {
				var stored = localStorage.getItem(STORAGE_KEY);
				if(stored) {
					saveIds(stored);
				}
			} catch (e) {
				/* Ignore storage errors. */
			}
		}
	}

	function formatCountdown(diff) {
		if(diff <= 0) {
			return 'jetzt';
		}
		if(diff < 3600) {
			return 'in ' + Math.max(1, Math.ceil(diff / 60)) + ' Min.';
		}
		if(diff < 86400) {
			var hours = Math.floor(diff / 3600);
			var minutes = Math.floor((diff % 3600) / 60);
			return 'in ' + hours + ' Std.' + (minutes > 0 ? ' ' + minutes + ' Min.' : '');
		}
		var days = Math.floor(diff / 86400);
		var restHours = Math.floor((diff % 86400) / 3600);
		if(days === 1) {
			return 'in 1 Tag' + (restHours > 0 ? ' ' + restHours + ' Std.' : '');
		}
		return 'in ' + days + ' Tagen';
	}

	function remainingText(diff) {
		if(diff <= 0) {
			return 'beendet';
		}
		if(diff < 3600) {
			return 'läuft noch ' + Math.max(1, Math.ceil(diff / 60)) + ' Min.';
		}
		var hours = Math.floor(diff / 3600);
		var minutes = Math.floor((diff % 3600) / 60);
		return 'läuft noch ' + hours + ' Std.' + (minutes > 0 ? ' ' + minutes + ' Min.' : '');
	}

	function updateCountdowns() {
		var now = Math.floor(Date.now() / 1000);
		var events = document.querySelectorAll('.mein-tag-event');
		for (var i = 0; i < events.length; i++) {
			var node = events[i];
			if(node.getAttribute('data-all-day') === '1') {
				continue;
			}
			var start = parseInt(node.getAttribute('data-start-ts'), 10);
			var end = parseInt(node.getAttribute('data-end-ts'), 10);
			var countdown = node.querySelector('.mein-tag-countdown');
			if(!countdown || isNaN(start) || isNaN(end)) {
				continue;
			}
			if(now >= start && now < end) {
				countdown.textContent = remainingText(end - now);
				node.classList.add('mein-tag-running');
			} else if(now < start) {
				countdown.textContent = formatCountdown(start - now);
				node.classList.remove('mein-tag-running');
			} else {
				countdown.textContent = 'beendet';
				node.classList.remove('mein-tag-running');
			}
		}
	}

	function updateOfflineIndicator() {
		var offline = navigator.onLine === false;
		var indicators = document.querySelectorAll('.mein-tag-offline');
		for (var i = 0; i < indicators.length; i++) {
			indicators[i].hidden = !offline;
		}
	}

	function init() {
		syncStoredIds();
		updateCountdowns();
		updateOfflineIndicator();
		window.setInterval(updateCountdowns, 30000);
	}

	document.addEventListener('submit', function (event) {
		var form = event.target;
		if(!form || typeof form.querySelectorAll !== 'function') {
			return;
		}
		var checked = form.querySelectorAll('input[type="checkbox"][name="veranstaltung[]"]:checked');
		if(!checked.length) {
			return;
		}
		var ids = [];
		for (var i = 0; i < checked.length; i++) {
			ids.push(checked[i].value);
		}
		saveIds(ids);
	}, true);

	window.addEventListener('online', updateOfflineIndicator);
	window.addEventListener('offline', updateOfflineIndicator);

	if(document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', init);
	} else {
		init();
	}
})();
