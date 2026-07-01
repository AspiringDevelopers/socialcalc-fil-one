define(["activity/ipfs-meshkit"], function (ipfsMeshkit) {

	"use strict";

	var panel = null;
	var statusEl = null;
	var shareInput = null;
	var cidInput = null;
	var linkInput = null;
	var activityLinkInput = null;
	var onLoadCallback = null;

	function makeActivityLink(ipnsName) {
		return ipfsMeshkit.makeActivityLink(
			ipnsName,
			window.location.origin || "",
			window.location.pathname
		);
	}

	function wireInputFocus(input) {
		if (!input) {
			return;
		}
		input.addEventListener("focus", function () {
			if (typeof SocialCalc !== "undefined" && SocialCalc.CmdGotFocus) {
				SocialCalc.CmdGotFocus(input);
			}
		});
		input.addEventListener("blur", function () {
			if (typeof SocialCalc !== "undefined" && SocialCalc.KeyboardFocus) {
				SocialCalc.KeyboardFocus();
			}
		});
		input.addEventListener("mousedown", function (event) {
			event.stopPropagation();
		});
		input.addEventListener("click", function (event) {
			event.stopPropagation();
		});
	}

	function releaseKeyboard() {
		if (typeof SocialCalc !== "undefined" && SocialCalc.KeyboardFocus) {
			SocialCalc.KeyboardFocus();
		}
	}

	function ensurePanel() {
		if (panel && document.getElementById("ipfs-share-fetch")) {
			return panel;
		}
		if (panel) {
			panel.remove();
			panel = null;
			statusEl = null;
			shareInput = null;
			cidInput = null;
			linkInput = null;
			activityLinkInput = null;
		}

		panel = document.createElement("div");
		panel.id = "ipfs-share-panel";
		panel.style.display = "none";

		panel.innerHTML =
			'<div class="ipfs-share-backdrop"></div>' +
			'<div class="ipfs-share-dialog">' +
			' <h3>Share via IPFS (Meshkit + IPNS)</h3>' +
			' <p class="ipfs-share-hint">Stable <strong>IPNS</strong> link stays the same when you re-publish updates. Default node: <code>127.0.0.1:5001</code></p>' +
			' <p id="ipfs-share-status" class="ipfs-share-status">Checking node…</p>' +
			' <label>IPNS name or link (paste to fetch latest)</label>' +
			' <input id="ipfs-share-ipns" type="text" placeholder="k51… or http://127.0.0.1:8080/ipns/…">' +
			' <label>Stable IPNS link</label>' +
			' <input id="ipfs-share-link" type="text" readonly placeholder="http://127.0.0.1:8080/ipns/...">' +
			' <label>Latest CID (readonly)</label>' +
			' <input id="ipfs-share-cid" type="text" readonly placeholder="bafy…">' +
			' <label>Sugarizer activity link</label>' +
			' <input id="ipfs-share-activity-link" type="text" readonly placeholder=".../SocialCalc.activity/index.html?ipns=...">' +
			' <div class="ipfs-share-actions">' +
			'  <button type="button" id="ipfs-share-publish">Publish / Update</button>' +
			'  <button type="button" id="ipfs-share-fetch">Fetch latest</button>' +
			'  <button type="button" id="ipfs-share-copy">Copy link</button>' +
			'  <button type="button" id="ipfs-share-close">Close</button>' +
			' </div>' +
			'</div>';

		document.body.appendChild(panel);

		statusEl = document.getElementById("ipfs-share-status");
		shareInput = document.getElementById("ipfs-share-ipns");
		linkInput = document.getElementById("ipfs-share-link");
		cidInput = document.getElementById("ipfs-share-cid");
		activityLinkInput = document.getElementById("ipfs-share-activity-link");

		panel.querySelector(".ipfs-share-backdrop").addEventListener("click", hide);
		document.getElementById("ipfs-share-close").addEventListener("click", hide);
		document.getElementById("ipfs-share-publish").addEventListener("click", onPublishClick);
		document.getElementById("ipfs-share-copy").addEventListener("click", onCopyClick);
		document.getElementById("ipfs-share-fetch").addEventListener("click", onFetchClick);

		shareInput.readOnly = false;
		shareInput.removeAttribute("readonly");
		wireInputFocus(shareInput);

		shareInput.addEventListener("keydown", function (event) {
			event.stopPropagation();
			if (event.key === "Enter") {
				onFetchClick();
			}
		});

		panel.querySelector(".ipfs-share-dialog").addEventListener("mousedown", function (event) {
			event.stopPropagation();
		});

		return panel;
	}

	function setStatus(message, isError) {
		if (!statusEl) {
			return;
		}
		statusEl.textContent = message;
		statusEl.className = "ipfs-share-status" + (isError ? " ipfs-share-error" : "");
	}

	function fillPublishedFields(result) {
		shareInput.value = result.ipnsName;
		linkInput.value = ipfsMeshkit.makeShareLink(result.ipnsName);
		cidInput.value = result.cid;
		activityLinkInput.value = makeActivityLink(result.ipnsName);
	}

	function show(getSaveText, loadSpreadsheet, existingShare) {
		ensurePanel();
		onLoadCallback = loadSpreadsheet;
		panel._getSaveText = getSaveText;
		panel.style.display = "block";

		var ipnsName = "";
		var latestCid = "";
		if (existingShare) {
			if (typeof existingShare === "string") {
				ipnsName = ipfsMeshkit.parseIpns(existingShare) || existingShare;
			} else {
				ipnsName = existingShare.ipnsName || "";
				latestCid = existingShare.cid || "";
			}
		}
		if (!ipnsName) {
			ipnsName = ipfsMeshkit.getStoredIpnsName();
		}

		shareInput.value = ipnsName;
		linkInput.value = ipnsName ? ipfsMeshkit.makeShareLink(ipnsName) : "";
		cidInput.value = latestCid;
		activityLinkInput.value = ipnsName ? makeActivityLink(ipnsName) : "";

		setTimeout(function () {
			shareInput.focus();
			if (typeof SocialCalc !== "undefined" && SocialCalc.CmdGotFocus) {
				SocialCalc.CmdGotFocus(shareInput);
			}
		}, 0);

		ipfsMeshkit.checkDaemon(function (err, info) {
			if (err) {
				setStatus("Meshkit: Kubo not reachable. Start IPFS Meshkit / Kubo daemon first.", true);
				return;
			}
			var nodes = info.activeNodes || [info.ID];
			setStatus("Meshkit connected (" + nodes.length + " node(s)): " + nodes.join(", "), false);
		});
	}

	function hide() {
		if (panel) {
			panel.style.display = "none";
		}
		releaseKeyboard();
	}

	function onPublishClick() {
		var getSaveText = panel._getSaveText;
		if (!getSaveText) {
			return;
		}
		var text = getSaveText();
		if (!text) {
			setStatus("Nothing to publish (empty spreadsheet).", true);
			return;
		}
		setStatus("Publishing to IPNS (upload + pin + publish)…", false);
		var options = {};
		var storedKey = ipfsMeshkit.getStoredIpnsKey();
		if (storedKey) {
			options.key = storedKey;
		}
		ipfsMeshkit.publishSpreadsheet(text, options, function (err, result) {
			if (err) {
				setStatus("Publish failed: " + err.message, true);
				return;
			}
			fillPublishedFields(result);
			setStatus("Published to IPNS. Re-publish after edits — link stays the same.", false);
			if (panel.onPublished) {
				panel.onPublished(result);
			}
		});
	}

	function onCopyClick() {
		var value = activityLinkInput.value || linkInput.value || shareInput.value;
		if (!value) {
			setStatus("Nothing to copy yet. Publish first.", true);
			return;
		}
		if (navigator.clipboard && navigator.clipboard.writeText) {
			navigator.clipboard.writeText(value).then(function () {
				setStatus("Copied to clipboard.", false);
			}).catch(function () {
				linkInput.select();
				document.execCommand("copy");
				setStatus("Copied to clipboard.", false);
			});
		} else {
			linkInput.select();
			document.execCommand("copy");
			setStatus("Copied to clipboard.", false);
		}
	}

	function onFetchClick() {
		var raw = (shareInput.value || linkInput.value || activityLinkInput.value || "").trim();
		var target = ipfsMeshkit.parseShareTarget(raw);
		if (!target) {
			setStatus("Enter an IPNS name, link, or legacy CID to fetch.", true);
			return;
		}
		if (target.type === "ipns") {
			shareInput.value = target.value;
		}
		setStatus("Fetching latest from IPFS via Meshkit…", false);
		ipfsMeshkit.fetchSpreadsheet(raw, { latest: true }, function (err, text) {
			if (err) {
				setStatus("Fetch failed: " + err.message, true);
				return;
			}
			if (onLoadCallback) {
				onLoadCallback(text);
			}
			if (target.type === "ipns") {
				linkInput.value = ipfsMeshkit.makeShareLink(target.value);
				activityLinkInput.value = makeActivityLink(target.value);
			}
			setStatus("Spreadsheet fetched from IPFS.", false);
			if (panel.onLoaded) {
				panel.onLoaded({
					ipnsName: target.type === "ipns" ? target.value : "",
					cid: target.type === "cid" ? target.value : cidInput.value
				});
			}
		});
	}

	function loadShareSilently(shareTarget, loadSpreadsheet, callback, options) {
		ipfsMeshkit.fetchSpreadsheet(shareTarget, options || {}, function (err, text) {
			if (err) {
				if (callback) {
					callback(err);
				}
				return;
			}
			loadSpreadsheet(text);
			if (callback) {
				var target = ipfsMeshkit.parseShareTarget(shareTarget);
				callback(null, {
					ipnsName: target && target.type === "ipns" ? target.value : "",
					cid: target && target.type === "cid" ? target.value : ""
				});
			}
		});
	}

	return {
		show: show,
		hide: hide,
		loadShareSilently: loadShareSilently,
		loadCidSilently: loadShareSilently,
		setOnPublished: function (fn) {
			ensurePanel();
			panel.onPublished = fn;
		},
		setOnLoaded: function (fn) {
			ensurePanel();
			panel.onLoaded = fn;
		}
	};
});
