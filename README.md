<p align="center"><a href="https://back-right.vercel.app"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/hero-dark.svg"><img src="docs/readme/hero-light.svg" alt="BackRight. Say what you are launching and what you can spend. Get one plan that can defend itself." width="100%"></picture></a></p>

<p align="center">
<a href="https://back-right.vercel.app"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/open-dark.svg"><img src="docs/readme/open-light.svg" alt="Open the live app" width="250"></picture></a>
<a href="docs/video/demo.mp4"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/watch-dark.svg"><img src="docs/readme/watch-light.svg" alt="Watch the demo" width="250"></picture></a>
<a href="docs/BackRight-report.pdf"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/read-dark.svg"><img src="docs/readme/read-light.svg" alt="Read the report" width="250"></picture></a>
</p>

Picking creators by fame is easy. Then the bill arrives, the views don't, and nobody can say why.

**BackRight takes one sentence and makes the call.** It decides which creators to back, how much to give each one and what to expect. Argue with it, and it plans again.

<p align="center"><a href="https://back-right.vercel.app"><img src="docs/readme/tour.gif" alt="A tour of the app: one sentence becomes a plan, a slider shows the chance of keeping a promise, an agent is switched off, the page turns Hindi, Tamil and dark, and the plan is checked against real results." width="100%"></a></p>

## It was tested on posts it had never seen

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/proof-dark.svg"><img src="docs/readme/proof-light.svg" alt="37% less forecast error than a recent average. 79.5% of posts landed inside an 80% range. 6.7 times the views of the most-followed creators for the same money, with simulated prices." width="100%"></picture>

BackRight plans as if today were 1 July 2019. Approve a plan, press **See what really happened**, and it opens those creators' real next posts and marks its own work.

> **Where it does not win.** Give the same planner plain recent averages and its plans do just as well. The trained model earns its place with sharper forecasts for each post and ranges you can trust. We would rather you heard that from us.

<details>
<summary><b>Every result, including the ones that hurt</b></summary>
<br>

Trained on posts before May 2019, tested on 34,17,893 posts by 89,716 creators from July to September 2019.

| Check | Result |
| --- | --- |
| Against the creator's recent average | 37.0% less error (95% interval 36.4 to 37.5) |
| Against the median of their last ten posts, the toughest simple rule | 19.5% less error (18.9 to 20.1) |
| The same two, for a plan made before there is a title | 30.5% and 11.2% less error |
| Against a language model's guess | too close to call without a title: average miss 2.32 times against Gemini's 2.31 on 199 posts. Once the title is known ours falls to 2.05, but Gemini was not shown titles |
| 80% range for one post | holds 79.5% of real results |
| 80% range for a whole plan | holds 79% of real results |
| Plans against the most-followed creators, same money | 6.7 times the views, won 96% of 756 plans |
| Plans against the same planner fed recent averages | no clear difference: 1.00 times the views (0.95 to 1.05) |

The last row is a real limit. Most of the gain over famous creators comes from buying by views, price and fit. The trained model adds better single-post forecasts and ranges you can plan around.

</details>

## One sentence in, one plan out

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/flow-dark.svg"><img src="docs/readme/flow-light.svg" alt="You say one sentence. Trend Scout, Influencer Intel and Campaign Auditor read the evidence. The planner turns it into one plan. Push back and it plans again." width="100%"></picture>

**When the agents disagree, one rule settles it.** The audit limits how much you can lose, and the forecast decides everything within that limit. The app says so whenever it happens, and you can overrule it.

**The language model never supplies a number.** It turns your words into a brief and phrases replies. A reply with a figure we did not supply is thrown away.

<details>
<summary><b>What is inside each agent</b></summary>
<br>

- **Influencer Intel** is three LightGBM models: low, middle and high. They predict a post's views relative to that creator's own recent median. The ranges are then corrected on two later months the models did not train on. Those months also guided our choice of inputs and model size; the results above come from the months after that. The trained trees run in the browser, and a test proves they match the Python model.
- **Trend Scout** is a ridge regression on each topic's weekly share of uploads. Its forecast is also an input to Influencer Intel.
- **Campaign Auditor** is an isolation forest plus five plain checks against creators of a similar size. It holds back the most unusual records and limits others to one post planned from the low end of the range. A flag is something to check, not an accusation.
- **The planner** solves a knapsack problem over rupees and creators. If a forecast moves, the plan moves.
- **The language model** reads the manager's words and phrases replies. Each change it proposes is validated, and any reply containing a figure we did not supply is thrown away. If it is unreachable, a built-in reader takes over and the app keeps working.

The full design is in [docs/design.md](docs/design.md).

</details>

## Try to break it

Open the [live app](https://back-right.vercel.app) and type one of these. No login, no setup.

| Say this | And watch |
| --- | --- |
| `We are launching a sunscreen for college students and we have ₹10 lakh.` | one sentence become a costed plan |
| `Cut the budget to 6 lakh` | who drops out, and what it costs you |
| `I need 50 lakh views` | it work back to the budget that would take |
| `We are launching a shampoo. I need 50 lakh views.` | it start from the result and find the budget |
| `Why not C645?` | it try the famous name, and show you the damage |
| `बजट 5 लाख कर दो` | it follow you into Hindi |
| Switch off **Influencer Intel** on the left | what the plan looks like without the trained model |
| **See what really happened**, after you approve | the forecast meet real views |

## Look closer

- **The background is your plan.** That flower is not decoration. It has one petal for each creator, as wide as their share of the money. Change the plan and it redraws itself.
- **What can you promise your boss?** Drag to any number of views and read the chance of reaching it.
- **What would more money buy?** See the plan at a quarter of the budget, or at two and a half times it.
- **Need a certain number of views?** Set the target and how sure you must be, and it finds about the smallest budget that gets there.
- **What if someone says no?** Each creator has a stand-in, paid for only with the money they free up.
- **What if things go wrong?** See the plan after a 20% price rise, a budget cut, or your biggest creator letting you down.
- **When does it all go out?** A launch calendar spaces the posts, marks the day to stop and check, and exports to Google Calendar, Outlook or Apple Calendar.
- **Ready to reach out?** Copy an invitation for any creator. Nothing is sent for you.
- **How hard should you bargain?** Open a creator to see the most their post is worth to this plan. Type a real quote and it plans again.
- **Who else was there?** Every creator it compared is on one map, by price and forecast. Try any of them by number.
- **Where are topics heading?** Six-week forecasts, each with its range.
- **Changed your mind?** Every version of the plan is kept side by side.
- **Take it with you.** Save, share by link, print, download, or have it read aloud.

**It speaks 20 languages:** English, हिन्दी, বাংলা, मराठी, తెలుగు, தமிழ், ગુજરાતી, ಕನ್ನಡ, മലയാളം, ਪੰਜਾਬੀ, ଓଡ଼ିଆ, اردو, Español, Français, Deutsch, Português, العربية, Bahasa Indonesia, 日本語 and 中文. The translations were made with AI and have not been checked by native speakers. Without a language model key, the built-in reader understands common products and requests in these languages, not every sentence.

**There is no login on purpose.** Saved plans stay in the visitor's browser and a shared link carries the request itself, so there is no account, password or personal data to protect.

## Run the app

Needs Node 22.

```bash
cd web
npm ci
npm run dev
```

To use a language model locally, set `LLM_API_KEY`, and if needed `LLM_BASE_URL` and `LLM_MODEL` for any OpenAI-compatible service. Without a key the built-in reader is used.

To deploy, import the repository into Vercel. `vercel.json` has the settings. For the language model, choose one:

- Free: create a key in Google AI Studio and set `LLM_API_KEY`, `LLM_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai` and `LLM_MODEL=gemini-3.8-flash`.
- Vercel AI Gateway: no key to set, but the Vercel account needs a card on file.

<details>
<summary><b>Rebuild every number from the raw data</b></summary>
<br>

Needs Python 3.11 or later, about 40 GB of free disk and 16 GB of memory.

```bash
pip install -r requirements.txt
./run.sh            # download, extract, train, test, export
./run.sh analyse    # skip the download if data/interim exists
```

Results are written to `reports/`. The app's "Can I trust the forecasts?" page reads the same files.

The language model comparison is separate because it needs a person or a paid account to ask the model: `python pipeline/llm_baseline.py ask`, save the replies as `reports/llm/reply_N.txt`, then `python pipeline/llm_baseline.py score`.

</details>

<details>
<summary><b>Where things are</b></summary>
<br>

| Path | What it is |
| --- | --- |
| `pipeline/` | Data, training, the three agents and the export to the app |
| `web/src/engine/` | The model, planner, reader and explanations that run in the browser |
| `web/src/` | The interface |
| `web/scripts/` | Tests, and the plan test against real later posts |
| `api/talk.ts` | The only server code: the call to the language model |
| `model/` | The trained trees |
| `docs/readme/` | The moving pictures on this page, and the script that draws them |
| `reports/` | Every test result, as JSON |

</details>

## Data and care

Data: [YouNiverse](https://zenodo.org/record/4650046), Ribeiro and West, ICWSM 2021, CC BY 4.0. It covers English-language YouTube up to late 2019 and is not a sample of Indian creators.

Creator names, channel ids and video ids are not in this repository. Creator prices are simulated and labelled as such. Nobody was contacted.

<p align="center"><sub>Built for EnCode x Live2.ai 2027, "Spend It Right".</sub></p>
