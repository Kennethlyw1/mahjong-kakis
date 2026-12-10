# Mahjong Kakis

Play a quick hand of mahjong with friends. Empty seats get decision-making bots, and virtual kakis roast discards aloud in Singlish. With four humans, Auntie May takes over as the table commentator.

**[Play Mahjong Kakis](https://mahjong-kakis.polishedpatio.chatgpt.site)**

## Try it

1. Open the game. You are dealt a playable hand alongside three bots.
2. Select a tile, then **Discard tile**. The first tap enables browser audio. The music quiets while a roast plays.
3. Choose **Invite kakis** and open the link in another browser or phone. Enter a nickname to replace a bot. Each person sees their own concealed hand.
4. **Camera off** lets you opt into live video. Tap a camera portrait for a larger view. The music and speaker buttons have separate controls.

## House rules

The wall has 136 tiles. Draws are automatic. A winning hand has four sets and a pair, or seven distinct pairs. Claim **Pong** for a triplet, **Chow** a sequence from the previous player, or **Hu** to win. Players have 18 seconds to claim. Win outranks pong, which outranks chow. Equal claims go to the next eligible player in turn order. This quick format omits kongs, flowers, scoring and wagering.

Bots consider pairs, nearby tiles and visible discards. They take about two to five seconds to choose a discard. Friends inherit the bot's current hand. Leaving frees a seat immediately. If a player disappears, the table replaces them after 95 seconds of inactivity while someone is watching.

## How multiplayer works

- **Supabase Anonymous Auth** identifies each visitor across reloads.
- **Postgres** stores the wall, hands, seats, claims and discards. Client roles cannot read the concealed state directly.
- The **table Edge Function** validates membership and moves, arbitrates claims, runs bots, and returns a seat-specific view. Compare-and-swap revisions prevent duplicate moves during concurrent requests.
- **Supabase Realtime** publishes per-table revisions to seated players under RLS. Clients fetch their own views after an update. Heartbeats advance bot turns, expire claims and recover missed updates.
- **WebRTC** sends camera video directly between players, with private Supabase Broadcast channels for connection negotiation. Camera capture is opt-in and video-only. If a direct media path is unavailable, a low-frame-rate preview travels through the same private, members-only channels. The app never saves camera video.
- **OpenAI** prepares Singlish lines and matching voices for tile choices and caches them privately in Supabase. A voiced house line is immediately available when a new cue is still being generated. The UI identifies the speaker, tile and line source. A late recording cannot replace a newer discard.
- The table score is an original 136 BPM instrumental. Its reproducible renderer is in `scripts/score.py`. Generated art and prevoiced clips ship with the frontend. The tile faces use public-domain FluffyStuff artwork and a regional White Dragon. Attribution and font licenses are in `licenses/`.

## Run and test

Requires Node 22 or later.

```sh
npm ci
npm test
npm run dev
```

Open `http://localhost:3000`. The frontend's `public/config.json` contains the public URL and publishable key for the hackathon project. Running against this configuration creates real tables on the live backend.

```sh
npm run build
npx playwright install chromium
npm run test:live
```

The browser suite defaults to the deployed HTTPS game. Set `APP_URL` to test another instance, `CHROMIUM_PATH` to select an installed Chromium, and `QA_DIR` to save screenshots. It uses independent desktop and mobile-sized browser contexts, simulated video devices, real Supabase sessions and actual Web Audio playback. It checks direct media frames, camera shutoff, synchronized roasts, shared moves, persistence and bot backfill.

## Use your own Supabase project

1. Enable anonymous sign-ins under **Authentication → Providers**.
2. Use the Supabase CLI to link your project and apply the versioned migrations in `supabase/migrations/` with `supabase db push`.
3. Put `OPENAI_API_KEY` in **Edge Functions → Secrets**. This enables additional generated text and voices. The included voiced pack can play immediately.
4. Run `supabase functions deploy table`. The function validates the caller's bearer token with Supabase Auth. Its server-side service key never enters the frontend.
5. Set `public/config.json` to your project URL and public publishable key. Run `npm run build` and serve `dist/` over HTTPS. Static hosting is sufficient.
6. For video on restrictive networks, configure a Cloudflare Realtime TURN key with `TURN_KEY_ID` and `TURN_API_TOKEN` in Edge Function secrets. The server supplies short-lived ICE credentials only to seated players. Direct connections use STUN when TURN is unavailable. The private preview relay also works when a network blocks direct media.

The optional `prepare-banter` function is a maintainer tool for generating the bundled audio pack. It requires a separately configured `BANTER_BUILD_KEY`. The game uses the `table` function at runtime.

The player panel sits to the right of the desktop table and below the tiles on phones. Turn on your camera to replace your seat portrait with live video. A roast appears in a speech bubble beside the speaking bot. Each bot has thinking, teasing and winning portraits. At a four-human table, Auntie May speaks from her own commentator badge.
