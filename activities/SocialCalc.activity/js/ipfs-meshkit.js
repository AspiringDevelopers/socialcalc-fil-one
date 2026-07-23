define(["meshkit/meshkit"], function (meshkitCore) {

	"use strict";

	var Meshkit = meshkitCore.Meshkit;
	var IPNS_TTL_FAST = meshkitCore.IPNS_TTL_FAST;
	var DEFAULT_NODES = ["http://127.0.0.1:5001"];
	var DEFAULT_GATEWAY = "http://127.0.0.1:8080";
	var STORAGE_KEY = "socialcalc_ipns_key";
	var STORAGE_NAME = "socialcalc_ipns_name";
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

	function randomId() {
		if (typeof crypto !== "undefined" && crypto.randomUUID) {
			return crypto.randomUUID().replace(/-/g, "").slice(0, 12);
		}
		return String(Date.now()) + String(Math.floor(Math.random() * 100000));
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

	function getStoredIpnsKey() {
		try {
			return localStorage.getItem(STORAGE_KEY) || "";
		} catch (e) {
			return "";
		}
	}

	function setStoredIpns(key, name) {
		try {
			if (key) {
				localStorage.setItem(STORAGE_KEY, key);
			}
			if (name) {
				localStorage.setItem(STORAGE_NAME, name);
			}
		} catch (e) {
			// ignore quota errors
		}
	}

	function getStoredIpnsName() {
		try {
			return localStorage.getItem(STORAGE_NAME) || "";
		} catch (e) {
			return "";
		}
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

	function ensureIpnsKey(meshkit, keyLabel) {
		return meshkit.generateKey(keyLabel).catch(function () {
			return meshkit.listKeys().then(function (keys) {
				var found = keys.filter(function (k) { return k.name === keyLabel; })[0];
				if (found) {
					return found;
				}
				throw new Error("Could not create or find IPNS key: " + keyLabel);
			});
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

	function publishSpreadsheet(text, options, callback) {
		if (typeof options === "function") {
			callback = options;
			options = {};
		}
		options = options || {};

		getMeshkit(function (err, meshkit) {
			if (err) {
				callback(err);
				return;
			}

			var keyLabel = options.key || getStoredIpnsKey() || ("socialcalc-" + (options.sheetId || randomId()));

			ensureIpnsKey(meshkit, keyLabel).then(function () {
				return meshkit.upload(encodeText(text));
			}).then(function (cid) {
				return meshkit.pin(cid).then(function () { return cid; });
			}).then(function (cid) {
				return meshkit.publishName(cid, {
					key: keyLabel,
					ttl: IPNS_TTL_FAST
				}).then(function (result) {
					return { ipnsName: result.name, cid: cid, key: keyLabel };
				});
			}).then(function (result) {
				setStoredIpns(result.key, result.ipnsName);
				callback(null, result);
			}).catch(function (publishErr) {
				callback(publishErr);
			});
		});
	}

	function fetchViaGatewayIpfs(cid, callback) {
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

	function fetchViaGatewayIpns(name, callback) {
		var gateway = getGatewayUrl().replace(/\/$/, "");
		var url = gateway + "/ipns/" + encodeURIComponent(name);
		fetch(url).then(function (response) {
			if (!response.ok) {
				throw new Error("Gateway IPNS fetch failed (" + response.status + ")");
			}
			return response.text();
		}).then(function (text) {
			callback(null, text);
		}).catch(function (err) {
			callback(err);
		});
	}

	function raceFetch(callbacks, done) {
		var settled = false;
		var pending = callbacks.length;
		var errors = [];

		if (!pending) {
			done(new Error("No fetch methods available"));
			return;
		}

		callbacks.forEach(function (run) {
			run(function (err, text) {
				if (settled) {
					return;
				}
				if (!err && text != null) {
					settled = true;
					done(null, text);
					return;
				}
				if (err) {
					errors.push(err);
				}
				pending -= 1;
				if (pending === 0 && !settled) {
					done(errors[0] || new Error("Fetch failed"));
				}
			});
		});
	}

	function fetchByCid(cid, callback) {
		getMeshkit(function (err, meshkit) {
			if (err) {
				fetchViaGatewayIpfs(cid, callback);
				return;
			}
			meshkit.retrieve(cid).then(function (bytes) {
				callback(null, decodeText(bytes));
			}).catch(function (retrieveErr) {
				fetchViaGatewayIpfs(cid, function (gatewayErr, text) {
					callback(gatewayErr ? (retrieveErr || gatewayErr) : null, text);
				});
			});
		});
	}

	function fetchByIpns(name, options, callback) {
		if (typeof options === "function") {
			callback = options;
			options = {};
		}
		options = options || {};
		var latest = !!options.latest;
		var resolveOpts = { nocache: latest };

		if (latest) {
			getMeshkit(function (err, meshkit) {
				if (err) {
					fetchViaGatewayIpns(name, callback);
					return;
				}
				meshkit.resolveAndRetrieve(name, resolveOpts).then(function (bytes) {
					callback(null, decodeText(bytes));
				}).catch(function (retrieveErr) {
					fetchViaGatewayIpns(name, function (gatewayErr, text) {
						callback(gatewayErr ? (retrieveErr || gatewayErr) : null, text);
					});
				});
			});
			return;
		}

		var runners = [
			function (next) {
				fetchViaGatewayIpns(name, next);
			}
		];

		if (options.hintCid) {
			runners.push(function (next) {
				fetchByCid(options.hintCid, next);
			});
		}

		runners.push(function (next) {
			getMeshkit(function (err, meshkit) {
				if (err) {
					next(err);
					return;
				}
				meshkit.resolveAndRetrieve(name, resolveOpts).then(function (bytes) {
					next(null, decodeText(bytes));
				}).catch(function (retrieveErr) {
					next(retrieveErr);
				});
			});
		});

		raceFetch(runners, callback);
	}

	function parseShareTarget(input) {
		var value = (input || "").trim();
		if (!value) {
			return null;
		}

		var match = /[?&]ipns=([^&#]+)/i.exec(value);
		if (match) {
			return { type: "ipns", value: decodeURIComponent(match[1].replace(/\+/g, " ")) };
		}

		match = /\/ipns\/([^/?#]+)/i.exec(value);
		if (match) {
			return { type: "ipns", value: match[1] };
		}

		match = /^ipns:\/\/([^/?#]+)/i.exec(value);
		if (match) {
			return { type: "ipns", value: match[1] };
		}

		match = /[?&]cid=([^&#]+)/i.exec(value);
		if (match) {
			return { type: "cid", value: decodeURIComponent(match[1].replace(/\+/g, " ")) };
		}

		match = /\/ipfs\/([^/?#]+)/i.exec(value);
		if (match) {
			return { type: "cid", value: match[1] };
		}

		match = /^ipfs:\/\/([^/?#]+)/i.exec(value);
		if (match) {
			return { type: "cid", value: match[1] };
		}

		if (/^(Qm|baf)/i.test(value)) {
			return { type: "cid", value: value };
		}

		if (/^(k51|Qm)/i.test(value) || value.indexOf("12D3") === 0) {
			return { type: "ipns", value: value };
		}

		return { type: "cid", value: value };
	}

	function fetchSpreadsheet(raw, options, callback) {
		if (typeof options === "function") {
			callback = options;
			options = {};
		}
		options = options || {};

		var target = parseShareTarget(raw);
		if (!target) {
			callback(new Error("No CID or IPNS name provided"));
			return;
		}
		if (target.type === "ipns") {
			fetchByIpns(target.value, options, callback);
		} else {
			fetchByCid(target.value, callback);
		}
	}

	function makeShareLink(ipnsName) {
		return getGatewayUrl().replace(/\/$/, "") + "/ipns/" + ipnsName;
	}

	function makeIpfsLink(cid) {
		return getGatewayUrl().replace(/\/$/, "") + "/ipfs/" + cid;
	}

	function makeActivityLink(ipnsName, origin, pathname) {
		var base = (origin || "") + (pathname || "");
		return base + "?ipns=" + encodeURIComponent(ipnsName);
	}

	function parseCid(input) {
		var target = parseShareTarget(input);
		return target && target.type === "cid" ? target.value : "";
	}

	function parseIpns(input) {
		var target = parseShareTarget(input);
		return target && target.type === "ipns" ? target.value : "";
	}

	return {
		getNodeUrls: getNodeUrls,
		getGatewayUrl: getGatewayUrl,
		getStoredIpnsKey: getStoredIpnsKey,
		getStoredIpnsName: getStoredIpnsName,
		setStoredIpns: setStoredIpns,
		resetMeshkit: resetMeshkit,
		checkDaemon: checkDaemon,
		publishSpreadsheet: publishSpreadsheet,
		fetchSpreadsheet: fetchSpreadsheet,
		makeShareLink: makeShareLink,
		makeIpfsLink: makeIpfsLink,
		makeActivityLink: makeActivityLink,
		parseShareTarget: parseShareTarget,
		parseCid: parseCid,
		parseIpns: parseIpns
	};
});
