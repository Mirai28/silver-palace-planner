/**
 * Implement wishlist: which implement set a character wants, and which of its four pieces are done.
 *
 * Stored on the roster entry as entry.implement = { id, done: { [slotId]: boolean } }. Only characters
 * have one; no field means the player is not tracking an implement set for that character.
 * Nothing here touches the DOM, so the tests run it in Node.
 */

const noneDone = (data) => Object.fromEntries(data.implementSlots.map((s) => [s.id, false]));

/** Set (or with a falsy id, clear) the implement set a roster entry wants. Picking a different set resets every piece to not done. */
function setImplement(entry, id, data) {
  if (!id) {
    delete entry.implement;
    return;
  }
  if (entry.implement?.id === id) return;
  entry.implement = { id, done: noneDone(data) };
}

/** Mark one piece (by slot id) of the entry's set as done or not done. Does nothing when no set is chosen or the slot is unknown. */
function setImplementPieceDone(entry, slot, done) {
  if (entry.implement && slot in entry.implement.done) entry.implement.done[slot] = !!done;
}

/**
 * What the Implement Overhaul section shows: one group per dungeon that has something wanted, in
 * implements.json order. Each card is one piece with every character who still wants it; cards run
 * in the dungeon's set order, then head to accessory.
 * Left out: disabled roster entries, motives, finished pieces, and sets the data does not know.
 * Each group also lists its sets: { set, who, cards }, where `who` is everyone still wanting any piece of that set
 * (so the UI can show them once per set instead of on every piece), and `cards` is that set's share of the group's cards.
 * @returns {{ id: string, title: string, cards: object[], sets: { set: object, who: { entry: object, owner: object }[], cards: object[] }[] }[]}
 */
function overhaulGroups(roster, data) {
  const groups = data.implementDungeons.map((d) => ({ id: d.id, title: d.title, sets: d.sets, cards: [], byPiece: new Map() }));
  const byDungeon = new Map(groups.map((g) => [g.id, g]));
  for (const entry of roster) {
    if (entry.disabled || entry.type !== "character" || !entry.implement) continue;
    const set = data.implementSets.get(entry.implement.id);
    const owner = data.characters.get(entry.ref);
    const group = byDungeon.get(set?.dungeon);
    if (!set || !owner || !group) continue;
    for (const piece of set.pieces) {
      if (entry.implement.done?.[piece.slot]) continue;
      let card = group.byPiece.get(piece.id);
      if (!card) {
        card = { piece, set, who: [] };
        group.byPiece.set(piece.id, card);
        group.cards.push(card);
      }
      card.who.push({ entry, owner });
    }
  }
  const pieceOrder = (g) => new Map(g.sets.flatMap((sid) => data.implementSets.get(sid).pieces.map((p) => p.id)).map((id, i) => [id, i]));
  return groups
    .filter((g) => g.cards.length)
    .map(({ id, title, cards, ...g }) => {
      const order = pieceOrder(g);
      cards.sort((a, b) => order.get(a.piece.id) - order.get(b.piece.id));
      const sets = g.sets
        .map((sid) => {
          const own = cards.filter((c) => c.set.id === sid);
          const who = [...new Map(own.flatMap((c) => c.who).map((w) => [w.entry.id, w])).values()];
          return { set: data.implementSets.get(sid), who, cards: own };
        })
        .filter((x) => x.cards.length);
      return { id, title, cards, sets };
    });
}

export { setImplement, setImplementPieceDone, overhaulGroups };
