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
		var currentIpfsCid = getUrlParameter("cid") || "";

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

		ipfsShareUi.setOnPublished(function (cid) {
			currentIpfsCid = cid;
			persistToJournal(function () {}, {
				ipfs_cid: cid,
				ipfs_gateway: ipfsMeshkit.makeShareLink(cid)
			});
		});

		ipfsShareUi.setOnLoaded(function (cid) {
			currentIpfsCid = cid;
			persistToJournal(function () {}, {
				ipfs_cid: cid,
				ipfs_gateway: ipfsMeshkit.makeShareLink(cid)
			});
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
						if (metadata && metadata.ipfs_cid && !currentIpfsCid) {
							currentIpfsCid = metadata.ipfs_cid;
						}
					}
				});
			};

			if (currentIpfsCid) {
				ipfsShareUi.loadCidSilently(currentIpfsCid, function (text) {
					journalLoaded = true;
					loadSpreadsheet(text);
				}, function (loadErr) {
					if (loadErr) {
						console.log("SocialCalc IPFS load failed, trying journal.", loadErr);
					}
					loadFromJournal();
				});
			} else {
				loadFromJournal();
			}
		});

		document.getElementById("ipfs-share-button").addEventListener("click", function () {
			ipfsShareUi.show(saveSpreadsheet, loadSpreadsheet, currentIpfsCid);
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
