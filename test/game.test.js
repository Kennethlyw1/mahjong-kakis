import test from "node:test";
import assert from "node:assert/strict";
import {
  newTable,
  tick,
  join,
  move,
  visible,
} from "../supabase/functions/_shared/game.js";
import {
  winning,
  choices,
  botDiscard,
} from "../supabase/functions/_shared/tiles.js";
import { handle } from "../supabase/functions/_shared/service.js";
test("deals 136 tiles with three bot seats and only my concealed hand visible", () => {
  const g = newTable("alice");
  assert.equal(g.wall.length, 83);
  assert.equal(g.seats.filter((s) => !s.actor).length, 3);
  const view = visible(g, 0);
  assert.equal(view.hand.length, 14);
  assert.equal(
    view.seats.some((s) => "hand" in s || "actor" in s),
    false,
  );
  assert.deepEqual(visible(g, -1), { joined: false, full: false });
});
test("recognizes four melds and a pair, seven pairs, suit boundaries and exposed sets", () => {
  assert.ok(winning([0, 1, 2, 3, 4, 5, 9, 10, 11, 27, 27, 27, 31, 31]));
  assert.ok(winning([0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6]));
  assert.ok(winning([0, 1, 2, 3, 4, 5, 27, 27, 27, 31, 31], 1));
  assert.equal(winning([7, 8, 9, 0, 1, 2, 3, 4, 5, 27, 27, 27, 31, 31]), false);
});
test("chow is available only to next seat, pong to any seat", () => {
  assert.equal(choices([1, 2], 0, 0, true)[0].kind, "chow");
  assert.equal(choices([1, 2], 0, 0, false).length, 0);
  assert.equal(choices([9, 9], 0, 9, false)[0].kind, "pong");
  assert.equal(choices([8, 9], 0, 7, true).length, 0);
});
test("human replacement takes existing bot hand, leave returns seat to a bot", () => {
  const g = newTable("a");
  const hand = [...g.seats[1].hand];
  join(g, "b", "Mei", Date.now());
  assert.deepEqual(g.seats[1].hand, hand);
  assert.throws(() => move(g, 1, "discard", { tile: hand[0] }));
  move(g, 1, "leave", {});
  assert.equal(g.seats[1].actor, null);
});
test("all four bots can finish 150 complete hands without losing or duplicating a tile", () => {
  for (let run = 0; run < 150; run++) {
    const g = newTable("a", "Dan", 0);
    g.seats[0].actor = null;
    let clock = 0;
    for (let n = 0; n < 350 && g.phase !== "over"; n++) {
      clock += 2000;
      tick(g, clock);
    }
    assert.equal(g.phase, "over");
    const all = [
      ...g.wall,
      ...g.river.filter((r) => !r.claimed).map((r) => r.tile),
      ...g.seats.flatMap((s) => [
        ...s.hand,
        ...s.melds.flatMap((m) => m.tiles),
      ]),
    ];
    assert.equal(all.length, 136);
    for (let t = 0; t < 34; t++)
      assert.equal(all.filter((v) => v === t).length, 4);
    if (!g.outcome.draw) {
      const s = g.seats[g.outcome.seat];
      assert.ok(winning(s.hand, s.melds.length));
    }
  }
});
test("bots prefer an isolated honor over a pair or connected sequence", () => {
  assert.equal(botDiscard([0, 1, 2, 4, 4, 32], []), 32);
});
test("Pong takes priority over Chow after both humans respond", () => {
  const g = newTable("a");
  join(g, "b", "Mei", 0);
  join(g, "c", "Dan", 0);
  g.seats[0].hand = [4];
  g.seats[1].hand = [2, 3];
  g.seats[2].hand = [4, 4];
  g.seats[3].hand = [];
  move(g, 0, "discard", { tile: 4 }, 1);
  assert.equal(g.phase, "claim");
  move(g, 1, "claim", { choice: 0 }, 2);
  move(g, 2, "claim", { choice: 0 }, 3);
  assert.equal(g.turn, 2);
  assert.equal(g.seats[2].melds[0].kind, "pong");
});
test("claims expire and idle seats are taken by bots", () => {
  const g = newTable("a", "Dan", 0);
  join(g, "b", "May", 0);
  g.seats[0].hand = [4];
  g.seats[1].hand = [4, 4];
  g.seats[2].hand = [];
  g.seats[3].hand = [];
  move(g, 0, "discard", { tile: 4 }, 1);
  tick(g, 19000);
  assert.equal(g.phase, "discard");
  assert.equal(g.turn, 1);
  tick(g, 100000);
  assert.equal(g.seats[1].actor, null);
});
test("stale or simultaneous duplicate discards save one move, outsiders see no hands", async () => {
  const rows = new Map();
  const db = {
    create: (id, state) =>
      rows.set(id, { revision: 0, state: structuredClone(state) }),
    get: (id) => structuredClone(rows.get(id)),
    save: (id, rev, state) => {
      if (rows.get(id).revision !== rev) return false;
      rows.set(id, { revision: rev + 1, state: structuredClone(state) });
      return true;
    },
  };
  const [, g] = await handle(db, "alice", { action: "create", name: "Dan" });
  const [, other] = await handle(db, "bob", { action: "sync", id: g.id });
  assert.equal(other.hand, undefined);
  const body = {
    id: g.id,
    action: "discard",
    revision: g.revision,
    tile: g.hand[0],
  };
  const both = await Promise.all([
    handle(db, "alice", body),
    handle(db, "alice", body),
  ]);
  assert.deepEqual(both.map(([status]) => status).sort(), [200, 409]);
  assert.equal(rows.get(g.id).state.river.length, 1);
});

test("three, two and one bots rotate only among occupied bot seats and never roast themselves", async () => {
  const { commentator } = await import(
    "../supabase/functions/_shared/roster.js"
  );
  for (let humanCount = 1; humanCount <= 3; humanCount++) {
    const g = newTable("a", "Host", 0);
    for (let i = 1; i < humanCount; i++) join(g, "actor" + i, "Player " + i, 0);
    const seen = new Set();
    for (let i = 0; i < 4 - humanCount; i++) {
      const voice = commentator(g, 0);
      assert.equal(voice.role, "bot");
      assert.equal(g.seats[voice.speakerSeat].actor, null);
      seen.add(voice.speakerSeat);
      g.lastSpeakerSeat = voice.speakerSeat;
    }
    assert.equal(seen.size, 4 - humanCount);
    for (const seat of seen) {
      const c = commentator(g, seat);
      if (c) assert.notEqual(c.speakerSeat, seat);
    }
  }
});
test("four human players always have a single independent commentator", async () => {
  const { commentator } = await import(
    "../supabase/functions/_shared/roster.js"
  );
  const g = newTable("a", "Host", 0);
  for (let i = 1; i < 4; i++) join(g, "actor" + i, "Player " + i, 0);
  for (let i = 0; i < 4; i++)
    assert.deepEqual(commentator(g, i), {
      speaker: "auntie",
      role: "commentator",
      speakerSeat: null,
    });
});
test("a bot considers its hand before it discards", () => {
  const g = newTable("a", "Host", 0);
  g.seats[0].actor = null;
  const due = g.due;
  assert.ok(due >= 2100 && due <= 5050);
  tick(g, due - 1);
  assert.equal(g.river.length, 0);
  tick(g, due);
  assert.ok(g.river.length === 1 || g.outcome);
});
