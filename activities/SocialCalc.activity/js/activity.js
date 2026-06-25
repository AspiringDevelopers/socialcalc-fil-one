define(["sugar-web/activity/activity", "sugar-web/env"], function (activity, env) {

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

		var persistToJournal = function (callback) {
			var data = saveSpreadsheet();
			if (data) {
				datastore.setDataAsText(data);
			}
			datastore.save(function (error) {
				if (callback) {
					callback(error);
				}
			});
		};

		env.getEnvironment(function (err, environment) {
			if (environment && environment.objectId) {
				datastore.loadAsText(function (error, metadata, data) {
					if (error === null && data != null && data.length > 0 && !journalLoaded) {
						journalLoaded = true;
						loadSpreadsheet(data);
					}
				});
			}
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
