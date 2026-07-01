/**
 * Browser AMD port of @ipfs-meshkit/core (IPFS Meshkit0).
 * Kubo HTTP RPC client with multi-node health checks and failover.
 */
define(function () {

	"use strict";

	var IPFS_PREFIX = "/ipfs/";
	var IPNS_PREFIX = "/ipns/";
	var IPNS_TTL_FAST = "1m";

	function MeshkitError(message, causes) {
		causes = causes || [];
		var detail = causes.length
			? causes.map(function (e) { return e.message; }).join("; ")
			: "";
		this.message = detail ? message + ": " + detail : message;
		this.name = "MeshkitError";
		this.causes = causes;
	}
	MeshkitError.prototype = Object.create(Error.prototype);
	MeshkitError.prototype.constructor = MeshkitError;

	function toIpfsPath(value) {
		var trimmed = value.trim();
		if (trimmed.indexOf(IPFS_PREFIX) === 0) {
			return trimmed;
		}
		return IPFS_PREFIX + trimmed;
	}

	function toIpnsPath(name) {
		var trimmed = name.trim();
		if (trimmed.indexOf(IPNS_PREFIX) === 0) {
			return trimmed;
		}
		return IPNS_PREFIX + trimmed;
	}

	function extractCidFromPath(path) {
		var trimmed = path.trim();
		if (trimmed.indexOf(IPFS_PREFIX) !== 0) {
			throw new Error("Expected IPFS path starting with " + IPFS_PREFIX + ", got: " + path);
		}
		var cid = trimmed.slice(IPFS_PREFIX.length);
		if (!cid) {
			throw new Error("No CID found in IPFS path: " + path);
		}
		return cid;
	}

	function concatChunks(chunks, totalLength) {
		var result = new Uint8Array(totalLength);
		var offset = 0;
		for (var i = 0; i < chunks.length; i++) {
			result.set(chunks[i], offset);
			offset += chunks[i].length;
		}
		return result;
	}

	function parseNdjsonLastField(body, field) {
		var lines = body.trim().split("\n");
		var last = null;
		for (var i = 0; i < lines.length; i++) {
			if (!lines[i]) {
				continue;
			}
			last = JSON.parse(lines[i]);
		}
		if (!last) {
			throw new Error("Empty Kubo NDJSON response");
		}
		var value = last[field] || last[field.charAt(0).toUpperCase() + field.slice(1)];
		if (!value) {
			throw new Error("Missing " + field + " in Kubo response");
		}
		return value;
	}

	function kuboPost(apiUrl, path, options) {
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

	function buildQuery(params) {
		var parts = [];
		Object.keys(params).forEach(function (key) {
			var val = params[key];
			if (val !== undefined && val !== null) {
				parts.push(encodeURIComponent(key) + "=" + encodeURIComponent(String(val)));
			}
		});
		return parts.length ? "?" + parts.join("&") : "";
	}

	function createMeshkitClient(config) {
		var apiUrl = config.apiUrl;
		var headers = config.headers;

		function post(path, init) {
			init = init || {};
			if (headers) {
				init.headers = Object.assign({}, headers, init.headers || {});
			}
			return kuboPost(apiUrl, path, init);
		}

		function resolveName(name, options) {
			options = options || {};
			var query = buildQuery({
				arg: toIpnsPath(name),
				recursive: options.recursive,
				nocache: options.nocache,
				stream: options.nocache ? true : false
			});
			return post("/api/v0/name/resolve" + query)
				.then(function (response) { return response.text(); })
				.then(function (body) {
					return parseNdjsonLastField(body, "Path");
				});
		}

		return {
			upload: function (data) {
				var blob = new Blob([data], { type: "application/octet-stream" });
				var form = new FormData();
				form.append("file", blob, "meshkit-upload");

				return post("/api/v0/add?pin=false&cid-version=0", { body: form })
					.then(function (response) { return response.text(); })
					.then(function (body) {
						var lines = body.trim().split("\n");
						var parsed = JSON.parse(lines[lines.length - 1]);
						if (!parsed.Hash) {
							throw new Error("No CID returned from Kubo");
						}
						return parsed.Hash;
					});
			},

			retrieve: function (cid) {
				return post("/api/v0/cat?arg=" + encodeURIComponent(cid))
					.then(function (response) { return response.arrayBuffer(); })
					.then(function (buffer) { return new Uint8Array(buffer); });
			},

			pin: function (cid) {
				return post("/api/v0/pin/add?arg=" + encodeURIComponent(cid))
					.then(function () {});
			},

			publishName: function (value, options) {
				options = options || {};
				var query = buildQuery({
					arg: toIpfsPath(value),
					key: options.key,
					lifetime: options.lifetime,
					ttl: options.ttl,
					resolve: options.resolve
				});
				return post("/api/v0/name/publish" + query)
					.then(function (response) { return response.json(); })
					.then(function (res) {
						return {
							name: res.Name || res.name,
							value: res.Value || res.value
						};
					});
			},

			resolveName: resolveName,

			resolveAndRetrieve: function (name, options) {
				return resolveName(name, options).then(function (path) {
					var cid = extractCidFromPath(path);
					return post("/api/v0/cat?arg=" + encodeURIComponent(cid))
						.then(function (response) { return response.arrayBuffer(); })
						.then(function (buffer) { return new Uint8Array(buffer); });
				});
			},

			generateKey: function (name, options) {
				options = options || {};
				var query = buildQuery({
					arg: name,
					type: options.type || "ed25519",
					size: options.size
				});
				return post("/api/v0/key/gen" + query)
					.then(function (response) { return response.json(); })
					.then(function (res) {
						var keys = res.Keys || res.keys;
						if (keys && keys.length) {
							return { id: keys[0].Id || keys[0].id, name: keys[0].Name || keys[0].name };
						}
						return { id: res.Id || res.id, name: res.Name || res.name };
					});
			},

			listKeys: function () {
				return post("/api/v0/key/list")
					.then(function (response) { return response.json(); })
					.then(function (res) {
						var keys = res.Keys || res.keys || [];
						return keys.map(function (key) {
							return { id: key.Id || key.id, name: key.Name || key.name };
						});
					});
			},

			healthCheck: function () {
				return post("/api/v0/id").then(function (response) { return response.json(); });
			}
		};
	}

	function filterHealthy(clients, urls) {
		return Promise.all(clients.map(function (client) {
			return client.healthCheck().then(function () { return true; }).catch(function () { return false; });
		})).then(function (results) {
			var healthy = { clients: [], urls: [] };
			results.forEach(function (isHealthy, index) {
				if (isHealthy) {
					healthy.clients.push(clients[index]);
					healthy.urls.push(urls[index]);
				}
			});
			return healthy;
		});
	}

	function withFailover(clients, operation) {
		var errors = [];
		var index = 0;

		function tryNext() {
			if (index >= clients.length) {
				return Promise.reject(new MeshkitError("All nodes failed", errors));
			}
			var client = clients[index];
			index += 1;
			return operation(client).catch(function (err) {
				errors.push(err instanceof Error ? err : new Error(String(err)));
				return tryNext();
			});
		}

		return tryNext();
	}

	function withPrimary(clients, operation) {
		if (!clients.length) {
			return Promise.reject(new MeshkitError("No nodes available"));
		}
		return operation(clients[0]).catch(function (err) {
			throw new MeshkitError("Primary node failed", [
				err instanceof Error ? err : new Error(String(err))
			]);
		});
	}

	function Meshkit(clients, urls) {
		this.clients = clients;
		this.activeNodes = Object.freeze(urls.slice());
	}

	Meshkit.init = function (options) {
		if (!options.nodes || options.nodes.length === 0) {
			return Promise.reject(new MeshkitError("At least one node URL is required"));
		}

		var clients = options.nodes.map(function (url) {
			return createMeshkitClient({ apiUrl: url, headers: options.headers });
		});

		return filterHealthy(clients, options.nodes).then(function (healthy) {
			if (healthy.clients.length === 0) {
				return Promise.reject(new MeshkitError(
					"No reachable nodes (tried: " + options.nodes.join(", ") + ")"
				));
			}
			return new Meshkit(healthy.clients, healthy.urls);
		});
	};

	Meshkit.prototype.upload = function (data) {
		return withFailover(this.clients, function (client) { return client.upload(data); });
	};

	Meshkit.prototype.retrieve = function (cid) {
		return withFailover(this.clients, function (client) { return client.retrieve(cid); });
	};

	Meshkit.prototype.pin = function (cid) {
		return withFailover(this.clients, function (client) { return client.pin(cid); });
	};

	Meshkit.prototype.publishName = function (value, options) {
		return withPrimary(this.clients, function (client) { return client.publishName(value, options); });
	};

	Meshkit.prototype.resolveName = function (name, options) {
		return withFailover(this.clients, function (client) { return client.resolveName(name, options); });
	};

	Meshkit.prototype.resolveAndRetrieve = function (name, options) {
		return withFailover(this.clients, function (client) { return client.resolveAndRetrieve(name, options); });
	};

	Meshkit.prototype.generateKey = function (name, options) {
		return withPrimary(this.clients, function (client) { return client.generateKey(name, options); });
	};

	Meshkit.prototype.listKeys = function () {
		return withPrimary(this.clients, function (client) { return client.listKeys(); });
	};

	return {
		Meshkit: Meshkit,
		MeshkitError: MeshkitError,
		IPNS_TTL_FAST: IPNS_TTL_FAST,
		toIpfsPath: toIpfsPath,
		toIpnsPath: toIpnsPath,
		extractCidFromPath: extractCidFromPath,
		createMeshkitClient: createMeshkitClient
	};
});
