define(["sugar-web/activity/activity", "sugar-web/env"], function (activity, env) {

	var replaceAll = function (src, older, newer) {
		while (src.indexOf(older) !== -1) {
			src = src.replace(older, newer);
		}
		return src;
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
		return window.spreadsheet.CreateSpreadsheetSave();
	};

	var setupJournal = function () {
		var datastore = activity.getDatastoreObject();

		env.getEnvironment(function (err, environment) {
			if (environment && environment.objectId) {
				datastore.loadAsText(function (error, metadata, data) {
					if (error === null && data != null && data.length > 0) {
						loadSpreadsheet(data);
					}
				});
			}
		});

		document.getElementById("stop-button").addEventListener("click", function () {
			datastore.setDataAsText(saveSpreadsheet());
			datastore.save(function (error) {
				if (error === null) {
					console.log("SocialCalc journal save done.");
				} else {
					console.log("SocialCalc journal save failed.", error);
				}
			});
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
