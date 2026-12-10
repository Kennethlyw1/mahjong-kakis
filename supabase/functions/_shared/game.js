import {
  winning,
  choices,
  botDiscard,
  value,
  BOT_NAMES,
  tileName,
} from "./tiles.js";
import { commentator, vacancy, botPersona } from "./roster.js";
const CLAIM_MS = 18000,
  ABSENT_MS = 95000;
function thinkTime(hand) {
  const scores = [...new Set(hand)]
    .map((t) => value(hand, t))
    .sort((a, b) => a - b);
  const close = scores.filter((s) => s - scores[0] <= 1.5).length;
  return 2100 + Math.min(1900, close * 320) + random(950);
}
function random(n) {
  return Math.floor(
    (crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296) * n,
  );
}
function shuffled() {
  const tiles = Array.from({ length: 136 }, (_, i) => i % 34);
  for (let i = 135; i > 0; i--) {
    const j = random(i + 1);
    [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
  }
  return tiles;
}
export function newTable(actor, name = "You", now = Date.now()) {
  const g = {
    seats: Array.from({ length: 4 }, (_, i) => ({
      actor: i === 0 ? actor : null,
      peer: i === 0 ? crypto.randomUUID() : null,
      name: i === 0 ? name : BOT_NAMES[i],
      seen: now,
    })),
    round: 0,
    dealer: 3,
    history: [],
    lastRoast: null,
    roastSeq: 0,
  };
  deal(g, now);
  return g;
}
function log(g, text) {
  g.history.push(text);
  g.history = g.history.slice(-24);
}
export function deal(g, now) {
  g.wall = shuffled();
  g.round++;
  g.dealer = (g.dealer + 1) % 4;
  g.turn = g.dealer;
  g.river = [];
  g.pending = null;
  g.outcome = null;
  g.history = [];
  g.lastPlay = null;
  g.drawn = null;
  g.phase = "discard";
  g.seats.forEach((s) => {
    s.hand = g.wall.splice(-13);
    s.melds = [];
  });
  log(g, "Hand " + g.round + " dealt.");
  draw(g, g.turn, now);
}
function draw(g, seat, now) {
  if (!g.wall.length) {
    g.outcome = { draw: true };
    g.phase = "over";
    log(g, "The wall is empty. Hand drawn.");
    return;
  }
  g.turn = seat;
  g.drawn = g.wall.pop();
  g.seats[seat].hand.push(g.drawn);
  g.phase = "discard";
  g.due = now + thinkTime(g.seats[g.turn].hand);
}
function win(g, seat, tile, selfDraw) {
  g.outcome = { seat, tile, selfDraw };
  g.phase = "over";
  g.pending = null;
  log(
    g,
    g.seats[seat].name +
      (selfDraw ? " won by self-draw." : " won on a discard."),
  );
}
const houseLines = {
  uncle: [
    "Wah, that one you also let go? Your tiles got early retirement scheme ah?",
    "Tile go out faster than my kopi order, sia.",
    "Steady lah. Next time give the tile a farewell dinner first.",
  ],
  jia: [
    "You discard like the last MRT leaving already, sia.",
    "That tile got evicted before it even unpacked, leh.",
    "Wah, express delivery! Other people say thank you already.",
  ],
  auntie: [
    "Aiyo, tile just sat down, you send it downstairs already!",
    "Wah, so generous today! Got housewarming gift also or not?",
    "You play so fast, auntie haven’t even stirred her kopi.",
  ],
};
function remark(g, tile, seat, now) {
  const voice = commentator(g, seat);
  if (!voice) return;
  // Human moves get the floor. Bot-on-bot banter leaves room to hear the last line.
  if (!g.seats[seat].actor && now - (g.lastRemarkAt || 0) < 18000) return;
  g.lastSpeakerSeat = voice.speakerSeat;
  g.lastRemarkAt = now;
  g.roastSeq++;
  const { speaker } = voice,
    lines = houseLines[speaker];
  // Commentary uses only public information from the discard pile.
  const repeated = g.river.some((r) => r.tile === tile);
  g.lastRoast = {
    seq: g.roastSeq,
    round: g.round,
    play: g.river.length + 1,
    ...voice,
    text: lines[(g.roastSeq + tile) % lines.length],
    source: "house",
    audio: "pending",
    name: g.seats[seat].name,
    tile,
    kind: repeated ? "repeat" : tile >= 27 ? "honor" : "number",
  };
}
function discard(g, seat, tile, now) {
  const s = g.seats[seat],
    idx = s.hand.indexOf(tile);
  if (idx < 0) throw Error("That tile is no longer in your hand.");
  remark(g, tile, seat, now);
  s.hand.splice(idx, 1);
  g.drawn = null;
  const record = { tile, seat, claimed: false };
  g.river.push(record);
  g.lastPlay = { ...record, turn: g.river.length };
  log(g, s.name + " discarded " + tileName(tile) + ".");
  const offers = g.seats.map((p, i) =>
    i === seat
      ? []
      : choices(p.hand, p.melds.length, tile, i === (seat + 1) % 4),
  );
  const eligible = offers.some((o) => o.length > 0);
  if (!eligible) {
    draw(g, (seat + 1) % 4, now);
    return;
  }
  g.phase = "claim";
  g.pending = {
    from: seat,
    tile,
    offers,
    answers: Array(4).fill(null),
    until: now + CLAIM_MS,
  };
  for (let i = 0; i < 4; i++)
    if (!g.seats[i].actor || !offers[i].length)
      g.pending.answers[i] = offers[i][0] || { kind: "pass" };
  resolveClaims(g, now);
}
function resolveClaims(g, now) {
  const p = g.pending;
  if (!p) return;
  if (p.answers.some((x) => !x)) return;
  const priority = { hu: 3, pong: 2, chow: 1, pass: 0 };
  let best = 0,
    winner = -1;
  for (let j = 1; j <= 3; j++) {
    const i = (p.from + j) % 4,
      score = priority[p.answers[i].kind];
    if (score > best) {
      best = score;
      winner = i;
    }
  }
  g.pending = null;
  if (winner < 0) {
    draw(g, (p.from + 1) % 4, now);
    return;
  }
  const s = g.seats[winner],
    a = p.answers[winner];
  g.river.at(-1).claimed = true;
  if (a.kind === "hu") {
    s.hand.push(p.tile);
    win(g, winner, p.tile, false);
    return;
  }
  for (const t of a.tiles) s.hand.splice(s.hand.indexOf(t), 1);
  s.melds.push({
    kind: a.kind,
    tiles: [...a.tiles, p.tile].sort((x, y) => x - y),
  });
  g.turn = winner;
  g.phase = "discard";
  g.due = now + thinkTime(g.seats[g.turn].hand);
  g.drawn = null;
  log(g, s.name + " called " + a.kind + " on " + tileName(p.tile) + ".");
}
export function tick(g, now = Date.now()) {
  let changed = false;
  g.seats.forEach((s, i) => {
    if (s.actor && now - s.seen > ABSENT_MS) {
      vacancy(g, i);
      log(g, s.name + " filled an empty seat.");
      changed = true;
    }
  });
  if (g.phase === "over") return changed;
  if (g.phase === "claim") {
    const p = g.pending;
    for (let i = 0; i < 4; i++)
      if (!p.answers[i] && (!g.seats[i].actor || now >= p.until)) {
        p.answers[i] = g.seats[i].actor
          ? { kind: "pass" }
          : p.offers[i][0] || { kind: "pass" };
        changed = true;
      }
    if (changed) resolveClaims(g, now);
  } else if (!g.seats[g.turn].actor && now >= g.due) {
    const s = g.seats[g.turn];
    if (winning(s.hand, s.melds.length)) win(g, g.turn, g.drawn, true);
    else discard(g, g.turn, botDiscard(s.hand, g.river), now);
    changed = true;
  }
  return changed;
}
export function seatFor(g, actor) {
  return g.seats.findIndex((s) => s.actor === actor);
}
export function join(g, actor, name, now) {
  if (seatFor(g, actor) >= 0) return;
  const i = g.seats.findIndex((s) => !s.actor);
  if (i < 0) throw Error("All four seats are taken.");
  if (
    g.seats.some((s) => s.actor && s.name.toLowerCase() === name.toLowerCase())
  )
    throw Error("That nickname is taken.");
  Object.assign(g.seats[i], {
    actor,
    name,
    peer: crypto.randomUUID(),
    seen: now,
  });
  log(g, name + " took a seat.");
}
export function move(g, i, action, payload, now = Date.now()) {
  if (i < 0) throw Error("Join the table first.");
  if (action === "leave") {
    vacancy(g, i);
    g.due = now + thinkTime(g.seats[g.turn].hand);
    return;
  }
  if (action === "rename") {
    if (
      g.seats.some(
        (s, j) =>
          j !== i &&
          s.actor &&
          s.name.toLowerCase() === payload.name.toLowerCase(),
      )
    )
      throw Error("That nickname is taken.");
    g.seats[i].name = payload.name;
    return;
  }
  if (action === "deal") {
    if (g.phase !== "over") throw Error("Finish this hand first.");
    deal(g, now);
    return;
  }
  if (action === "claim") {
    const p = g.pending;
    if (!p || p.answers[i]) throw Error("This claim has closed.");
    const choice =
      payload.choice === -1 ? { kind: "pass" } : p.offers[i][payload.choice];
    if (!choice) throw Error("Choose an available claim.");
    p.answers[i] = choice;
    resolveClaims(g, now);
    return;
  }
  if (g.turn !== i || g.phase !== "discard") throw Error("Wait for your turn.");
  if (action === "hu" && winning(g.seats[i].hand, g.seats[i].melds.length)) {
    win(g, i, g.drawn, true);
    return;
  }
  if (action === "discard" && Number.isInteger(payload.tile)) {
    discard(g, i, payload.tile, now);
    return;
  }
  throw Error("That move is unavailable.");
}
export function turnKey(g) {
  return [g.round, g.phase, g.turn, g.wall.length, g.river.length].join("-");
}
export function visible(g, i) {
  const me = g.seats[i];
  if (!me) return { joined: false, full: g.seats.every((s) => s.actor) };
  const seats = g.seats.map((s, j) => ({
    name: s.name,
    bot: !s.actor,
    peer: s.actor ? s.peer : null,
    persona: s.actor ? null : botPersona(s, j),
    count: s.hand.length,
    melds: s.melds,
    winningHand: g.outcome?.seat === j ? s.hand : null,
  }));
  return {
    joined: true,
    turnKey: turnKey(g),
    seat: i,
    round: g.round,
    dealer: g.dealer,
    turn: g.turn,
    phase: g.phase,
    wall: g.wall.length,
    seats,
    hand: [...me.hand].sort((a, b) => a - b),
    drawn: g.turn === i ? g.drawn : null,
    river: g.river,
    lastPlay: g.lastPlay,
    claims: g.pending && !g.pending.answers[i] ? g.pending.offers[i] : [],
    claimUntil: g.pending?.until ?? null,
    canWin:
      g.phase === "discard" &&
      g.turn === i &&
      winning(me.hand, me.melds.length),
    outcome: g.outcome,
    history: g.history,
    lastRoast: g.lastRoast,
  };
}
