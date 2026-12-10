import { connect, request, subscribe } from "./network.js";
import * as audio from "./audio.js";
import * as camera from "./camera.js";
import {
  drawPeople,
  expression,
  portrait,
  replayBubble,
  onExpire,
} from "./people.js";
import { category } from "../supabase/functions/_shared/pack.js";
import {
  WINDS,
  WIND_CHARS,
  tileName,
} from "../supabase/functions/_shared/tiles.js";
import { tile } from "./tiles-ui.js";
import { claimCard } from "./claim-preview.js";
const $ = (s) => document.querySelector(s);
const esc = (text) =>
  String(text ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const paths = {
  video:
    '<rect x="2" y="6" width="13" height="12" rx="2"/><path d="m15 10 6-4v12l-6-4z"/>',
  music:
    '<path d="M9 18V5l11-2v13M9 8l11-2"/><ellipse cx="6" cy="18" rx="3" ry="2.5"/><ellipse cx="17" cy="16" rx="3" ry="2.5"/>',
  users:
    '<circle cx="9" cy="8" r="3"/><path d="M2 20v-2a7 7 0 0 1 14 0v2zM16 6a3 3 0 0 1 0 6m2 2a5 5 0 0 1 4 5"/>',
  book: '<path d="M3 4q6-2 9 1 3-3 9-1v14q-6-2-9 1-3-3-9-1zM12 5v14"/>',
  sound: '<path d="M3 9h4l6-5v16l-6-5H3zM16 8q4 4 0 8m3-11q7 7 0 14"/>',
  mute: '<path d="M3 9h4l6-5v16l-6-5H3zM17 9l5 6m0-6-5 6"/>',
  discard:
    '<rect x="5" y="4" width="11" height="15" rx="2"/><path d="m10 10 11 0m-3-3 3 3-3 3"/>',
  copy: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 7V3H3v14h4"/>',
};
const icon = (name) =>
  '<svg class="ico" focusable="false" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
  paths[name] +
  "</svg>";
document
  .querySelectorAll("[data-ico]")
  .forEach((n) => (n.innerHTML = icon(n.dataset.ico)));
const button = (a, l, cls = "outline", disabled = false) =>
  '<button type="button" class="' +
  cls +
  '" data-action="' +
  a +
  '" ' +
  (disabled ? "disabled" : "") +
  ">" +
  l +
  "</button>";
const modal = $("#dialog");
let selectedClaim = null;
let game = null,
  chosen = null,
  busy = false,
  syncing = false,
  syncAgain = false,
  unsub = null,
  interval = null,
  toastTimer,
  ctx,
  paused = false;
let realtimeReady = false,
  nextSync = 0;
const readId = () => new URL(location.href).searchParams.get("table");
let id = readId(),
  primeTimer,
  primedTurn = null;
function toast(msg) {
  $("#toast").textContent = msg;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("#toast").textContent = ""), 3000);
}
function show(title, html, canClose = true) {
  $("#dialogtitle").textContent = title;
  $("#dialogbody").innerHTML = html;
  modal.setAttribute("aria-labelledby", "dialogtitle");
  modal.querySelector("[data-action=close]").hidden = !canClose;
  modal.oncancel = canClose ? null : (e) => e.preventDefault();
  if (!modal.open) modal.showModal();
}
function drawSound() {
  const voice = $("[data-action=sound]"),
    music = $("[data-action=music]"),
    replay = $("[data-action=replay]");
  voice.innerHTML = icon(audio.voiceOn ? "sound" : "mute");
  voice.title = voice.ariaLabel = audio.voiceOn
    ? "Mute spoken roasts"
    : "Enable spoken roasts";
  voice.setAttribute("aria-pressed", String(audio.voiceOn));
  music.innerHTML = icon("music");
  music.title = music.ariaLabel = audio.musicOn
    ? "Mute table music"
    : "Enable table music";
  music.setAttribute("aria-pressed", String(audio.musicOn));
  replay.disabled = !audio.canReplay();
  replay.textContent = audio.audioPlaying()
    ? "Playing · Replay"
    : "Replay roast";
}
audio.onAudioState(drawSound);
drawSound();
document.addEventListener("pointerdown", () => audio.unlock(), {
  once: true,
  capture: true,
});
document.addEventListener("keydown", () => audio.unlock(), {
  once: true,
  capture: true,
});
function wind(g, i) {
  return (i - g.dealer + 4) % 4;
}
function cameraElement(peer, cls = "") {
  return typeof camera.streamFor(peer) === "string"
    ? '<img class="' +
        cls +
        '" data-relay="' +
        esc(peer) +
        '" alt="Live camera preview">'
    : '<video class="' +
        cls +
        '" muted autoplay playsinline data-peer="' +
        esc(peer) +
        '"></video>';
}
function videoFace(peer, name) {
  return (
    '<button class="videoFace" data-action="watchcam" data-peer="' +
    esc(peer) +
    '" aria-label="Enlarge ' +
    esc(name) +
    ' camera">' +
    cameraElement(peer) +
    "<i></i></button>"
  );
}
function updateCamera() {
  const b = $("[data-action=camera]"),
    on = camera.ownCameraOn();
  b.innerHTML =
    icon("video") +
    "<span>" +
    (camera.isOpening() ? "Opening…" : on ? "Camera on" : "Camera off") +
    "</span>";
  b.setAttribute("aria-pressed", String(on));
  b.ariaLabel = on ? "Turn camera off" : "Turn camera on";
  b.disabled = camera.isOpening() || !game?.joined;
  if (game?.joined) {
    for (const [sel, offset] of [
      ["#opposite", 2],
      ["#before", 3],
      ["#after", 1],
    ])
      drawSeat($(sel), (game.seat + offset) % 4);
    drawPeople(game, {
      streamFor: camera.streamFor,
      videoFace,
      attach: camera.attach,
    });
  }
  camera.attach();
}
onExpire(() => {
  if (game?.joined) render();
});
camera.onCameraState(updateCamera, toast);
updateCamera();
function drawSeat(el, i) {
  const p = game.seats[i],
    seatWind = WINDS[wind(game, i)];
  const thinking = p.bot && game.phase === "discard" && game.turn === i;
  const photo = p.bot
    ? '<img class="avatar" src="' +
      portrait(p, expression(game, i)) +
      '" alt="">'
    : '<span class="humavatar">' + esc(p.name[0]) + "</span>";
  const html =
    '<div class="seatinfo">' +
    photo +
    '<div class="nameplate"><strong>' +
    esc(p.name) +
    "</strong><em>" +
    seatWind +
    " · " +
    (thinking ? "Thinking…" : p.bot ? "Bot" : "Kaki") +
    '</em></div></div><div class="backs" aria-label="' +
    p.count +
    ' concealed tiles">' +
    "<i></i>".repeat(p.count) +
    "</div>" +
    melds(p.melds);
  if (el.dataset.view !== html) {
    el.innerHTML = html;
    el.dataset.view = html;
  }
  el.classList.toggle("playing", game.phase === "discard" && game.turn === i);
}
function melds(items) {
  if (!items?.length) return "";
  const txt = items
    .map((m) => m.kind + " " + m.tiles.map(tileName).join(", "))
    .join(" · ");
  return (
    '<button class="meldlabel" data-action="melds" aria-label="' +
    esc(txt) +
    '">' +
    items.length +
    " open set" +
    (items.length === 1 ? "" : "s") +
    "</button>"
  );
}
function render() {
  if (!game?.joined) return;
  const g = game,
    my = g.seat,
    me = g.seats[my],
    active = g.turn === my && g.phase === "discard",
    over = g.phase === "over";
  $("#channel").textContent = "Live table";
  const humans = g.seats.filter((s) => !s.bot).length;
  const bots = 4 - humans;
  $("#seatsCount").textContent =
    humans +
    (humans === 1 ? " player" : " players") +
    (bots ? " · " + bots + (bots === 1 ? " bot" : " bots") : "");
  $("#handno").textContent = "HAND " + String(g.round).padStart(2, "0");
  drawSeat($("#opposite"), (my + 2) % 4);
  drawSeat($("#before"), (my + 3) % 4);
  drawSeat($("#after"), (my + 1) % 4);
  $(".compass b").textContent = WIND_CHARS[wind(g, g.turn)];
  $("#wall").textContent = g.wall + " tiles left";
  $(".center").classList.toggle("has-river", g.river.length > 0);
  const river = g.river.filter((r) => !r.claimed).slice(-12);
  const pool = river.map((r) => tile(r.tile, { mini: true })).join("");
  $("#pool").hidden = !river.length;
  if ($("#pool").dataset.render !== pool) {
    $("#pool").innerHTML = pool;
    $("#pool").dataset.render = pool;
  }
  const spot = $("#spotlight"),
    last = g.lastPlay;
  spot.hidden = !last && !over;
  if (last || over) {
    const key = over ? "over-" + g.round : g.round + "-" + last.turn;
    if (spot.dataset.key !== key) {
      spot.dataset.key = key;
      spot.innerHTML = over
        ? '<div class="endcard"><b>' +
          (g.outcome.draw ? "Draw" : "Hu!") +
          "</b><span>" +
          esc(
            g.outcome.draw
              ? "Wall empty"
              : g.seats[g.outcome.seat].name + " wins",
          ) +
          "</span></div>"
        : '<span class="spotface">' +
          tile(last.tile, { mini: true }) +
          "</span><span><small>Latest discard</small><b>" +
          esc(g.seats[last.seat].name) +
          "</b><em>" +
          esc(tileName(last.tile)) +
          "</em></span>";
      spot.classList.remove("fresh");
      void spot.offsetWidth;
      spot.classList.add("fresh");
    }
  }
  document.querySelector(".felt").classList.toggle("started", !!last);
  document.querySelector(".felt").classList.toggle("my-turn", active);
  $("#mywind").textContent = WINDS[wind(g, my)][0];
  $("#ownname").textContent = ["East kaki", "You"].includes(me.name)
    ? "Your hand"
    : me.name + " · You";
  $("#turntag").textContent = over
    ? "Hand complete"
    : g.claims.length
      ? "Your call"
      : active
        ? "Your turn"
        : "Waiting";
  // Keep the drawn tile separate from the sorted rack, even if there is an identical tile.
  const hand = [...g.hand];
  if (g.drawn !== null && g.drawn !== undefined && hand.includes(g.drawn)) {
    hand.splice(hand.indexOf(g.drawn), 1);
    hand.push(g.drawn);
  }
  if (chosen !== null && hand[chosen.index] !== chosen.tile) chosen = null;
  const rack = hand
    .map((t, index) =>
      tile(t, {
        button: true,
        index,
        selected: chosen?.index === index,
        disabled: !active || busy,
        drawn: g.drawn != null && index === hand.length - 1,
      }),
    )
    .join("");
  const focused = document.activeElement?.dataset.index;
  if ($("#rack").dataset.render !== rack) {
    $("#rack").innerHTML = rack;
    $("#rack").dataset.render = rack;
    if (focused != null)
      $('#rack [data-index="' + focused + '"]')?.focus({ preventScroll: true });
  }
  $("#mymelds").innerHTML = melds(me.melds);
  let message = "",
    moves = "";
  if (over) {
    message = g.outcome.draw
      ? "<b>The wall is empty.</b> A draw!"
      : '<b class="won">' +
        esc(g.seats[g.outcome.seat].name) +
        (g.outcome.seat === my ? " win" : " wins") +
        "!</b> " +
        (g.outcome.selfDraw ? "Self-draw." : "Claimed the discard.");
    moves =
      button("result", "Show hand", "outline") +
      button("deal", "Deal again", "red", busy);
  } else if (g.claims.length) {
    message =
      "<b>Your call.</b> " +
      esc(tileName(g.lastPlay.tile)) +
      " from " +
      esc(g.seats[g.lastPlay.seat].name) +
      ".";
    const hasMeld = g.claims.some((c) => c.kind !== "hu");
    const cards = g.claims
      .map((c, i) =>
        c.kind === "hu"
          ? ""
          : claimCard(c, i, g.lastPlay.tile, selectedClaim === i, busy),
      )
      .join("");
    const hu = g.claims.findIndex((c) => c.kind === "hu");
    const selected = g.claims[selectedClaim];
    if (hasMeld) message += " Choose a set to call.";
    moves =
      (hasMeld
        ? '<div class="claimGrid" role="group" aria-label="Available sets">' +
          cards +
          "</div>"
        : "") +
      '<div class="claimActions">' +
      button("pass", "Pass", "outline", busy) +
      (hu >= 0 ? button("claim-hu", "Hu!", "red", busy) : "") +
      (hasMeld
        ? button(
            "confirm-claim",
            selected
              ? "Confirm " + (selected.kind === "pong" ? "Pong" : "Chow")
              : "Confirm set",
            "red",
            busy || !selected,
          )
        : "") +
      "</div>";
  } else if (active) {
    message = chosen
      ? '<span class="discardCheck"><span aria-hidden="true">' +
        tile(chosen.tile, { mini: true }) +
        "</span><span><small>Selected tile</small><b>" +
        esc(tileName(chosen.tile)) +
        "</b></span></span>"
      : "<b>Your turn.</b> Select a tile to discard.";
    moves =
      (g.canWin ? button("hu", "Hu!", "red", busy) : "") +
      button(
        "discard",
        icon("discard") + "Discard tile",
        "red",
        chosen === null || busy,
      );
  } else {
    message =
      g.phase === "claim"
        ? "<b>Checking claims…</b>"
        : "<b>" +
          esc(g.seats[g.turn].name) +
          "’s turn.</b> " +
          (g.seats[g.turn].bot
            ? 'Choosing a discard<span class="thinkingdots" aria-hidden="true"><i></i><i></i><i></i></span>'
            : "Waiting for a discard.");
    moves = "";
  }
  if ($("#instruct").dataset.view !== message) {
    $("#instruct").innerHTML = message;
    $("#instruct").dataset.view = message;
  }
  $(".controls").classList.toggle("claiming", g.claims.length > 0);
  if ($("#moves").dataset.view !== moves) {
    const focusedAction =
      $("#moves").contains(document.activeElement) &&
      document.activeElement.dataset.action;
    $("#moves").innerHTML = moves;
    $("#moves").dataset.view = moves;
    if (focusedAction)
      [...$("#moves").querySelectorAll("button")]
        .find((b) => b.dataset.action === focusedAction)
        ?.focus({ preventScroll: true });
  }
  const clock = $("#claimclock");
  clock.hidden = !g.claims.length;
  if (g.claims.length && clock.dataset.deadline !== String(g.claimUntil)) {
    clock.dataset.deadline = String(g.claimUntil);
    const remain = Math.max(0, g.claimUntil - Date.now());
    clock.innerHTML = '<i style="animation-duration:' + remain + 'ms"></i>';
  }
  audio.observeRoast(
    id,
    g.lastRoast
      ? { ...g.lastRoast, audio: g.lastRoast.audio || "device" }
      : null,
    !g.lastRoast?.play ||
      (g.lastRoast.play === g.river.length && g.lastRoast.round === g.round),
  );
  drawPeople(g, {
    streamFor: camera.streamFor,
    videoFace,
    attach: camera.attach,
  });
  drawSound();
}
function apply(next) {
  if (!next.joined) {
    game = next;
    joinForm();
    return;
  }
  if (game?.joined && next.id === game.id && next.revision < game.revision)
    return;
  if (game?.joined && next.id === game.id && next.revision === game.revision) {
    $("#channel").textContent = "Live table";
    return;
  }
  if (
    game?.turnKey !== next.turnKey ||
    game?.id !== next.id ||
    !next.claims.length
  )
    selectedClaim = null;
  game = next;
  id = next.id;
  camera.syncSeats(game);
  updateCamera();
  if (game.phase === "claim" || game.seats[game.turn].bot)
    nextSync = Math.min(nextSync, Date.now() + 1100);
  render();
}
async function sync() {
  if (paused || document.hidden || !id || !game?.joined) return;
  if (syncing || busy) {
    syncAgain = true;
    return;
  }
  syncing = true;
  try {
    do {
      syncAgain = false;
      const next = await request({ id, action: "sync" });
      if (!busy) apply(next);
    } while (syncAgain && !busy);
  } catch {
    $("#channel").textContent = "Reconnecting…";
  } finally {
    syncing = false;
  }
}
function watch() {
  unsub?.();
  clearInterval(interval);
  unsub = subscribe(id, sync, (ready) => {
    realtimeReady = ready;
  });
  // The server clock advances bots and abandoned seats. Polling also heals missed events.
  interval = setInterval(() => {
    if (!game?.joined || document.hidden) return;
    const botTurn = game.phase === "discard" && game.seats[game.turn].bot;
    const delay = botTurn
      ? 1200
      : !realtimeReady
        ? 2800
        : game.phase === "claim"
          ? 4000
          : 18000;
    if (Date.now() >= nextSync) {
      nextSync = Date.now() + delay;
      sync();
    }
  }, 600);
}
async function play(action, payload = {}) {
  if (busy || !game?.joined) return;
  busy = true;
  render();
  try {
    const next = await request({
      id,
      action,
      revision: game.revision,
      turnKey: game.turnKey,
      ...payload,
    });
    if (action === "leave") {
      paused = true;
      camera.shutdown();
      unsub?.();
      clearInterval(interval);
      location.assign("/");
      return;
    }
    if (action === "discard" || action === "hu" || action === "claim")
      audio.clack();
    chosen = null;
    apply(next);
  } catch (e) {
    if (e.state) apply(e.state);
    toast(e.message);
  } finally {
    busy = false;
    render();
    if (syncAgain) sync();
  }
}
function joinForm() {
  if (game?.full) {
    show(
      "Table full",
      "<p>All four seats are taken. You can start another table with three bots.</p>" +
        button("new", "Start a table", "red"),
      false,
    );
    return;
  }
  show(
    "Take a seat",
    '<p>Join the hand in progress. A bot will pass its tiles to you.</p><form id="join"><label for="nickname">Your nickname</label><input id="nickname" type="text" maxlength="18" required placeholder="e.g. Mei" autocomplete="nickname"><p class="error" id="joinerr" role="alert"></p><div class="buttonrow"><button class="red">Join table</button>' +
      button("new", "Start my own table", "textbtn") +
      "</div></form>",
    false,
  );
  $("#join").onsubmit = async (e) => {
    e.preventDefault();
    e.submitter.disabled = true;
    try {
      const name = $("#nickname").value.trim();
      const next = await request({ action: "join", id, name });
      localStorage.setItem("mk-name", name);
      modal.close();
      apply(next);
      watch();
    } catch (err) {
      $("#joinerr").textContent = err.message;
      e.submitter.disabled = false;
    }
  };
}
async function init() {
  try {
    await connect();
    const next = id
      ? await request({ action: "sync", id })
      : await request({
          action: "create",
          name: localStorage.getItem("mk-name") || "East kaki",
        });
    id = next.id;
    const u = new URL(location.href);
    u.searchParams.set("table", id);
    history.replaceState(null, "", u);
    apply(next);
    if (next.joined) watch();
  } catch (e) {
    $("#channel").textContent = "Connection needed";
    show(
      "Take a seat",
      "<p>" +
        esc(e.message) +
        '</p><div class="buttonrow">' +
        button("retry", "Retry connection", "red") +
        (id ? button("new", "Start a new table", "outline") : "") +
        "</div>",
      false,
    );
  }
}
function invite() {
  if (!game?.joined) {
    toast("Join a table to invite your kakis.");
    return;
  }
  const n = game.seats.filter((p) => !p.bot).length;
  show(
    "Invite your kakis",
    "<p>" +
      n +
      ' of 4 seats taken. A friend can replace a bot and play straight away.</p><label for="inviteurl">Table link</label><input id="inviteurl" type="text" readonly value="' +
      esc(location.href) +
      '"><div class="buttonrow">' +
      button("copy", icon("copy") + "Copy link", "red") +
      (navigator.share ? button("share", "Share…") : "") +
      "</div>",
  );
}
function rules() {
  show(
    "How to play",
    '<p><b>Singapore house rules · Quick hand</b></p><ol class="rules"><li>Draw automatically on your turn. Tap one tile to select it, then tap it again or choose <b>Discard tile</b>. Tap the discard pile to inspect all four rivers.</li><li>Make four sets and a pair. A set is three identical tiles or three consecutive numbers of one suit. Seven distinct pairs also wins.</li><li>Call <b>Pong</b> for three of a kind. <b>Chow</b> a sequence from the player before you. Each set shows your two tiles and the marked discard. Choose a set, then confirm it within 18 seconds.</li><li>Call <b>Hu!</b> to win. Hu takes priority over pong, then chow. Tied claims go to the nearest player in turn order.</li></ol><p>136 tiles, no flowers, kongs or scoring. Bots at the table take turns roasting other players. At a four-human table, Auntie May is the commentator. Turn on Camera in the player panel to share live video. Tap a camera to enlarge it. Roasts appear as speech bubbles from the speaker. Bot faces change as they think, tease, or win. The music and voice buttons above the table control them separately. Bots fill empty seats. After 95 seconds away, a bot takes over your hand.</p>' +
      button("close", "Got it", "red"),
  );
}
function settings() {
  if (!game?.joined) return;
  show(
    "Table settings",
    '<form id="rename"><label for="newname">Your nickname</label><input type="text" id="newname" maxlength="18" required value="' +
      esc(game.seats[game.seat].name) +
      '"><div class="buttonrow"><button class="outline">Save nickname</button></div></form><h3>At this table</h3><div class="peoplelist">' +
      game.seats
        .map(
          (s, i) =>
            "<div><b>" +
            esc(s.name) +
            "</b><small>" +
            WINDS[wind(game, i)] +
            " · " +
            (s.bot ? "Bot" : i === game.seat ? "You" : "Friend") +
            "</small></div>",
        )
        .join("") +
      '</div><div class="buttonrow">' +
      button("leavecheck", "Leave table", "textbtn") +
      "</div>",
  );
  $("#rename").onsubmit = async (e) => {
    e.preventDefault();
    const name = $("#newname").value.trim();
    if (!name) return;
    await play("rename", { name });
    if (game.seats[game.seat].name === name) {
      localStorage.setItem("mk-name", name);
      modal.close();
      toast("Nickname saved");
    }
  };
}
document.addEventListener("click", async (e) => {
  const b = e.target.closest("button");
  if (!b || b.disabled) return;
  if (b.dataset.tile != null) {
    if (
      chosen?.index === Number(b.dataset.index) &&
      chosen.tile === Number(b.dataset.tile) &&
      game.turn === game.seat
    ) {
      await play("discard", { tile: chosen.tile });
      return;
    }
    chosen = { index: Number(b.dataset.index), tile: Number(b.dataset.tile) };
    render();
    clearTimeout(primeTimer);
    const t = chosen.tile,
      turn = game.turnKey,
      kind = game.river.some((d) => d.tile === t)
        ? "repeat"
        : t >= 27
          ? "honor"
          : "number";
    for (const role of ["auntie", "uncle", "jia"])
      audio.preload("/voices/" + role + "-" + category(t, kind) + ".mp3");
    if (primedTurn !== turn)
      primeTimer = setTimeout(() => {
        primedTurn = turn;
        request({ id, action: "prime", tile: t }).catch(() => {});
      }, 220);
    return;
  }
  const a = b.dataset.action;
  if (a === "rules") rules();
  else if (a === "settings") settings();
  else if (a === "invite") invite();
  else if (a === "close") modal.close();
  else if (a === "retry") {
    modal.close();
    init();
  } else if (a === "new") location.assign("/");
  else if (a === "sound") audio.toggleVoice();
  else if (a === "music") audio.toggleMusic();
  else if (a === "replay") {
    replayBubble();
    render();
    await audio.replay();
  } else if (a === "camera") await camera.toggle();
  else if (a === "watchcam") {
    const peer = b.dataset.peer,
      p = game.seats.find((s) => s.peer === peer);
    if (p && camera.streamFor(peer)) {
      show(
        p.name + " · Live camera",
        cameraElement(peer, "bigVideo") +
          '<p class="source">Video only · ' +
          (camera.relayOnly(peer) ? "Live preview relay" : "Direct camera") +
          "</p>",
      );
      camera.attach();
    }
  } else if (a === "copy") {
    try {
      await navigator.clipboard.writeText(location.href);
      b.textContent = "Copied!";
    } catch {
      $("#inviteurl").select();
      toast("Select and copy the table link");
    }
  } else if (a === "share") {
    try {
      await navigator.share({
        title: "Mahjong Kakis",
        text: "Come, take a seat!",
        url: location.href,
      });
    } catch {}
  } else if (a === "discard" && chosen)
    await play("discard", { tile: chosen.tile });
  else if (a === "deal" || a === "hu") await play(a);
  else if (a?.startsWith("preview-")) {
    const i = Number(a.slice(8));
    if (game.claims[i] && game.claims[i].kind !== "hu") {
      selectedClaim = i;
      render();
    }
  } else if (a === "pass" || a === "confirm-claim" || a === "claim-hu") {
    const choice =
      a === "claim-hu"
        ? game.claims.findIndex((c) => c.kind === "hu")
        : selectedClaim;
    if (Date.now() >= game.claimUntil) {
      await sync();
      return;
    }
    if (a === "pass" || game.claims[choice])
      await play("claim", { choice: a === "pass" ? -1 : choice });
  } else if (a === "history")
    show(
      "Table log",
      '<ol class="log">' +
        (game?.history || [])
          .map((line) => "<li>" + esc(line) + "</li>")
          .join("") +
        "</ol>",
    );
  else if (a === "river") {
    const piles = game.seats
      .map((s, i) => {
        const records = game.river.filter((r) => r.seat === i);
        return (
          '<section class="pile"><b>' +
          esc(s.name) +
          "</b><small>" +
          WINDS[wind(game, i)] +
          " · " +
          records.length +
          ' discarded</small><div class="tilelist">' +
          records
            .map(
              (r) =>
                '<span class="' +
                (r.claimed ? "called" : "") +
                '">' +
                tile(r.tile, { mini: true }) +
                "</span>",
            )
            .join("") +
          "</div></section>"
        );
      })
      .join("");
    show(
      "Discard pile",
      piles + '<small class="muted">Faded tiles were claimed.</small>',
    );
  } else if (a === "melds")
    show(
      "Open sets",
      "<div>" +
        game.seats
          .filter((s) => s.melds.length)
          .map(
            (s) =>
              "<p><b>" +
              esc(s.name) +
              "</b><br>" +
              s.melds
                .map(
                  (m) => esc(m.kind) + ": " + m.tiles.map(tileName).join(", "),
                )
                .join("<br>") +
              "</p>",
          )
          .join("") +
        "</div>",
    );
  else if (a === "result") {
    const s = game.seats[game.outcome?.seat];
    show(
      "Hand result",
      s
        ? "<p><b>" +
            esc(s.name) +
            " wins</b> · " +
            (game.outcome.selfDraw ? "Self-draw" : "Claimed discard") +
            '</p><div class="tilelist winning">' +
            [...s.winningHand]
              .sort((a, b) => a - b)
              .map((t) => tile(t, { mini: true }))
              .join("") +
            "</div>" +
            s.melds
              .map(
                (m) =>
                  '<div class="tilelist">' +
                  m.tiles.map((t) => tile(t, { mini: true })).join("") +
                  "</div>",
              )
              .join("")
        : "<p>The wall ran out. This hand is a draw.</p>",
    );
  } else if (a === "leavecheck")
    show(
      "Leave this table?",
      '<p>A bot will take over your seat. Your kakis can keep playing.</p><div class="buttonrow">' +
        button("leave", "Leave table", "red") +
        button("close", "Stay") +
        "</div>",
    );
  else if (a === "leave") await play("leave");
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) sync();
});
window.addEventListener("online", sync);
init();
