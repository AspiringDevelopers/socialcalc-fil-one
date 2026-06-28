define(function () {

	"use strict";

	var DEFAULT_API = "http://127.0.0.1:5001";
	var DEFAULT_GATEWAY = "http://127.0.0.1:8080";

	function getApiUrl() {
		try {
			return localStorage.getItem("socialcalc_ipfs_api") || DEFAULT_API;
		} catch (e) {
			return DEFAULT_API;
		}
	}

	function getGatewayUrl() {
		try {
			return localStorage.getItem("socialcalc_ipfs_gateway") || DEFAULT_GATEWAY;
		} catch (e) {
			return DEFAULT_GATEWAY;
		}
	}

	function kuboRequest(path, options) {
		var apiUrl = getApiUrl();
		var url = apiUrl.replace(/\/$/, "") + path;
		options = options || {};
		options.method = options.method || "POST";
		return fetch(url, options).then(function (response) {
			if (!response.ok) {
				return response.text().then(function (text) {
					throw new Error(text || ("Kubo API error " + response.status));
				});
			}
			return response;
		});
	}

	function checkDaemon(callback) {
		kuboRequest("/api/v0/id", { method: "POST" })
			.then(function (response) { return response.json(); })
			.then(function (info) { callback(null, info); })
			.catch(function (err) { callback(err || new Error("Kubo daemon not reachable")); });
	}

	function addText(text, callback) {
		var blob = new Blob([text], { type: "text/plain;charset=utf-8" });
		var form = new FormData();
		form.append("file", blob, "socialcalc-save.txt");

		kuboRequest("/api/v0/add?pin=true&cid-version=1", {
			method: "POST",
			body: form
		})
			.then(function (response) { return response.text(); })
			.then(function (body) {
				var lines = body.trim().split("\n");
				var lastLine = lines[lines.length - 1];
				var parsed = JSON.parse(lastLine);
				if (!parsed.Hash) {
					throw new Error("No CID returned from Kubo");
				}
				callback(null, parsed.Hash);
			})
			.catch(function (err) { callback(err); });
	}

	function catViaApi(cid, callback) {
		kuboRequest("/api/v0/cat?arg=" + encodeURIComponent(cid), { method: "POST" })
			.then(function (response) { return response.text(); })
			.then(function (text) { callback(null, text); })
			.catch(function (err) { callback(err); });
	}

	function catViaGateway(cid, callback) {
		var gateway = getGatewayUrl().replace(/\/$/, "");
		var url = gateway + "/ipfs/" + encodeURIComponent(cid);
		fetch(url)
			.then(function (response) {
				if (!response.ok) {
					throw new Error("Gateway fetch failed (" + response.status + ")");
				}
				return response.text();
			})
			.then(function (text) { callback(null, text); })
			.catch(function (err) { callback(err); });
	}

	function fetchSpreadsheet(cid, callback) {
		catViaApi(cid, function (err, text) {
			if (!err) {
				callback(null, text);
				return;
			}
			catViaGateway(cid, callback);
		});
	}

	function makeShareLink(cid) {
		return getGatewayUrl().replace(/\/$/, "") + "/ipfs/" + cid;
	}

	return {
		getApiUrl: getApiUrl,
		getGatewayUrl: getGatewayUrl,
		checkDaemon: checkDaemon,
		publishSpreadsheet: addText,
		fetchSpreadsheet: fetchSpreadsheet,
		makeShareLink: makeShareLink
	};
});
