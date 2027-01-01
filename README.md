# BackRight

Say what you are launching and what you can spend. BackRight decides which creators to back, how much to give each one and what to expect, then changes its mind when you give it a reason to.

Built for EnCode x Live2.ai 2027, "Spend It Right".

Live app: https://back-right.vercel.app · [Demo video](docs/video/demo.mp4) · [Report (PDF)](docs/BackRight-report.pdf) · [System design](docs/design.md)

## Results on real posts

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

## How it works

```
"We are launching a sunscreen for college students and we have ₹10 lakh."
        |
   Language model ........ turns words into a brief (never into numbers)
        |
   Trend Scout ........... which topics gain or lose share in six weeks
   Influencer Intel ...... views for the creator's next post, low to high   <- trained on real posts
   Campaign Auditor ...... do the numbers look like those of similar creators?
        |
   Planner ............... the best set of creators and posts for this money
        |
   One plan, with reasons, what was given up, and what could prove it wrong
```

- **Influencer Intel** is three LightGBM models: low, middle and high. They predict a post's views relative to that creator's own recent median. The ranges are then corrected on two later months the models did not train on. Those months also guided our choice of inputs and model size; the results above come from the months after that. The trained trees run in the browser, and a test proves they match the Python model.
- **Trend Scout** is a ridge regression on each topic's weekly share of uploads. Its forecast is also an input to Influencer Intel.
- **Campaign Auditor** is an isolation forest plus five plain checks against creators of a similar size. It holds back the most unusual records and limits others to one post planned from the low end of the range. A flag is something to check, not an accusation.
- **The planner** solves a knapsack problem over rupees and creators. If a forecast moves, the plan moves.
- **The language model** reads the manager's words and phrases replies. Each change it proposes is validated, and any reply containing a figure we did not supply is thrown away. If it is unreachable, a built-in reader takes over and the app keeps working.

When the agents disagree, one rule settles it: the audit limits how much you can lose, and the forecast decides everything within that limit. The app says so whenever it happens, and the manager can overrule it.

See [docs/design.md](docs/design.md) for the full design.

## What you can do in the app

- **Say it in your own words, in 20 languages.** English, Hindi, Bengali, Marathi, Telugu, Tamil, Gujarati, Kannada, Malayalam, Punjabi, Odia, Urdu, Spanish, French, German, Portuguese, Arabic, Indonesian, Japanese and Chinese, with Urdu and Arabic laid out right to left. Both the screens and the requests you type work in each one. The translations were made with AI and have not been checked by native speakers. Without a language model key, the built-in reader understands common products and requests in these languages, not every sentence.
- **Steer the plan by hand.** Sliders and switches set the budget, number of creators, limit per creator, risk, aim and creator size. The plan is solved again after each change.
- **Switch an agent off** in the left sidebar to see the plan without it. Sections of the page can be hidden there too.
- **See what you can promise.** Drag to any number of views and read the chance of reaching it.
- **See what more or less money buys**, from a quarter of the budget to two and a half times it.
- **See everyone it compared**, by price and forecast, and try any creator by number.
- **See where topics are heading**, with the range around each six-week forecast.
- **Go back.** Every version of the plan is kept side by side.
- **A background printed from your plan.** Behind the page is a moving banknote pattern with one petal for each creator, as wide as their share of the money. It redraws when the plan changes, answers the pointer, and can be paused.
- **Save, share, print, download or listen to it.** Dark and light mode included.

There is no login on purpose. Saved plans stay in the visitor's browser and a shared link carries the request itself, so there is no account, password or personal data to protect.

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

## Reproduce the results

Needs Python 3.11 or later, about 40 GB of free disk and 16 GB of memory.

```bash
pip install -r requirements.txt
./run.sh            # download, extract, train, test, export
./run.sh analyse    # skip the download if data/interim exists
```

Results are written to `reports/`. The app's "Can I trust the forecasts?" page reads the same files.

The language model comparison is separate because it needs a person or a paid account to ask the model: `python pipeline/llm_baseline.py ask`, save the replies as `reports/llm/reply_N.txt`, then `python pipeline/llm_baseline.py score`.

## Where things are

| Path | What it is |
| --- | --- |
| `pipeline/` | Data, training, the three agents and the export to the app |
| `web/src/engine/` | The model, planner, reader and explanations that run in the browser |
| `web/src/` | The interface |
| `web/scripts/` | Tests, and the plan test against real later posts |
| `api/talk.ts` | The only server code: the call to the language model |
| `model/` | The trained trees |
| `reports/` | Every test result, as JSON |

## Data and care

Data: [YouNiverse](https://zenodo.org/record/4650046), Ribeiro and West, ICWSM 2021, CC BY 4.0. It covers English-language YouTube up to late 2019 and is not a sample of Indian creators.

Creator names, channel ids and video ids are not in this repository. Creator prices are simulated and labelled as such. Nobody was contacted.
