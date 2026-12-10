import { WINDS, tileName } from "../supabase/functions/_shared/tiles.js";
import { speakers } from "../supabase/functions/_shared/voices.js";
const escape = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const neutral = { auntie: "bot-auntie", uncle: "bot-uncle", jia: "bot-jas" };
let activeKey = "",
  until = 0,
  timer = null,
  expire = () => {};
export function onExpire(cb) {
  expire = cb;
}
function schedule(ms) {
  clearTimeout(timer);
  until = performance.now() + ms;
  timer = setTimeout(() => {
    until = 0;
    expire();
  }, ms);
}
export function replayBubble() {
  schedule(8500);
}
function activeBubble(g) {
  const r = g.lastRoast;
  if (!r || (r.round && r.round !== g.round)) {
    if (!g.lastPlay) {
      const i = g.seats.findIndex((s) => s.bot && s.persona === "auntie");
      if (i >= 0)
        return {
          speaker: "auntie",
          speakerSeat: i,
          text: "Come, sit! Discard one tile and see who kena roast.",
          intro: true,
        };
    }
    return null;
  }
  const key = g.id + ":" + r.seq;
  if (key !== activeKey) {
    activeKey = key;
    if (!r.play || r.play === g.river.length) schedule(8500);
    else until = 0;
  }
  return performance.now() < until ? r : null;
}
export function expression(g, i) {
  const p = g.seats[i];
  if (!p?.bot) return "neutral";
  if (g.outcome?.seat === i) return "win";
  const r = g.lastRoast;
  if (
    until > performance.now() &&
    r?.speakerSeat === i &&
    r.round === g.round &&
    p.persona === r.speaker
  )
    return "teasing";
  return g.phase === "discard" && g.turn === i ? "thinking" : "neutral";
}
export function portrait(p, face = "neutral") {
  const who = p.persona || "auntie";
  return face === "neutral"
    ? "/" + (neutral[who] || neutral.auntie) + ".webp"
    : "/faces/" + who + "-" + face + ".webp";
}
const slot = (i) => '<div class="railSeat" id="railSeat' + i + '"></div>';
export const railSlots = () =>
  slot(0) +
  slot(1) +
  '<div class="bubbleRow" id="bubbleRow0" hidden></div>' +
  slot(2) +
  slot(3) +
  '<div class="bubbleRow" id="bubbleRow1" hidden></div><div id="commentatorBanter" hidden></div>';
function bubbleHtml(b) {
  return (
    '<div class="speech" id="speechBubble" role="status" data-speaker="' +
    escape(b.speaker) +
    '"><p>“' +
    escape(b.text) +
    "”</p>" +
    (b.intro
      ? ""
      : '<small id="roastsource">' +
        (b.role === "commentator"
          ? "Table commentator"
          : escape(speakers[b.speaker]?.name || "Kaki")) +
        " · " +
        escape(tileName(b.tile)) +
        " · " +
        (b.source === "ai" ? "AI roast" : "House line") +
        "</small>") +
    "</div>"
  );
}
export function drawPeople(g, { streamFor, videoFace, attach }) {
  if (!g?.joined) return;
  const wrap = document.querySelector("#railGrid");
  if (!wrap.querySelector(".railSeat")) wrap.innerHTML = railSlots();
  const bubble = activeBubble(g);
  for (let i = 0; i < 4; i++) {
    const s = g.seats[i],
      me = g.seat === i,
      el = document.querySelector("#railSeat" + i),
      stream = s.peer && streamFor(s.peer);
    const wind = WINDS[(i - g.dealer + 4) % 4],
      face = expression(g, i);
    const effective =
      face !== "win" &&
      bubble?.speakerSeat === i &&
      s.bot &&
      s.persona === bubble.speaker
        ? "teasing"
        : face;
    const media = stream
      ? videoFace(s.peer, me ? "your" : s.name)
      : s.bot
        ? '<img class="railPortrait" src="' +
          portrait(s, effective) +
          '" alt="' +
          escape(s.name) +
          ", " +
          effective +
          '">'
        : '<div class="cameraStandby"><b>' +
          escape(s.name.slice(0, 1).toUpperCase()) +
          "</b><span>Camera off</span></div>";
    const speaking =
      bubble?.speakerSeat === i && s.bot && s.persona === bubble.speaker;
    const caption =
      '<div class="seatCaption"><b>' +
      escape(s.name) +
      (me ? " <small>· You</small>" : "") +
      "</b><span>" +
      wind +
      " · " +
      (s.bot ? "Bot" : "Player") +
      "</span></div>";
    const html =
      '<div class="railMedia">' +
      media +
      '<span class="railWind">' +
      wind[0] +
      "</span>" +
      (stream ? '<span class="onair">Live</span>' : "") +
      "</div>" +
      caption;
    el.dataset.me = String(me);
    el.dataset.expression = effective;
    el.dataset.bot = String(s.bot);
    el.classList.toggle("talking", !!speaking);
    el.classList.toggle("takingTurn", g.turn === i && g.phase === "discard");
    if (el.dataset.view !== html) {
      el.innerHTML = html;
      el.dataset.view = html;
    }
  }
  for (let k = 0; k < 2; k++) {
    const el = document.querySelector("#bubbleRow" + k);
    const i = bubble?.speakerSeat,
      show =
        bubble &&
        Number.isInteger(i) &&
        Math.floor(i / 2) === k &&
        g.seats[i].bot &&
        g.seats[i].persona === bubble.speaker;
    el.hidden = !show;
    if (show) {
      const html = bubbleHtml(bubble);
      el.style.setProperty("--tail", i % 2 ? "75%" : "25%");
      el.style.setProperty("--phone-tail", i * 25 + 12.5 + "%");
      if (el.dataset.view !== html) {
        el.innerHTML = html;
        el.dataset.view = html;
      }
    } else if (el.dataset.view) {
      el.replaceChildren();
      delete el.dataset.view;
    }
  }
  const desk = document.querySelector("#commentatorBanter");
  const independent =
    bubble && bubble.role === "commentator" && g.seats.every((s) => !s.bot);
  desk.hidden = !independent;
  if (independent) {
    const html =
      '<div class="commentatorHead"><img src="/faces/auntie-teasing.webp" alt=""><b>Auntie May</b></div>' +
      bubbleHtml(bubble);
    if (desk.dataset.view !== html) {
      desk.innerHTML = html;
      desk.dataset.view = html;
    }
  } else if (desk.dataset.view) {
    desk.replaceChildren();
    delete desk.dataset.view;
  }
  attach();
}
