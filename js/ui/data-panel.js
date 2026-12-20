/** Data tab: back up, restore or wipe your planner data. */
import { exportJson, importJson, reset } from "../core/state.js";
import { ctx } from "./components.js";
import { confirmDialog, toast } from "./dom.js";

function renderDataPanel(panel) {
  const { data } = ctx;
  panel.innerHTML = `
  <div class="section-title">Your data</div>
  <div class="data-box">
    <h3>Export</h3>
    <p>Your roster and inventory live in this browser only. Download a backup to move them to another device or browser.</p>
    <div class="data-actions"><button class="btn btn-primary" data-action="export">Download backup (.json)</button></div>
  </div>
  <div class="data-box">
    <h3>Import</h3>
    <p>Paste a backup below, or choose a file. This replaces your current roster and inventory.</p>
    <textarea class="text-input" id="import-text" placeholder="Paste exported JSON here"></textarea>
    <div class="data-actions">
      <button class="btn btn-primary" data-action="import-text">Import pasted JSON</button>
      <label class="btn">Choose file…<input type="file" id="import-file" accept="application/json,.json" hidden></label>
    </div>
  </div>
  <div class="data-box">
    <h3>Reset</h3>
    <p>Clear the roster, inventory and saved drop amounts.</p>
    <div class="data-actions"><button class="btn btn-danger" data-action="reset">Reset everything</button></div>
  </div>
  <div class="section-title">Game data</div>
  <div class="data-box">
    <p>${data.characters.size} characters · ${data.motives.size} motives · ${Object.keys(data.items).length} materials.
    Drop amounts are not known from game data: enter what you get through Claim and the farm estimates use those numbers. See <code>docs/DATA.md</code>.</p>
    <p>Unofficial fan project, built with AI assistance. Check important numbers in game.</p>
  </div>`;
  panel.querySelector("#import-file").addEventListener("change", async (e) => {
    const file = e.target.files[0];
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
  "import-text"() {
    doImport(document.getElementById("import-text").value);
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
