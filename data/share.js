/*
 * Share panel: copy link and optional native share.
 * Works with all .share_panel elements rendered by vvz_share_panel_html().
 */
(function () {
	'use strict';

	function copyText(text) {
		if (navigator.clipboard && window.isSecureContext) {
			return navigator.clipboard.writeText(text);
		}
		return new Promise(function (resolve, reject) {
			var textarea = document.createElement('textarea');
			textarea.value = text;
			textarea.setAttribute('readonly', '');
			textarea.style.position = 'fixed';
			textarea.style.opacity = '0';
			document.body.appendChild(textarea);
			textarea.select();
			try {
				if (document.execCommand('copy')) {
					resolve();
				} else {
					reject(new Error('copy failed'));
				}
			} catch (error) {
				reject(error);
			}
			document.body.removeChild(textarea);
		});
	}

	function setStatus(panel, message) {
		var status = panel ? panel.querySelector('.share_copy_status') : null;
		if (status) {
			status.textContent = message;
		}
	}

	function revealNativeButtons() {
		if (!navigator.share) {
			return;
		}
		var buttons = document.querySelectorAll('.share_native_button');
		for (var i = 0; i < buttons.length; i++) {
			buttons[i].hidden = false;
		}
	}

	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', revealNativeButtons);
	} else {
		revealNativeButtons();
	}

	document.addEventListener('click', function (event) {
		var target = event.target;
		if (!target || typeof target.closest !== 'function') {
			return;
		}

		var copyButton = target.closest('.share_copy_button');
		if (copyButton) {
			event.preventDefault();
			var input = document.getElementById(copyButton.getAttribute('data-share-target'));
			if (!input) {
				return;
			}
			var panel = copyButton.closest('.share_panel');
			var originalText = copyButton.textContent;
			copyText(input.value).then(function () {
				copyButton.textContent = 'Kopiert!';
				setStatus(panel, 'Link wurde in die Zwischenablage kopiert.');
				input.focus();
				input.select();
				setTimeout(function () {
					copyButton.textContent = originalText;
				}, 1600);
			}).catch(function () {
				input.focus();
				input.select();
				setStatus(panel, 'Bitte den Link manuell kopieren (Strg+C / ⌘+C).');
			});
			return;
		}

		var nativeButton = target.closest('.share_native_button');
		if (nativeButton) {
			event.preventDefault();
			var url = nativeButton.getAttribute('data-share-url');
			if (navigator.share && url) {
				navigator.share({
					title: document.title,
					url: url
				}).catch(function () {
					/* User cancelled share dialog. */
				});
			}
		}
	});
})();
