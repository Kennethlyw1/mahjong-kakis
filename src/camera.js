import { request, videoChannel } from "./network.js";
let room = null,
  self = null,
  local = null,
  opening = false,
  options = null,
  iceExpires = 0;
let changed = () => {},
  notify = () => {},
  roster = new Set();
const relays = new Map();
let frameTimer = null,
  feed = null,
  canvas = null,
  frameBusy = false,
  frameSeq = 0;
const channels = new Map(),
  outbound = new Map(),
  inbound = new Map(),
  streams = new Map(),
  queued = new Map();
export const ownCameraOn = () => !!local;
export const isOpening = () => opening;
export const streamFor = (peer) =>
  peer === self
    ? local
    : streams.get(peer) || relays.get(peer)?.stream || relays.get(peer)?.url;
export const relayOnly = (peer) => !streams.has(peer) && relays.has(peer);
export const onCameraState = (fn, report) => {
  changed = fn;
  notify = report;
};
const pcMap = (direction) => (direction === "out" ? outbound : inbound);
function closeConnection(peer, direction) {
  const map = pcMap(direction),
    entry = map.get(peer);
  if (entry) {
    entry.pc.onconnectionstatechange = null;
    entry.pc.onicecandidate = null;
    entry.pc.ontrack = null;
    entry.pc.close();
    map.delete(peer);
    queued.delete(entry.call);
  }
  if (direction === "in" && streams.delete(peer)) changed();
}
function clearRelay(peer) {
  const r = relays.get(peer);
  if (!r) return;
  clearTimeout(r.expiry);
  r.stream?.getTracks().forEach((t) => t.stop());
  relays.delete(peer);
  changed();
}
// A small private, live JPEG relay keeps blocked-NAT tables connected until direct WebRTC is ready.
async function transmitFrames() {
  if (
    frameBusy ||
    !local ||
    !feed?.videoWidth ||
    !channels.get(self)?.ready ||
    document.hidden
  )
    return;
  const audience = [...roster].filter(
    (p) =>
      p !== self &&
      channels.get(p)?.ready &&
      outbound.get(p)?.pc.connectionState !== "connected",
  );
  if (!audience.length) return;
  frameBusy = true;
  try {
    canvas.width = 240;
    canvas.height = Math.round((240 * feed.videoHeight) / feed.videoWidth);
    canvas.getContext("2d").drawImage(feed, 0, 0, canvas.width, canvas.height);
    const jpg = canvas.toDataURL("image/jpeg", 0.52);
    await channels
      .get(self)
      ?.api.send({ kind: "frame", audience, seq: ++frameSeq, jpg });
  } catch {
  } finally {
    frameBusy = false;
  }
}
function startRelay() {
  if (feed) return;
  feed = document.createElement("video");
  feed.autoplay = true;
  feed.muted = true;
  feed.playsInline = true;
  feed.srcObject = local;
  feed.play().catch(() => {});
  canvas = document.createElement("canvas");
  frameTimer = setInterval(transmitFrames, 320);
}
async function readFrame(peer, m) {
  if (
    !Array.isArray(m.audience) ||
    !m.audience.includes(self) ||
    typeof m.jpg !== "string" ||
    m.jpg.length > 70000 ||
    !m.jpg.startsWith("data:image/jpeg;base64,") ||
    streams.has(peer)
  )
    return;
  let view = relays.get(peer);
  if (!view) {
    const surface = document.createElement("canvas");
    surface.width = 240;
    surface.height = 180;
    view = { surface, stream: surface.captureStream?.(6), last: -1, url: null };
    relays.set(peer, view);
  }
  const img = new Image();
  img.src = m.jpg;
  await img.decode().catch(() => {});
  if (!img.naturalWidth || relays.get(peer) !== view || m.seq <= view.last)
    return;
  const first = view.last === -1;
  view.last = m.seq;
  view.url = m.jpg;
  if (view.surface.width !== img.width || view.surface.height !== img.height) {
    view.surface.width = img.width;
    view.surface.height = img.height;
  }
  view.surface.getContext("2d").drawImage(img, 0, 0);
  clearTimeout(view.expiry);
  view.expiry = setTimeout(() => clearRelay(peer), 6000);
  if (first) changed();
  else if (!view.stream) attach();
}
async function iceConfig() {
  if (!options || Date.now() > iceExpires) {
    iceExpires = Date.now() + 40 * 60000;
    options = request({ id: room, action: "ice" })
      .then((r) => ({ iceServers: r.iceServers }))
      .catch(() => ({
        iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
      }));
  }
  return options;
}
async function send(to, msg) {
  const ch = channels.get(self);
  if (!room || !ch?.ready || !roster.has(to)) return;
  await ch.api.send({ ...msg, to });
}
async function make(peer, direction, call) {
  const config = await iceConfig();
  if (!roster.has(peer) || !room) return null;
  closeConnection(peer, direction);
  const pc = new RTCPeerConnection(config);
  pcMap(direction).set(peer, { pc, call });
  pc.onicecandidate = (e) => {
    if (e.candidate)
      send(peer, {
        kind: "ice",
        side: direction,
        call,
        ice: e.candidate.toJSON(),
      }).catch(() => {});
  };
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === "failed") {
      closeConnection(peer, direction);
      notify("Video connection interrupted. Reconnecting…");
      if (direction === "in") send(peer, { kind: "hello" }).catch(() => {});
    }
  };
  if (direction === "in")
    pc.ontrack = (e) => {
      const stream = e.streams[0] || new MediaStream([e.track]);
      const ready = () => {
        if (inbound.get(peer)?.pc !== pc) return;
        streams.set(peer, stream);
        clearRelay(peer);
        changed();
      };
      e.track.onunmute = ready;
      if (!e.track.muted && pc.connectionState === "connected") ready();
    };
  return pc;
}
const offering = new Set();
async function offer(peer, replace = false) {
  if (!local || !roster.has(peer) || peer === self || offering.has(peer))
    return;
  const old = outbound.get(peer);
  if (old && !replace && !["failed", "closed"].includes(old.pc.connectionState))
    return;
  offering.add(peer);
  try {
    const call = crypto.randomUUID(),
      pc = await make(peer, "out", call);
    if (!pc || !local) return;
    for (const t of local.getVideoTracks()) pc.addTrack(t, local);
    await pc.setLocalDescription(await pc.createOffer());
    await send(peer, {
      kind: "offer",
      call,
      sdp: pc.localDescription.toJSON(),
    });
  } finally {
    offering.delete(peer);
  }
}
async function flush(call, pc) {
  const candidates = queued.get(call) || [];
  queued.delete(call);
  for (const c of candidates) await pc.addIceCandidate(c).catch(() => {});
}
async function receive(from, m) {
  if (!m || !roster.has(from) || from === self) return;
  if (m.kind === "frame") {
    await readFrame(from, m);
    return;
  }
  if (m.to !== self) return;
  if (m.kind === "hello") {
    if (local) await offer(from, true);
    return;
  }
  if (m.kind === "off") {
    closeConnection(from, "in");
    clearRelay(from);
    return;
  }
  if (typeof m.call !== "string" || m.call.length > 48) return;
  if (m.kind === "offer") {
    const pc = await make(from, "in", m.call);
    if (!pc) return;
    await pc.setRemoteDescription(m.sdp);
    await flush(m.call, pc);
    await pc.setLocalDescription(await pc.createAnswer());
    await send(from, {
      kind: "answer",
      call: m.call,
      sdp: pc.localDescription.toJSON(),
    });
  } else if (m.kind === "answer") {
    const e = outbound.get(from);
    if (e?.call !== m.call) return;
    await e.pc.setRemoteDescription(m.sdp);
    await flush(m.call, e.pc);
  } else if (m.kind === "ice") {
    const e = pcMap(m.side === "out" ? "in" : "out").get(from);
    if (e?.call === m.call && e.pc.remoteDescription) {
      await e.pc.addIceCandidate(m.ice).catch(() => {});
      return;
    }
    if (queued.size > 20) queued.delete(queued.keys().next().value);
    const q = queued.get(m.call) || [];
    if (q.length < 40) q.push(m.ice);
    queued.set(m.call, q);
  }
}
function handshake(peer) {
  if (peer === self || !channels.get(self)?.ready || !channels.get(peer)?.ready)
    return;
  send(peer, { kind: "hello" }).catch(() => {});
  if (local) offer(peer).catch(() => {});
}
export function syncSeats(g) {
  if (!g?.joined || !g.seats[g.seat].peer) return;
  if (room !== g.id || self !== g.seats[g.seat].peer) {
    shutdown();
    room = g.id;
    self = g.seats[g.seat].peer;
  }
  const next = new Set(
    g.seats.filter((s) => !s.bot && s.peer).map((s) => s.peer),
  );
  roster = next;
  for (const [p, ch] of channels) {
    if (!next.has(p)) {
      ch.api.close();
      channels.delete(p);
      closeConnection(p, "in");
      closeConnection(p, "out");
      clearRelay(p);
    }
  }
  // A solo player can preview their own camera before a friend joins.
  if (next.size < 2) return;
  for (const p of next) {
    if (channels.has(p)) continue;
    const ch = { ready: false, api: null };
    channels.set(p, ch);
    ch.api = videoChannel(
      room,
      p,
      (m) => receive(p, m).catch(() => {}),
      (status) => {
        ch.ready = status === "SUBSCRIBED";
        if (ch.ready) {
          if (p === self) for (const other of roster) handshake(other);
          else handshake(p);
        }
      },
    );
  }
}
export async function toggle() {
  if (opening) return;
  if (local) {
    stopLocal();
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) {
    notify("This browser cannot open a live camera.");
    return;
  }
  const expected = room;
  opening = true;
  changed();
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: "user",
        width: { ideal: 480 },
        height: { ideal: 360 },
        frameRate: { ideal: 15, max: 24 },
      },
      audio: false,
    });
    if (room !== expected || !room) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    local = stream;
    frameSeq = 0;
    startRelay();
    local.getVideoTracks()[0].onended = stopLocal;
    changed();
    for (const p of roster)
      if (p !== self && channels.get(p)?.ready) offer(p).catch(() => {});
  } catch (e) {
    notify(
      e.name === "NotAllowedError"
        ? "Camera permission was denied. You can keep playing."
        : e.name === "NotFoundError"
          ? "No camera found on this device."
          : "Could not open the camera.",
    );
  } finally {
    opening = false;
    changed();
  }
}
export function attach() {
  document.querySelectorAll("img[data-relay]").forEach((img) => {
    const url = relays.get(img.dataset.relay)?.url;
    if (url && img.src !== url) img.src = url;
  });
  document.querySelectorAll("video[data-peer]").forEach((el) => {
    const value = streamFor(el.dataset.peer),
      s = value instanceof MediaStream ? value : null;
    if (el.srcObject === s) return;
    el.muted = true;
    el.playsInline = true;
    el.srcObject = s;
    if (s) el.play().catch(() => {});
  });
}
function stopLocal() {
  if (!local) return;
  clearInterval(frameTimer);
  if (feed) {
    feed.pause();
    feed.srcObject = null;
    feed = null;
  }
  canvas = null;
  const running = local;
  local = null;
  running.getTracks().forEach((t) => {
    t.onended = null;
    t.stop();
  });
  for (const p of roster)
    if (p !== self) send(p, { kind: "off" }).catch(() => {});
  for (const p of outbound.keys()) closeConnection(p, "out");
  changed();
}
export function shutdown() {
  const hadRoom = room;
  stopLocal();
  for (const p of [...inbound.keys()]) closeConnection(p, "in");
  for (const p of [...outbound.keys()]) closeConnection(p, "out");
  for (const ch of channels.values()) ch.api?.close();
  channels.clear();
  roster.clear();
  queued.clear();
  streams.clear();
  self = null;
  room = null;
  options = null;
  for (const p of [...relays.keys()]) clearRelay(p);
  if (hadRoom) changed();
}
window.addEventListener("pagehide", shutdown);
