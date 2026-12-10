// Maintainer-only build step for the instant commentary pack.
import { pack } from "../_shared/pack.js";
import { speakRoast } from "../_shared/roast.js";
Deno.serve(async (req: Request) => {
  const key = Deno.env.get("BANTER_BUILD_KEY"),
    speechKey = Deno.env.get("OPENAI_API_KEY");
  if (!key || req.headers.get("x-banter-build-key") !== key)
    return new Response("Forbidden", { status: 403 });
  if (!speechKey) return new Response("Speech key missing", { status: 503 });
  const { speaker, kind } = await req.json();
  const text =
    Object.hasOwn(pack, speaker) &&
    Object.hasOwn(pack[speaker as keyof typeof pack], kind)
      ? pack[speaker as keyof typeof pack][kind as keyof typeof pack.uncle]
      : null;
  if (!text) return new Response("Unknown pack entry", { status: 400 });
  try {
    return Response.json({
      data: await speakRoast(speechKey, { speaker, text }),
    });
  } catch {
    return new Response("Speech unavailable", { status: 502 });
  }
});
