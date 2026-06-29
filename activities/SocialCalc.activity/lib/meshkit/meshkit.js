/**
 * Browser AMD port of @ipfs-meshkit/core (IPFS Meshkit0).
 * Kubo HTTP RPC client with multi-node health checks and failover.
 */
define(function () {

	"use strict";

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

	function concatChunks(chunks, totalLength) {
		var result = new Uint8Array(totalLength);
		var offset = 0;
		for (var i = 0; i < chunks.length; i++) {
			result.set(chunks[i], offset);
			offset += chunks[i].length;
		}
		return result;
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

	return {
		Meshkit: Meshkit,
		MeshkitError: MeshkitError,
		createMeshkitClient: createMeshkitClient
	};
});
