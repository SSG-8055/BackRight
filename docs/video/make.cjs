/**
 * Records the demo video from the running app, with captions.
 *   cd web && npm run build && npx vite preview --port 4173      (in another terminal)
 *   node docs/video/make.cjs out.mp4                              (needs playwright and ffmpeg)
 */
const { chromium } = require("playwright");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const PACE = +(process.env.PACE ?? 1); // 0.2 for a quick rehearsal
const out = process.argv[2] ?? "demo.mp4", URL_ = "http://localhost:4173";
const FRAME = `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:Anek;src:url(/demo-font.woff2);font-weight:100 800;font-stretch:75% 125%}
body{margin:0;background:#1b2440;overflow:hidden;font-family:Anek,"Noto Sans",sans-serif}
iframe{border:0;width:1536px;height:760px;transform:scale(1.25);transform-origin:0 0;position:absolute;left:0;top:0}
#cap{position:absolute;left:0;right:0;top:950px;height:130px;display:grid;place-items:center;background:#1b2440;color:#fff;font-size:37px;font-weight:500;text-align:center;padding:0 90px;line-height:1.2}
#card{position:absolute;inset:0;background:#1b2440;color:#fff;display:grid;place-content:center;gap:22px;text-align:center;transition:opacity .6s;z-index:5}
#card h1{font-size:120px;font-stretch:122%;font-weight:750;margin:0}#card p{font-size:42px;margin:0;max-width:1300px;line-height:1.3}
#cur,#card{pointer-events:none}
#cur{position:absolute;width:34px;height:34px;left:900px;top:600px;transition:left .7s ease,top .7s ease;z-index:4}
</style><iframe src="/"></iframe><div id="cap"></div><svg id="cur" viewBox="0 0 24 24"><path d="M4 2v18l5-5 3 7 3-1-3-7h7z" fill="#1b2440" stroke="#fff" stroke-width="1.6"/></svg>
<div id="card"><h1></h1><p></p></div>`;

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "demo-"));
  const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  page.setDefaultTimeout(8000);
  await page.route("**/demo.html", (r) => r.fulfill({ contentType: "text/html", body: FRAME }));
  await page.route("**/demo-font.woff2", (r) => r.fulfill({ path: path.join(__dirname, "../report/anek.woff2") }));
  await page.route("**/api/talk", (r) => r.fulfill({ status: 503, body: "{}" })); // the built-in reader, so every take is the same
  await page.goto(URL_ + "/demo.html");
  const app = page.frameLocator("iframe");
  const card = (h, p) => page.evaluate(([h, p]) => { const c = document.querySelector("#card"); c.style.opacity = h ? 1 : 0; if (h) { c.children[0].textContent = h; c.children[1].textContent = p; } }, [h, p]);
  const say = (t) => page.evaluate((t) => { document.querySelector("#cap").textContent = t; }, t);
  const wait = (s) => page.waitForTimeout(s * 1000 * PACE);
  const see = async (l, block = "center") => { await l.evaluate((e, block) => e.scrollIntoView({ behavior: "smooth", block }), block); await wait(0.9); };
  const point = async (l) => {
    let b = await l.boundingBox();
    if (b.y < 0 || b.y + b.height > 790) { await see(l); b = await l.boundingBox(); }
    const x = b.x + Math.min(b.width / 2, 160), y = b.y + b.height / 2;
    await page.evaluate(([x, y]) => { const c = document.querySelector("#cur").style; c.left = x + "px"; c.top = y + "px"; }, [x, y]);
    await wait(0.85);
    return [x, y];
  };
  const click = async (l) => { const [x, y] = await point(l); await page.mouse.click(x, y); };
  const type = async (t) => { const box = app.locator("textarea, .talk input").last(); await click(box); await box.pressSequentially(t, { delay: 42 * PACE }); await wait(0.5); await click(app.locator(".talk button", { hasText: /Send|Plan it/ })); };

  await card();
  await app.locator(".intro .scene h1").waitFor();

  const cdp = await page.context().newCDPSession(page), frames = [];
  cdp.on("Page.screencastFrame", (f) => { frames.push([f.metadata.timestamp, f.data]); cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {}); });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, everyNthFrame: 1 });
  const began = Date.now() / 1000;

  await say("Which creators should get your money, and what will you get back? The site opens by explaining itself.");
  await wait(12.5);
  await click(app.locator(".steer .main"));
  await say("Meera runs marketing for a sunscreen brand. All they have is a product and a rough idea.");
  await type("We have a new sunscreen for college students. Who should we pay?");
  await app.locator(".river").waitFor();
  await say("One plan, not a list of names. It says what it assumed and asks only what matters.");
  await wait(4);
  await click(app.locator(".ask button").first()); await wait(1.5);
  await see(app.locator(".river"), "start");
  await say("Each thread is money. Each shape is a forecast range from a model trained on 60 lakh real posts.");
  await wait(4.5);
  await say("Why this creator? Here is the evidence. Type a title, and the forecast moves.");
  await click(app.locator(".row .who").first()); await wait(2.5);
  const title = app.locator(".titled input");
  await click(title); await title.pressSequentially("How I got clear skin in 30 days", { delay: 35 * PACE }); await wait(2.5);
  await click(app.locator(".detail .close")); await wait(0.3);
  await say("What can you safely promise your boss? Drag to a number and read the chance of reaching it.");
  const promise = app.locator("#promise input[type=range]");
  await see(promise); await point(promise);
  for (let i = 0; i < 14; i++) { await promise.press(i < 9 ? "ArrowRight" : "ArrowLeft"); await wait(0.12); }
  await wait(1.5);
  await say("Three agents, one answer. Switch one off, and see the plan without it.");
  const agent = app.locator(".side [role=switch]").nth(8);
  await see(app.locator("h1").first()); await click(agent); await wait(3); await click(agent); await wait(1.5);
  await say("Then the real world arrives: finance cuts the budget.");
  await type("Cut the budget to 6 lakh");
  await see(app.locator(".reply"), "center"); await wait(3.5);
  await say("The boss asks for the famous name. BackRight tries it and shows what it would cost.");
  await click(app.locator(".tries button", { hasText: "Why not C" })); await wait(5);
  await say("20 languages, light or dark. Even the background is printed from the plan: one petal per creator, sized by money.");
  const choose = app.locator("header select, select").first();
  await see(app.locator("h1").first()); await point(choose); await choose.selectOption("hi"); await wait(2.2);
  await click(app.locator(".top .theme, button[aria-label*='डार्क'], button[aria-label*='dark' i]").first()); await wait(1.2);
  await choose.selectOption("ta"); await wait(1.8); await choose.selectOption("en"); await wait(1);
  await say("They now know what they're buying, what they're giving up, and what could go wrong. Approved.");
  await click(app.locator("button", { hasText: /^Approve/ })); await wait(2.5);
  await say("The plan was made as if today were 1 July 2019. So we can check it against what really happened next.");
  await click(app.locator("button", { hasText: "See what really" })); await wait(5);
  await see(app.locator(".verdict"), "center"); await wait(4);
  await say("Tested on later posts: 37% less error than recent averages, and 80% ranges that hold.");
  await see(app.locator("a", { hasText: "Can I trust" }));
  await click(app.locator("a", { hasText: "Can I trust" }));
  await wait(6);
  await say("It also says where it fails: its plans only match a careful average, and it ties with Gemini before a title.");
  await see(app.locator(".proof h2", { hasText: "Its plans" }), "start"); await wait(5.5);
  await card("BackRight", "Creator names are hidden and prices are simulated. Data: YouNiverse, CC BY 4.0."); await wait(4);
  const end = Date.now() / 1000;
  await cdp.send("Page.stopScreencast");
  await browser.close();

  // a slow computer takes longer to record, so the film is fitted to two minutes
  let list = "";
  frames.forEach(([t, data], i) => {
    const f = path.join(dir, `${i}.jpg`);
    fs.writeFileSync(f, Buffer.from(data, "base64"));
    list += `file '${f}'\nduration ${Math.max(0.001, (frames[i + 1]?.[0] ?? end) - t).toFixed(4)}\n`;
  });
  fs.writeFileSync(path.join(dir, "list.txt"), list);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", path.join(dir, "list.txt"), "-vf", `setpts=PTS*${Math.min(1, 118 / (end - began)).toFixed(4)},fps=30,format=yuv420p`, "-c:v", "libx264", "-preset", "veryfast", "-crf", "24", "-movflags", "+faststart", out]);
  fs.rmSync(dir, { recursive: true });
  console.log(`${frames.length} frames, ${(end - began).toFixed(1)} seconds, ${out}`);
})().catch((e) => { console.error(e); process.exit(1); });
