define(["meshkit/meshkit"], function (meshkitCore) {

	"use strict";

	var Meshkit = meshkitCore.Meshkit;
	var DEFAULT_NODES = ["http://127.0.0.1:5001"];
	var DEFAULT_GATEWAY = "http://127.0.0.1:8080";
	var meshkitInstance = null;
	var textEncoder = typeof TextEncoder !== "undefined" ? new TextEncoder() : null;
	var textDecoder = typeof TextDecoder !== "undefined" ? new TextDecoder("utf-8") : null;

	function encodeText(text) {
		if (textEncoder) {
			return textEncoder.encode(text);
		}
		var bytes = [];
		for (var i = 0; i < text.length; i++) {
			var c = text.charCodeAt(i);
			if (c < 128) {
				bytes.push(c);
			} else if (c < 2048) {
				bytes.push((c >> 6) | 192, (c & 63) | 128);
			} else {
				bytes.push((c >> 12) | 224, ((c >> 6) & 63) | 128, (c & 63) | 128);
			}
		}
		return new Uint8Array(bytes);
	}

	function decodeText(bytes) {
		if (textDecoder) {
			return textDecoder.decode(bytes);
		}
		var result = "";
		for (var i = 0; i < bytes.length; i++) {
			result += String.fromCharCode(bytes[i]);
		}
		return result;
	}

	function getGatewayUrl() {
		try {
			return localStorage.getItem("socialcalc_meshkit_gateway")
				|| localStorage.getItem("socialcalc_ipfs_gateway")
				|| DEFAULT_GATEWAY;
		} catch (e) {
			return DEFAULT_GATEWAY;
		}
	}

	function getNodeUrls() {
		try {
			var stored = localStorage.getItem("socialcalc_meshkit_nodes");
			if (stored) {
				var parsed = JSON.parse(stored);
				if (Array.isArray(parsed) && parsed.length > 0) {
					return parsed;
				}
			}
			var legacy = localStorage.getItem("socialcalc_ipfs_api");
			if (legacy) {
				return [legacy];
			}
		} catch (e) {
			// ignore invalid JSON
		}
		return DEFAULT_NODES.slice();
	}

	function resetMeshkit() {
		meshkitInstance = null;
	}

	function getMeshkit(callback) {
		if (meshkitInstance) {
			callback(null, meshkitInstance);
			return;
		}

		Meshkit.init({ nodes: getNodeUrls() }).then(function (instance) {
			meshkitInstance = instance;
			callback(null, instance);
		}).catch(function (err) {
			callback(err || new Error("Meshkit init failed"));
		});
	}

	function checkDaemon(callback) {
		getMeshkit(function (err, meshkit) {
			if (err) {
				callback(err);
				return;
			}
			var node = meshkit.activeNodes[0] || "ok";
			callback(null, { ID: node, activeNodes: meshkit.activeNodes.slice() });
		});
	}

	function publishSpreadsheet(text, callback) {
		getMeshkit(function (err, meshkit) {
			if (err) {
				callback(err);
				return;
			}
			meshkit.upload(encodeText(text)).then(function (cid) {
				return meshkit.pin(cid).then(function () { return cid; });
			}).then(function (cid) {
				callback(null, cid);
			}).catch(function (uploadErr) {
				callback(uploadErr);
			});
		});
	}

	function fetchViaGateway(cid, callback) {
		var gateway = getGatewayUrl().replace(/\/$/, "");
		var url = gateway + "/ipfs/" + encodeURIComponent(cid);
		fetch(url).then(function (response) {
			if (!response.ok) {
				throw new Error("Gateway fetch failed (" + response.status + ")");
			}
			return response.text();
		}).then(function (text) {
			callback(null, text);
		}).catch(function (err) {
			callback(err);
		});
	}

	function fetchSpreadsheet(cid, callback) {
		getMeshkit(function (err, meshkit) {
			if (err) {
				fetchViaGateway(cid, callback);
				return;
			}
			meshkit.retrieve(cid).then(function (bytes) {
				callback(null, decodeText(bytes));
			}).catch(function () {
				fetchViaGateway(cid, callback);
			});
		});
	}

	function makeShareLink(cid) {
		return getGatewayUrl().replace(/\/$/, "") + "/ipfs/" + cid;
	}

	return {
		getNodeUrls: getNodeUrls,
		getGatewayUrl: getGatewayUrl,
		resetMeshkit: resetMeshkit,
		checkDaemon: checkDaemon,
		publishSpreadsheet: publishSpreadsheet,
		fetchSpreadsheet: fetchSpreadsheet,
		makeShareLink: makeShareLink
	};
});
