import { speakers } from "./voices.js";
import { tileName } from "./tiles.js";
const api = "https://api.openai.com/v1/";
async function openai(key, path, body, timeout) {
  const r = await fetch(api + path, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeout),
  });
  if (!r.ok) throw Error("Provider returned " + r.status);
  return r;
}
export async function writeRoast(key, roast) {
  if (!key) return;
  try {
    const speaker = speakers[roast.speaker];
    const r = await openai(
      key,
      "chat/completions",
      {
        model: "gpt-4o-mini",
        temperature: 1,
        max_tokens: 64,
        messages: [
          {
            role: "system",
            content:
              "You are " +
              speaker.name +
              " at a friendly Singapore mahjong table. " +
              speaker.style +
              " Say one funny conversational Singlish line under 18 words about the tile just discarded. Use natural local vocabulary and a specific punchline. Tease the move; avoid personal attacks. No stage directions, quotation marks or emojis.",
          },
          {
            role: "user",
            content:
              "Just discarded " +
              tileName(roast.tile) +
              ". " +
              (roast.kind === "repeat"
                ? "This tile appeared before in the river."
                : "It is the newest tile in the river."),
          },
        ],
      },
      9500,
    );
    const text = (await r.json()).choices?.[0]?.message?.content?.trim();
    if (text) {
      roast.text = text.slice(0, 220);
      roast.source = "ai";
    }
  } catch {
    /* A busy provider leaves the contextual house line on the table. */
  }
}
export async function speakRoast(key, roast) {
  const s = speakers[roast.speaker];
  const r = await openai(
    key,
    "audio/speech",
    {
      model: "gpt-4o-mini-tts",
      voice: s.voice,
      input: roast.text,
      response_format: "mp3",
      instructions:
        "Speak the given line in natural, lively Singaporean English (Singlish), as if at a friendly mahjong table in Singapore. " +
        s.style +
        " Use local cadence. Do not add any other words.",
    },
    20000,
  );
  const bytes = new Uint8Array(await r.arrayBuffer());
  if (!bytes.length || bytes.length > 600000)
    throw Error("Invalid speech clip");
  let str = "";
  for (let i = 0; i < bytes.length; i += 8192)
    str += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(str);
}
