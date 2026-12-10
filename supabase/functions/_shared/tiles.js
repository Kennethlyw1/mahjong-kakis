export const WINDS = ["East", "South", "West", "North"];
export const WIND_CHARS = ["東", "南", "西", "北"];
export const BOT_NAMES = ["Uncle Huat", "Auntie May", "Uncle Huat", "Jia Jia"];
export function tileName(t) {
  if (t >= 27)
    return [
      "East wind",
      "South wind",
      "West wind",
      "North wind",
      "Red dragon",
      "Green dragon",
      "White dragon",
    ][t - 27];
  const rank = (t % 9) + 1;
  const suit = Math.floor(t / 9);
  const names = rank === 1 ? ["dot", "bamboo", "character"] : ["dots", "bamboo", "characters"];
  return rank + " " + names[suit];
}
export function winning(hand, opened = 0) {
  if (hand.length !== 14 - 3 * opened) return false;
  const counts = Array(34).fill(0);
  for (const tile of hand) counts[tile]++;
  if (!opened && counts.filter((n) => n === 2).length === 7) return true;
  function sets() {
    const t = counts.findIndex((n) => n > 0);
    if (t < 0) return true;
    if (counts[t] >= 3) {
      counts[t] -= 3;
      const ok = sets();
      counts[t] += 3;
      if (ok) return true;
    }
    if (t < 27 && t % 9 <= 6 && counts[t + 1] && counts[t + 2]) {
      counts[t]--;
      counts[t + 1]--;
      counts[t + 2]--;
      const ok = sets();
      counts[t]++;
      counts[t + 1]++;
      counts[t + 2]++;
      if (ok) return true;
    }
    return false;
  }
  for (let t = 0; t < 34; t++) {
    if (counts[t] < 2) continue;
    counts[t] -= 2;
    const ok = sets();
    counts[t] += 2;
    if (ok) return true;
  }
  return false;
}
export function choices(hand, opened, tile, next) {
  const actions = [];
  if (winning([...hand, tile], opened)) actions.push({ kind: "hu", tiles: [] });
  if (hand.filter((t) => t === tile).length >= 2)
    actions.push({ kind: "pong", tiles: [tile, tile] });
  if (next && tile < 27)
    for (const pair of [
      [tile - 2, tile - 1],
      [tile - 1, tile + 1],
      [tile + 1, tile + 2],
    ]) {
      if (
        pair.every(
          (t) =>
            t >= 0 &&
            Math.floor(t / 9) === Math.floor(tile / 9) &&
            hand.includes(t),
        )
      )
        actions.push({ kind: "chow", tiles: pair });
    }
  return actions;
}
// Reward existing groups, pairs, and adjacent numbers when choosing what to keep.
export function value(hand, t) {
  const count = (n) => hand.filter((x) => x === n).length;
  let weight = (count(t) - 1) * 4;
  if (t < 27)
    for (const offset of [-2, -1, 1, 2]) {
      const n = t + offset;
      if (n >= 0 && Math.floor(n / 9) === Math.floor(t / 9))
        weight += (Math.abs(offset) === 1 ? 1.7 : 0.8) * Math.min(count(n), 1);
    }
  return weight;
}
export function botDiscard(hand, river) {
  const unique = [...new Set(hand)];
  const score = (t) =>
    value(hand, t) - 0.15 * river.filter((d) => d.tile === t).length;
  return unique.reduce((a, b) => (score(a) <= score(b) ? a : b));
}
