/** Tiny shared UI state (not saved): which tab is open and which roster entry is being edited. */
(function (SP) {
  const nav = { tab: "summary", entryId: null, query: "", filters: { role: null, rarity: null, type: "all" }, invQuery: "", invOnlyNeeded: false };

  let switcher = () => {};
  function onSwitch(fn) {
    switcher = fn;
  }
  function goTo(tab, entryId = null) {
    nav.entryId = entryId;
    switcher(tab);
  }

  Object.assign(SP, { nav, onSwitch, goTo });
})((globalThis.SP = globalThis.SP || {}));
