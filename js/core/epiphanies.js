/**
 * Epiphany wishlist: which epiphany a character wants, and whether it is done.
 *
 * Stored on the roster entry as entry.epiphany = { id, done }. Only characters have one;
 * no field means the player is not tracking an epiphany for that character.
 * Nothing here touches the DOM, so the tests run it in Node.
 */

/** Set (or with a falsy id, clear) the epiphany a roster entry wants. Picking a different one resets "done". */
function setEpiphany(entry, id) {
  if (!id) {
    delete entry.epiphany;
    return;
  }
  entry.epiphany = { id, done: entry.epiphany?.id === id ? !!entry.epiphany.done : false };
}

/** Mark the entry's epiphany as done (or not done). Does nothing when no epiphany is set. */
function setEpiphanyDone(entry, done) {
  if (entry.epiphany) entry.epiphany.done = !!done;
}

/**
 * What the Hilbert's Hotel section shows: one group per branch that has something wanted,
 * in epiphanies.json order. Each card is one epiphany with every character who still wants it.
 * Left out: disabled roster entries, motives, completed epiphanies, and ids the data does not know.
 * @returns {{ id: string, title: string, cards: { epiphany: object, who: { entry: object, owner: object }[] }[] }[]}
 */
function hotelGroups(roster, data) {
  const order = new Map([...data.epiphanies.keys()].map((id, i) => [id, i]));
  const groups = data.epiphanyBranches.map((b) => ({ ...b, cards: [] }));
  const byBranch = new Map(groups.map((g) => [g.id, g]));
  const cards = new Map();
  for (const entry of roster) {
    if (entry.disabled || entry.type !== "character" || !entry.epiphany || entry.epiphany.done) continue;
    const epiphany = data.epiphanies.get(entry.epiphany.id);
    const owner = data.characters.get(entry.ref);
    const group = byBranch.get(epiphany?.branch);
    if (!epiphany || !owner || !group) continue;
    let card = cards.get(epiphany.id);
    if (!card) {
      card = { epiphany, who: [] };
      cards.set(epiphany.id, card);
      group.cards.push(card);
    }
    card.who.push({ entry, owner });
  }
  for (const g of groups) g.cards.sort((a, b) => order.get(a.epiphany.id) - order.get(b.epiphany.id));
  return groups.filter((g) => g.cards.length);
}

export { setEpiphany, setEpiphanyDone, hotelGroups };
