define(["activity/ipfs-meshkit"], function (ipfsMeshkit) {

	"use strict";

	var panel = null;
	var statusEl = null;
	var cidInput = null;
	var linkInput = null;
	var activityLinkInput = null;
	var onLoadCallback = null;

	function makeActivityLink(cid) {
		var path = window.location.pathname;
		var origin = window.location.origin || "";
		return origin + path + "?cid=" + encodeURIComponent(cid);
	}

	function ensurePanel() {
		if (panel) {
			return panel;
		}

		panel = document.createElement("div");
		panel.id = "ipfs-share-panel";
		panel.style.display = "none";

		panel.innerHTML =
			'<div class="ipfs-share-backdrop"></div>' +
			'<div class="ipfs-share-dialog">' +
			' <h3>Share via IPFS (Meshkit)</h3>' +
			' <p class="ipfs-share-hint">Uses <strong>IPFS Meshkit</strong> SDK with local Kubo. Default node: <code>127.0.0.1:5001</code></p>' +
			' <p id="ipfs-share-status" class="ipfs-share-status">Checking node…</p>' +
			' <label>CID</label>' +
			' <input id="ipfs-share-cid" type="text" readonly placeholder="Publish to get a CID">' +
			' <label>Gateway link</label>' +
			' <input id="ipfs-share-link" type="text" readonly placeholder="http://127.0.0.1:8080/ipfs/...">' +
			' <label>Sugarizer activity link (opens SocialCalc with this sheet)</label>' +
			' <input id="ipfs-share-activity-link" type="text" readonly placeholder=".../SocialCalc.activity/index.html?cid=...">' +
			' <div class="ipfs-share-actions">' +
			'  <button type="button" id="ipfs-share-publish">Publish sheet</button>' +
			'  <button type="button" id="ipfs-share-copy">Copy link</button>' +
			'  <button type="button" id="ipfs-share-load">Load CID</button>' +
			'  <button type="button" id="ipfs-share-close">Close</button>' +
			' </div>' +
			'</div>';

		document.body.appendChild(panel);

		statusEl = document.getElementById("ipfs-share-status");
		cidInput = document.getElementById("ipfs-share-cid");
		linkInput = document.getElementById("ipfs-share-link");
		activityLinkInput = document.getElementById("ipfs-share-activity-link");

		panel.querySelector(".ipfs-share-backdrop").addEventListener("click", hide);
		document.getElementById("ipfs-share-close").addEventListener("click", hide);
		document.getElementById("ipfs-share-publish").addEventListener("click", onPublishClick);
		document.getElementById("ipfs-share-copy").addEventListener("click", onCopyClick);
		document.getElementById("ipfs-share-load").addEventListener("click", onLoadClick);

		cidInput.addEventListener("input", function () {
			cidInput.removeAttribute("readonly");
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

	function show(getSaveText, loadSpreadsheet, existingCid) {
		ensurePanel();
		onLoadCallback = loadSpreadsheet;
		panel._getSaveText = getSaveText;
		panel.style.display = "block";
		cidInput.value = existingCid || "";
		linkInput.value = existingCid ? ipfsMeshkit.makeShareLink(existingCid) : "";
		activityLinkInput.value = existingCid ? makeActivityLink(existingCid) : "";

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
		setStatus("Publishing via Meshkit (upload + pin)…", false);
		ipfsMeshkit.publishSpreadsheet(text, function (err, cid) {
			if (err) {
				setStatus("Publish failed: " + err.message, true);
				return;
			}
			cidInput.value = cid;
			linkInput.value = ipfsMeshkit.makeShareLink(cid);
			activityLinkInput.value = makeActivityLink(cid);
			setStatus("Published on IPFS. Share the link or CID with others on the mesh.", false);
			if (panel.onPublished) {
				panel.onPublished(cid);
			}
		});
	}

	function onCopyClick() {
		var value = activityLinkInput.value || linkInput.value || cidInput.value;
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

	function onLoadClick() {
		var cid = (cidInput.value || "").trim();
		if (!cid) {
			setStatus("Enter a CID to load.", true);
			return;
		}
		setStatus("Loading from IPFS via Meshkit…", false);
		ipfsMeshkit.fetchSpreadsheet(cid, function (err, text) {
			if (err) {
				setStatus("Load failed: " + err.message, true);
				return;
			}
			if (onLoadCallback) {
				onLoadCallback(text);
			}
			linkInput.value = ipfsMeshkit.makeShareLink(cid);
			activityLinkInput.value = makeActivityLink(cid);
			setStatus("Spreadsheet loaded from IPFS.", false);
			if (panel.onLoaded) {
				panel.onLoaded(cid);
			}
		});
	}

	function loadCidSilently(cid, loadSpreadsheet, callback) {
		ipfsMeshkit.fetchSpreadsheet(cid, function (err, text) {
			if (err) {
				if (callback) {
					callback(err);
				}
				return;
			}
			loadSpreadsheet(text);
			if (callback) {
				callback(null, cid);
			}
		});
	}

	return {
		show: show,
		hide: hide,
		loadCidSilently: loadCidSilently,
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
