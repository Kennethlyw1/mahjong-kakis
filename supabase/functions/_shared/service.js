import {
  newTable,
  join,
  seatFor,
  move,
  tick,
  visible,
  turnKey,
} from "./game.js";
import { writeRoast, speakRoast } from "./roast.js";
import { instantLine, cueKey } from "./pack.js";
import { commentator } from "./roster.js";
import { botDiscard } from "./tiles.js";
const actions = new Set([
  "create",
  "sync",
  "join",
  "discard",
  "claim",
  "hu",
  "leave",
  "deal",
  "rename",
  "voice",
  "ice",
  "prime",
]);
function nickname(name) {
  if (typeof name !== "string" || !name.trim() || [...name.trim()].length > 18)
    throw Error("Choose a nickname of 1–18 characters.");
  return name.trim();
}
async function prepare(store, roast, key) {
  if (!key || !store.reserveCue) return;
  const cue = cueKey(roast);
  if (!(await store.reserveCue(cue))) return;
  try {
    const draft = { ...roast };
    await writeRoast(key, draft);
    if (draft.source !== "ai") return;
    const audio = await speakRoast(key, draft);
    await store.cacheLine(cue, draft.text, audio);
  } catch {
    /* The instant voiced pack covers cold or unavailable predictions. */
  }
}
function warm(store, g, tile, key, defer) {
  if (
    !defer ||
    g.phase !== "discard" ||
    !Number.isInteger(tile) ||
    !g.seats[g.turn].hand.includes(tile)
  )
    return;
  const voice = commentator(g, g.turn);
  if (!voice) return;
  const r = {
    ...voice,
    tile,
    kind: g.river.some((d) => d.tile === tile)
      ? "repeat"
      : tile >= 27
        ? "honor"
        : "number",
  };
  defer(prepare(store, r, key));
}
export async function handle(
  store,
  actor,
  body,
  { now = Date.now(), key = null, defer = null, ice = null } = {},
) {
  const { action, id } = body;
  if (!actions.has(action)) return [400, { error: "Unknown move." }];
  if (action === "create") {
    const roomId = crypto.randomUUID(),
      g = newTable(actor, nickname(body.name || "You"), now);
    await store.create(roomId, g);
    warm(store, g, botDiscard(g.seats[g.turn].hand, []), key, defer);
    return [201, { id: roomId, revision: 0, ...visible(g, 0) }];
  }
  if (typeof id !== "string" || !/^([a-f0-9]{8}-[a-f0-9-]{27})$/.test(id))
    return [400, { error: "Invalid table link." }];
  for (let attempt = 0; attempt < 5; attempt++) {
    const row = await store.get(id);
    if (!row) return [404, { error: "This table could not be found." }];
    const g = row.state;
    let i = seatFor(g, actor);
    if (i < 0 && !["sync", "join"].includes(action))
      return [403, { error: "Join the table first." }];
    if (i < 0 && action === "sync")
      return [200, { id, revision: row.revision, ...visible(g, -1) }];
    if (action === "prime") {
      if (
        i === g.turn &&
        g.phase === "discard" &&
        g.seats[i].hand.includes(body.tile)
      )
        warm(store, g, body.tile, key, defer);
      return [200, { ok: true }];
    }
    if (action === "ice")
      return [
        200,
        {
          iceServers: ice
            ? await ice()
            : [{ urls: "stun:stun.l.google.com:19302" }],
        },
      ];
    if (action === "voice") {
      if (!Number.isInteger(body.seq) || body.seq !== g.lastRoast?.seq)
        return [404, { error: "That roast has passed." }];
      const data = g.lastRoast.cacheKey
        ? await store.cueAudio(g.lastRoast.cacheKey)
        : await store.getAudio(id, body.seq);
      return data
        ? [200, { data, mime: "audio/mpeg" }]
        : [404, { error: "Voice is still warming up." }];
    }
    let changed = false;
    for (const s of g.seats) {
      if (s.actor && !s.peer) {
        s.peer = crypto.randomUUID();
        changed = true;
      }
    }
    const oldSeq = g.roastSeq;
    if (i >= 0 && now - g.seats[i].seen > 20000) {
      g.seats[i].seen = now;
      changed = true;
    }
    if (action === "sync" || action === "join")
      changed = tick(g, now) || changed;
    let roast = null;
    try {
      if (action === "join") {
        join(g, actor, nickname(body.name), now);
        i = seatFor(g, actor);
        changed = true;
      } else if (action !== "sync") {
        const stale = body.turnKey
          ? body.turnKey !== turnKey(g)
          : body.revision !== row.revision;
        if (stale && !["leave", "rename"].includes(action))
          return [
            409,
            {
              error: "The table changed. Choose your move again.",
              id,
              revision: row.revision,
              ...visible(g, i),
            },
          ];
        if (action === "rename") body.name = nickname(body.name);
        move(g, i, action, body, now);
        changed = true;
        if (action === "discard" && g.lastRoast) roast = { ...g.lastRoast };
      }
    } catch (e) {
      return [400, { error: e.message }];
    }
    if (g.roastSeq !== oldSeq) {
      roast = { ...g.lastRoast };
      const cue = cueKey(roast);
      const cached = store.cueText ? await store.cueText(cue) : null;
      g.lastRoast = cached
        ? {
            ...roast,
            text: cached,
            source: "ai",
            audio: "ready",
            cacheKey: cue,
          }
        : instantLine(roast);
    }
    if (changed && !(await store.save(id, row.revision, g))) continue;
    if (roast && defer) defer(prepare(store, roast, key));
    if (roast && g.phase === "discard" && g.seats[g.turn].actor)
      warm(store, g, botDiscard(g.seats[g.turn].hand, g.river), key, defer);
    return [
      200,
      {
        id,
        revision: row.revision + (changed ? 1 : 0),
        ...visible(g, seatFor(g, actor)),
      },
    ];
  }
  return [409, { error: "The table is busy. Try your move again." }];
}
