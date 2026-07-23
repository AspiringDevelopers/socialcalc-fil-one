define(["sugar-web/activity/activity", "sugar-web/env", "activity/ipfs-meshkit", "activity/ipfs-share-ui"], function (activity, env, ipfsMeshkit, ipfsShareUi) {

	var getUrlParameter = function (name) {
		var match = RegExp("[?&]" + name + "=([^&]*)").exec(window.location.search);
		return match && decodeURIComponent(match[1].replace(/\+/g, " "));
	};

	var replaceAll = function (src, older, newer) {
		while (src.indexOf(older) !== -1) {
			src = src.replace(older, newer);
		}
		return src;
	};

	var commitPendingEdit = function () {
		var spreadsheet = window.spreadsheet;
		if (!spreadsheet || !spreadsheet.editor) {
			return;
		}
		var editor = spreadsheet.editor;
		if (editor.state !== "start" && editor.inputBox) {
			editor.EditorSaveEdit(editor.inputBox.text);
			if (editor.inputEcho) {
				editor.inputEcho.ShowInputEcho(false);
			}
			editor.state = "start";
		}
		SocialCalc.Keyboard.passThru = null;
	};

	var loadSpreadsheet = function (savestr) {
		var spreadsheet = window.spreadsheet;
		if (!spreadsheet || !savestr) {
			return;
		}
		savestr = replaceAll(savestr, "B_SLASH", "\\");
		savestr = replaceAll(savestr, "DECNEWLINE", "\\n");
		savestr = replaceAll(savestr, "NEWLINE", "\n");
		var parts = spreadsheet.DecodeSpreadsheetSave(savestr);
		if (parts) {
			if (parts.sheet) {
				spreadsheet.sheet.ResetSheet();
				spreadsheet.ParseSheetSave(savestr.substring(parts.sheet.start, parts.sheet.end));
			}
			if (parts.edit) {
				spreadsheet.editor.LoadEditorSettings(savestr.substring(parts.edit.start, parts.edit.end));
			}
		}
		if (spreadsheet.editor.context.sheetobj.attribs.recalc === "off") {
			spreadsheet.ExecuteCommand("redisplay", "");
		} else {
			spreadsheet.ExecuteCommand("recalc", "");
		}
	};

	var saveSpreadsheet = function () {
		if (!window.spreadsheet) {
			return "";
		}
		commitPendingEdit();
		return window.spreadsheet.CreateSpreadsheetSave();
	};

	var setupJournal = function () {
		var datastore = activity.getDatastoreObject();
		var journalLoaded = false;
		var currentIpnsName = getUrlParameter("ipns") || "";
		var currentIpfsCid = getUrlParameter("cid") || "";
		var currentShare = null;

		var applyIpnsMetadata = function (metadata, result) {
			if (result.ipnsName) {
				metadata.ipfs_ipns = result.ipnsName;
				metadata.ipfs_gateway = ipfsMeshkit.makeShareLink(result.ipnsName);
			}
			if (result.key) {
				metadata.ipfs_ipns_key = result.key;
			}
			if (result.cid) {
				metadata.ipfs_cid = result.cid;
			}
			return metadata;
		};

		var persistToJournal = function (callback, extraMetadata) {
			var data = saveSpreadsheet();
			if (data) {
				datastore.setDataAsText(data);
			}
			if (extraMetadata) {
				datastore.setMetadata(extraMetadata);
			}
			datastore.save(function (error) {
				if (callback) {
					callback(error);
				}
			});
		};

		var updateCurrentShare = function (result) {
			if (result.ipnsName) {
				currentIpnsName = result.ipnsName;
				ipfsMeshkit.setStoredIpns(result.key, result.ipnsName);
			}
			if (result.cid) {
				currentIpfsCid = result.cid;
			}
			currentShare = {
				ipnsName: currentIpnsName,
				cid: currentIpfsCid,
				key: result.key || ipfsMeshkit.getStoredIpnsKey()
			};
		};

		ipfsShareUi.setOnPublished(function (result) {
			updateCurrentShare(result);
			persistToJournal(function () {}, applyIpnsMetadata({}, result));
		});

		ipfsShareUi.setOnLoaded(function (result) {
			updateCurrentShare(result);
			persistToJournal(function () {}, applyIpnsMetadata({}, result));
		});

		env.getEnvironment(function (err, environment) {
			var loadFromJournal = function () {
				if (!environment || !environment.objectId) {
					return;
				}
				datastore.loadAsText(function (error, metadata, data) {
					if (error === null && data != null && data.length > 0 && !journalLoaded) {
						journalLoaded = true;
						loadSpreadsheet(data);
						if (metadata) {
							if (metadata.ipfs_ipns_key) {
								ipfsMeshkit.setStoredIpns(metadata.ipfs_ipns_key, metadata.ipfs_ipns || "");
							}
							if (metadata.ipfs_ipns && !currentIpnsName) {
								currentIpnsName = metadata.ipfs_ipns;
							}
							if (metadata.ipfs_cid && !currentIpfsCid) {
								currentIpfsCid = metadata.ipfs_cid;
							}
							currentShare = {
								ipnsName: currentIpnsName,
								cid: currentIpfsCid,
								key: metadata.ipfs_ipns_key || ""
							};
						}
					}
				});
			};

			var loadFromUrl = function (target, fetchOptions) {
				ipfsShareUi.loadShareSilently(target, function (text) {
					journalLoaded = true;
					loadSpreadsheet(text);
				}, function (loadErr, result) {
					if (loadErr) {
						console.log("SocialCalc IPFS load failed, trying journal.", loadErr);
						loadFromJournal();
						return;
					}
					if (result) {
						updateCurrentShare(result);
					}
				}, fetchOptions);
			};

			if (currentIpnsName) {
				loadFromUrl(currentIpnsName, { hintCid: currentIpfsCid || "" });
			} else if (currentIpfsCid) {
				loadFromUrl(currentIpfsCid);
			} else {
				loadFromJournal();
			}
		});

		document.getElementById("ipfs-share-button").addEventListener("click", function () {
			ipfsShareUi.show(saveSpreadsheet, loadSpreadsheet, currentShare || currentIpnsName);
		});

		window.addEventListener("activityStop", function (e) {
			e.preventDefault();
			persistToJournal(function (error) {
				if (error === null) {
					activity.close(function () {});
				} else {
					console.log("SocialCalc journal save failed.", error);
				}
			});
		});

		window.addEventListener("activityPause", function () {
			persistToJournal(function () {});
		});
	};

	requirejs(["domReady!"], function () {
		activity.setup();

		var onReady = function () {
			if (window.spreadsheet) {
				window.spreadsheet.DoOnResize();
			}
			setupJournal();
		};

		if (window.spreadsheet) {
			onReady();
		} else {
			window.addEventListener("socialcalc-ready", onReady, { once: true });
		}
	});

});
