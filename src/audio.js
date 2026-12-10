import { request } from "./network.js";
let context,
  musicGain,
  voiceGain,
  musicBuffer,
  musicNode,
  voiceNode,
  current = null,
  tableId = null,
  played = "",
  busyKey = "",
  generation = 0,
  firstState = true,
  unlocking = false,
  utterance = null;
export let voiceOn = localStorage.getItem("mk-voice") !== "off";
export let musicOn = localStorage.getItem("mk-music") !== "off";
let update = () => {};
export function onAudioState(cb) {
  update = cb;
}
export const unlocked = () => context?.state === "running";
function volume(level) {
  if (musicGain && context)
    musicGain.gain.setTargetAtTime(level, context.currentTime, 0.09);
}
function mix() {
  volume(!musicOn ? 0 : voiceNode || utterance ? 0.09 : 0.34);
}
function stopVoice() {
  generation++;
  busyKey = "";
  if (voiceNode) {
    voiceNode.onended = null;
    try {
      voiceNode.stop();
    } catch {}
    voiceNode = null;
  }
  if (utterance) {
    window.speechSynthesis?.cancel();
    utterance = null;
  }
  mix();
}
let loadingMusic = null;
async function startMusic() {
  if (!unlocked() || !musicOn || musicNode) return;
  try {
    loadingMusic ??= fetch("/table-music.mp3")
      .then((r) => {
        if (!r.ok) throw Error("Music unavailable");
        return r.arrayBuffer();
      })
      .then((bytes) => context.decodeAudioData(bytes))
      .catch((e) => {
        loadingMusic = null;
        throw e;
      });
    musicBuffer = await loadingMusic;
    if (!musicOn || musicNode || !unlocked()) return;
    musicNode = context.createBufferSource();
    musicNode.buffer = musicBuffer;
    musicNode.loop = true;
    musicNode.connect(musicGain);
    musicNode.start();
    mix();
  } catch {
    /* The game remains playable if audio is unavailable. */
  }
}
export async function unlock() {
  if (unlocking) return;
  unlocking = true;
  try {
    if (!context) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      context = new AC();
      musicGain = context.createGain();
      voiceGain = context.createGain();
      musicGain.gain.value = 0;
      voiceGain.gain.value = 1;
      musicGain.connect(context.destination);
      voiceGain.connect(context.destination);
    }
    if (context.state !== "running") await context.resume();
    startMusic();
    maybePlay();
    update();
  } catch {
  } finally {
    unlocking = false;
  }
}
export function toggleMusic() {
  musicOn = !musicOn;
  localStorage.setItem("mk-music", musicOn ? "on" : "off");
  if (musicOn) {
    unlock();
    startMusic();
  }
  mix();
  update();
}
export function toggleVoice() {
  voiceOn = !voiceOn;
  localStorage.setItem("mk-voice", voiceOn ? "on" : "off");
  if (!voiceOn) stopVoice();
  else {
    unlock();
    maybePlay();
  }
  update();
}
function deviceSpeech(r) {
  if (!window.speechSynthesis) return false;
  const u = new SpeechSynthesisUtterance(r.text);
  utterance = u;
  const voices = window.speechSynthesis.getVoices();
  u.voice =
    voices.find((v) => v.lang.toLowerCase() === "en-sg") ||
    voices.find((v) => v.lang === "en-GB") ||
    voices.find((v) => v.lang.startsWith("en")) ||
    null;
  u.lang = "en-SG";
  u.pitch = r.speaker === "uncle" ? 0.83 : r.speaker === "jia" ? 1.13 : 1;
  u.rate = r.speaker === "uncle" ? 0.97 : 1.04;
  u.onend = u.onerror = () => {
    if (utterance === u) {
      utterance = null;
      mix();
      update();
    }
  };
  mix();
  window.speechSynthesis.speak(u);
  return true;
}
const stamp = (r) => tableId + ":" + r.seq;
let cached = null,
  latestPlay = true;
const savedClips = new Map();
function clipBytes(path) {
  if (!savedClips.has(path))
    savedClips.set(
      path,
      fetch(path)
        .then((r) => {
          if (!r.ok) throw Error("Voice clip unavailable");
          return r.arrayBuffer();
        })
        .catch((e) => {
          savedClips.delete(path);
          throw e;
        }),
    );
  return savedClips.get(path);
}
export function preload(file) {
  clipBytes(file).catch(() => {});
}
async function say(r, force = false) {
  if (!voiceOn || !unlocked() || !r || document.hidden) return;
  const key = stamp(r);
  if (!force && (played === key || busyKey === key)) return;
  if (
    (!latestPlay && !force) ||
    (!["ready", "asset", "device"].includes(r.audio) && !force)
  )
    return;
  stopVoice();
  const token = generation;
  busyKey = key;
  try {
    if (r.audio === "ready" || r.audio === "asset") {
      if (cached?.key !== key) {
        let bytes;
        if (r.audio === "asset") bytes = (await clipBytes(r.file)).slice(0);
        else {
          const reply = await request({
            action: "voice",
            id: tableId,
            seq: r.seq,
          });
          bytes = Uint8Array.from(atob(reply.data), (c) =>
            c.charCodeAt(0),
          ).buffer;
        }
        const buffer = await context.decodeAudioData(bytes);
        if (token !== generation) return;
        cached = { key, buffer };
      }
      if (
        token !== generation ||
        !voiceOn ||
        document.hidden ||
        (!latestPlay && !force)
      )
        return;
      const node = context.createBufferSource();
      voiceNode = node;
      node.buffer = cached.buffer;
      node.connect(voiceGain);
      node.onended = () => {
        if (voiceNode === node) {
          voiceNode = null;
          mix();
          update();
        }
      };
      mix();
      node.start();
    } else {
      if (!deviceSpeech(r)) throw Error("Device voice unavailable");
    }
    played = key;
  } catch {
    if (token === generation && voiceOn && !document.hidden && deviceSpeech(r))
      played = key;
  } finally {
    if (token === generation) {
      busyKey = "";
      update();
    }
  }
}
function maybePlay() {
  if (current) say(current);
}
export function observeRoast(id, roast, isLatest = true) {
  latestPlay = isLatest;
  tableId = id;
  if (firstState) {
    firstState = false;
    if (roast) played = stamp(roast);
  }
  if (!roast) return;
  if (!current || current.seq !== roast.seq) {
    stopVoice();
    cached = null;
  }
  current = roast;
  maybePlay();
}
export async function replay() {
  if (!current) return;
  if (!voiceOn) toggleVoice();
  await unlock();
  await say(current, true);
}
export const audioPlaying = () => !!(voiceNode || utterance);
export const canReplay = () =>
  !!current && ["ready", "asset", "device"].includes(current.audio);
export function clack() {
  if (!unlocked() || !voiceOn) return;
  for (let i = 0; i < 2; i++) {
    const o = context.createOscillator(),
      v = context.createGain(),
      t = context.currentTime + i * 0.035;
    o.type = "triangle";
    o.frequency.setValueAtTime(820 - i * 150, t);
    o.frequency.exponentialRampToValueAtTime(190, t + 0.05);
    v.gain.setValueAtTime(0.11, t);
    v.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    o.connect(v).connect(context.destination);
    o.start(t);
    o.stop(t + 0.07);
  }
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    stopVoice();
    context?.suspend().catch(() => {});
  } else if (context) {
    unlock();
  }
});
