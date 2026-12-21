/** Data tab: back up or restore your planner data, open the drop amounts window, or wipe everything. */
import { exportJson, importJson, reset } from "../core/state.js";
import { ctx } from "./components.js";
import { openDropsModal } from "./drops-modal.js";
import { confirmDialog, toast } from "./dom.js";

function savedAmounts(state) {
  const dd = state.dropDefaults || {};
  return [...Object.values(dd.categories || {}), ...Object.values(dd.dungeons || {})].reduce((n, o) => n + Object.keys(o).length, 0);
}

function renderDataPanel(panel) {
  const saved = savedAmounts(ctx.state);
  panel.innerHTML = `
  <div class="section-title">Backup</div>
  <div class="data-box">
    <p>Your roster, inventory and drop amounts live in this browser only. Export a backup to move them to another device or browser. Importing replaces your current data.</p>
    <div class="data-actions">
      <button class="btn btn-primary" data-action="export">Export</button>
      <label class="btn">Import<input type="file" id="import-file" accept="application/json,.json" hidden></label>
    </div>
  </div>
  <div class="section-title">Drop amounts</div>
  <div class="data-box">
    <p>Average drops per run, used for the farm estimates. ${saved ? `${saved} amount${saved === 1 ? "" : "s"} saved.` : "Nothing saved yet."}</p>
    <div class="data-actions"><button class="btn btn-primary" data-action="drops-open">Edit drop amounts</button></div>
  </div>
  <div class="section-title">Reset</div>
  <div class="data-box">
    <p>Clear the roster, inventory and saved drop amounts.</p>
    <div class="data-actions"><button class="btn btn-danger" data-action="reset">Reset everything</button></div>
  </div>`;
  panel.querySelector("#import-file").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (file) await doImport(await file.text());
  });
}

async function doImport(text) {
  try {
    if (!(await confirmDialog("Replace current data?", "Your current roster and inventory will be overwritten.", { confirmLabel: "Import" }))) return;
    importJson(text);
    toast("Imported");
  } catch (e) {
    toast(`Import failed: ${e.message}`);
  }
}

const dataActions = {
  export() {
    const blob = new Blob([exportJson()], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `silver-palace-planner-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  },
  "drops-open"() {
    const panel = document.getElementById("panel-data");
    openDropsModal({ onClose: () => renderDataPanel(panel) });
  },
  async reset() {
    if (
      await confirmDialog("Reset everything?", "This deletes your roster and inventory. Export a backup first if unsure.", {
        confirmLabel: "Reset",
        danger: true,
      })
    ) {
      reset();
      toast("Reset");
    }
  },
};

export { renderDataPanel, dataActions };
