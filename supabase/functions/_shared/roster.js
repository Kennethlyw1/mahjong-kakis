import { speakers } from "./voices.js";
const defaults = ["uncle", "auntie", "uncle", "jia"];
export function botPersona(seat, i) {
  return seat.persona || defaults[i];
}
export function vacancy(g, i) {
  const occupied = new Set(
    g.seats.flatMap((s, j) => (!s.actor && j !== i ? [botPersona(s, j)] : [])),
  );
  const persona =
    [defaults[i], "uncle", "jia", "auntie"].find((k) => !occupied.has(k)) ||
    defaults[i];
  Object.assign(g.seats[i], {
    actor: null,
    peer: null,
    persona,
    name: speakers[persona].name,
  });
}
export function commentator(g, discarder) {
  const humans = g.seats.filter((s) => s.actor).length;
  if (humans === 4)
    return { speaker: "auntie", role: "commentator", speakerSeat: null };
  if (!humans) return null;
  const bots = g.seats
    .map((s, i) => ({ s, i }))
    .filter(({ s, i }) => !s.actor && i !== discarder);
  if (!bots.length) return null;
  const order = ["uncle", "jia", "auntie"];
  bots.sort(
    (a, b) =>
      order.indexOf(botPersona(a.s, a.i)) - order.indexOf(botPersona(b.s, b.i)),
  );
  const index = bots.findIndex((b) => b.i === g.lastSpeakerSeat);
  const next = bots[(index + 1) % bots.length];
  return {
    speaker: botPersona(next.s, next.i),
    role: "bot",
    speakerSeat: next.i,
  };
}
