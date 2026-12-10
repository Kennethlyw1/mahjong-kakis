// Exercises the deployed app with two isolated sessions and simulated camera input.
import assert from "node:assert/strict";
import { readFileSync, mkdirSync } from "node:fs";
import { X509Certificate, createHash } from "node:crypto";
import { chromium } from "playwright";
const url =
  process.env.APP_URL || "https://mahjong-kakis.polishedpatio.chatgpt.site";
const args = [
  "--use-fake-ui-for-media-stream",
  "--use-fake-device-for-media-stream",
  "--disable-dev-shm-usage",
];
if (process.env.CODEX_PROXY_CERT) {
  const cert = new X509Certificate(readFileSync(process.env.CODEX_PROXY_CERT));
  const pin = createHash("sha256")
    .update(cert.publicKey.export({ type: "spki", format: "der" }))
    .digest("base64");
  args.push("--ignore-certificate-errors-spki-list=" + pin);
}
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args,
  proxy: process.env.HTTPS_PROXY
    ? { server: process.env.HTTPS_PROXY }
    : undefined,
});
const errors = [],
  frames = [],
  artifacts = process.env.QA_DIR;
if (artifacts) mkdirSync(artifacts, { recursive: true });
async function newPlayer(mobile = false) {
  const c = await browser.newContext({
    viewport: mobile
      ? { width: 390, height: 844 }
      : { width: 1400, height: 940 },
    hasTouch: mobile,
    isMobile: mobile,
    permissions: ["camera"],
  });
  await c.addInitScript(() => {
    window.audioChecks = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.buffer) {
        const data = this.buffer.getChannelData(0);
        let sum = 0;
        for (let i = 0; i < data.length; i += 16) sum += data[i] * data[i];
        window.audioChecks.push({
          duration: this.buffer.duration,
          loop: this.loop,
          rms: Math.sqrt(sum / (data.length / 16)),
          time: performance.now(),
          state: this.context.state,
        });
      }
      return start.apply(this, args);
    };
  });
  const page = await c.newPage();
  page.setDefaultTimeout(20000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("websocket", (s) =>
    s.on("framereceived", (f) => {
      if (
        String(f.payload).includes("postgres_changes") &&
        String(f.payload).includes("revision")
      )
        frames.push(1);
    }),
  );
  return page;
}
async function join(page, link, nickname) {
  await page.goto(link);
  await page.getByLabel("Your nickname").fill(nickname);
  await page.getByRole("button", { name: "Join table", exact: true }).click();
  await page.locator("#ownname").filter({ hasText: nickname }).waitFor();
}
async function discard(page) {
  await page.locator("#rack button:enabled").first().click();
  await page.locator(".discardCheck").waitFor();
  const start = await page.evaluate(() => performance.now());
  await page.getByRole("button", { name: "Discard tile" }).click();
  return start;
}
async function waitForVoice(page, after = 0) {
  await page.waitForFunction(
    (s) =>
      window.audioChecks.some(
        (x) => !x.loop && x.rms > 0.005 && x.state === "running" && x.time > s,
      ),
    after,
    { timeout: 25000 },
  );
  return page.evaluate(
    (s) => window.audioChecks.find((x) => !x.loop && x.time > s),
    after,
  );
}
async function passCalls(...pages) {
  for (const page of pages) {
    const pass = page.getByRole("button", { name: "Pass", exact: true });
    if (await pass.count()) await pass.click().catch(() => {});
  }
}
async function hasRemoteFrames(page) {
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll(".railSeat[data-me='false'] video")].some(
        (v) => v.videoWidth > 0 && v.currentTime > 0.15,
      ),
    null,
    { timeout: 30000 },
  );
}
async function shot(page, name) {
  if (artifacts)
    await page.screenshot({
      path: artifacts + "/" + name + ".png",
      fullPage: true,
    });
}
try {
  const a = await newPlayer(),
    b = await newPlayer(true);
  await a.goto(url);
  await a.locator("#rack button:enabled").first().waitFor();
  assert.equal(await a.title(), "Mahjong Kakis");
  assert.equal(await a.locator("#rack button").count(), 14);
  await shot(a, "desktop");
  await a.getByRole("button", { name: "Invite kakis" }).click();
  const link = await a.locator("#inviteurl").inputValue();
  await a.getByRole("button", { name: "Close dialog" }).click();
  await join(b, link, "Mei");
  await a.locator(".seatinfo strong").filter({ hasText: "Mei" }).waitFor();
  assert.equal(await b.locator("#rack button").count(), 13);
  assert.equal(
    await b.evaluate(
      () =>
        document.documentElement.scrollWidth <= 390 &&
        document.querySelector(".felt").getBoundingClientRect().right <= 390,
    ),
    true,
  );
  await shot(b, "mobile");
  await b.setViewportSize({ width: 320, height: 640 });
  assert.ok(await b.evaluate(() => document.documentElement.scrollWidth <= 320));
  await b.setViewportSize({ width: 390, height: 844 });
  console.log("PASS: invite, anonymous seats, responsive rack.");
  await a.getByRole("button", { name: "Turn camera on" }).click();
  await hasRemoteFrames(b);
  await b.getByRole("button", { name: "Turn camera on" }).click();
  await hasRemoteFrames(a);
  await b.locator(".railSeat[data-me='false'] .videoFace").first().click();
  await b.waitForFunction(
    () => document.querySelector(".bigVideo")?.videoWidth > 0,
  );
  await b.getByRole("button", { name: "Close dialog" }).click();
  await a.getByRole("button", { name: "Turn camera off" }).click();
  await b
    .locator(".railSeat[data-me='false'] video")
    .waitFor({ state: "detached" });
  await b.getByRole("button", { name: "Turn camera off" }).click();
  await a
    .locator(".railSeat[data-me='false'] video")
    .waitFor({ state: "detached" });
  console.log(
    "PASS: two-way camera frames, enlarged video, both cameras stopped.",
  );
  const start = await discard(a);
  const [spoken] = await Promise.all([waitForVoice(a, start), waitForVoice(b)]);
  const delay = Math.round(spoken.time - start);
  assert.ok(delay < 6500, "Spoken response took " + delay + " ms");
  await a.locator("#speechBubble[data-speaker=uncle]").waitFor();
  await a
    .locator(".railSeat.talking[data-expression=teasing] img[src*=teasing]")
    .waitFor();
  await b.locator("#speechBubble[data-speaker=uncle]").waitFor();
  assert.ok(
    await a.evaluate(() =>
      window.audioChecks.some(
        (x) => x.loop && x.duration > 25 && x.rms > 0.005,
      ),
    ),
  );
  console.log(
    "PASS: automatic voice on both clients, original music, first roast in " +
      delay +
      " ms.",
  );
  await shot(a, "roast");
  for (let i = 0; i < 25; i++) {
    await passCalls(a, b);
    if (await b.locator("#rack button:enabled").count()) break;
    await b.waitForTimeout(500);
  }
  const bStart = await discard(b);
  await waitForVoice(b, bStart);
  await a.locator("#speechBubble[data-speaker=jia]").waitFor();
  await b.reload();
  await b.locator("#ownname").filter({ hasText: "Mei" }).waitFor();
  await b.getByRole("button", { name: "Table log" }).click();
  assert.match(await b.locator(".log").innerText(), /Mei discarded/);
  await b.getByRole("button", { name: "Close dialog" }).click();
  if (process.env.FOUR_SEATS === "1") {
    const c = await newPlayer(),
      d = await newPlayer();
    await join(c, link, "Dan");
    await join(d, link, "Jin");
    const pages = [a, b, c, d];
    await a.locator("#seatsCount").filter({ hasText: "4 players" }).waitFor();
    let mover;
    for (let i = 0; i < 24 && !mover; i++) {
      await passCalls(...pages);
      for (const p of pages)
        if (await p.locator("#rack button:enabled").count()) mover = p;
      if (!mover) await a.waitForTimeout(350);
    }
    assert.ok(mover, "No active human turn");
    await discard(mover);
    await a
      .locator("#roastsource")
      .filter({ hasText: "Table commentator" })
      .waitFor();
    await a
      .locator("#commentatorBanter #speechBubble[data-speaker=auntie]")
      .waitFor();
    console.log("PASS: four humans, a single commentator.");
  }
  await b.getByRole("button", { name: "Table settings" }).click();
  await b.getByRole("button", { name: "Leave table", exact: true }).click();
  await b.getByRole("button", { name: "Leave table", exact: true }).click();
  await a
    .locator("#after .seatinfo strong")
    .filter({ hasText: "Auntie May" })
    .waitFor();
  assert.ok(frames.length, "No Supabase Realtime revision frames observed");
  assert.deepEqual(errors, []);
  console.log(
    "PASS: speaker rotation, restored seat and moves after reload, bot backfill, " +
      frames.length +
      " Realtime frames, no app exceptions.",
  );
} finally {
  await browser.close();
}
