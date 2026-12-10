import { createClient } from "@supabase/supabase-js";
let client;
export async function connect() {
  const r = await fetch("/config.json", { cache: "no-store" });
  if (!r.ok) throw Error("Cannot reach the table server.");
  const cfg = await r.json();
  if (!cfg.url || !cfg.key)
    throw Error("This site needs a Supabase project URL and publishable key.");
  client = createClient(cfg.url, cfg.key);
  const { data, error } = await client.auth.getSession();
  if (error) throw error;
  if (!data.session) {
    const { error } = await client.auth.signInAnonymously();
    if (error) throw error;
  }
}
export async function request(body) {
  let data, status;
  if (client) {
    const result = await client.functions.invoke("table", { body });
    status = result.error?.context?.status || 200;
    data = result.error
      ? await result.error.context?.json?.().catch(() => null)
      : result.data;
    if (result.error && !data)
      throw Error("Could not connect to the Supabase table.");
  }
  if (status >= 400) {
    const err = Error(data?.error || "This move could not be saved.");
    err.state = data?.joined ? data : null;
    throw err;
  }
  return data;
}
export function subscribe(id, refresh, onStatus) {
  if (!client) return () => {};
  const channel = client
    .channel("table-" + id)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "mahjong_updates",
        filter: "id=eq." + id,
      },
      refresh,
    )
    .subscribe((s) => {
      onStatus(s === "SUBSCRIBED");
      if (s === "SUBSCRIBED") refresh();
    });
  return () => client.removeChannel(channel);
}
export function videoChannel(room, peer, onMessage, onStatus) {
  const channel = client.channel("mkcam:" + room + ":" + peer, {
    config: { private: true, broadcast: { self: false, ack: true } },
  });
  channel
    .on("broadcast", { event: "camera" }, ({ payload }) => onMessage(payload))
    .subscribe(onStatus);
  return {
    send: (payload) =>
      channel.send({ type: "broadcast", event: "camera", payload }),
    close: () => client.removeChannel(channel),
  };
}
