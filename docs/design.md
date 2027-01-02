# System design

## Principles

1. **Decide, then explain.** The manager gets a plan first and can question it. There is no search form.
2. **Every figure has a source.** Forecasts come from the trained models, facts from the data, budgets and quotes from the manager. Prices are simulated and say so.
3. **One answer.** Three agents feed one plan. Their disagreements are shown only where they changed it.

## Offline: from raw posts to models

| Step | Script | Output |
| --- | --- | --- |
| Download and verify | `download.py` | raw YouNiverse files |
| Extract, hash ids, drop names | `extract.py` | posts and weekly channel history |
| Inputs known before each post | `features.py` | one row per post, built in 16 groups of channels to fit in 16 GB |
| Influencer Intel | `train.py` | three quantile models, range corrections, test report |
| Trend Scout | `trend.py` | six-week topic forecasts |
| Campaign Auditor | `audit.py` | isolation forest and five checks: status and reasons per creator |
| Pack for the app | `export.py` | JSON files |

### Time

Models train on posts from January 2018 to April 2019. May and June 2019 set the width of the ranges. The app treats 1 July 2019 as today. Later posts are used only for testing and for the reveal after a plan is approved; the app does not load them before that.

### Prediction target

The target is log10(views) minus the creator's median log10(views) over their previous ten posts, which answers "how will this do compared with their usual posts?" directly.

A plan is made before any title exists, so the title is hidden in part of the training rows. One set of models then serves three moments: planning, a typed title, and a post that is ready to go live. Each has its own range correction.

The strongest inputs say how a creator's earlier posts did when they were like this one: same title words, same opening, same topic, format, category or length. Uploads carry a date but no time, so posts from the same day never inform each other.

Views are lopsided: a few posts go far beyond the rest. The middle case ignores that chance, so the planner spends by expected views, worked out from the low, middle and high forecasts with Swanson's rule (30%, 40%, 30%). Of thirteen ways to value a post, this did best on plans dated May and June 2019, 5% ahead of using recent averages. The leading few were too close to separate, so we took the one that needs no extra model. Earlier versions of the planner had already been run on the later dates; those runs prompted the work but were not used to choose.

### Ranges

The 10th and 90th percentile models give a first range. It is then widened or tightened by split conformal correction for each audience size. A plan's total is simulated from its posts, allowing for the measured tendency of one creator's posts to miss in the same direction.

Picking the best-looking creators also picks some the model overrates, so raw totals came out too high and too narrow. `plan-range.ts` measured by how much on 852 plans dated May and June, and the app shifts and widens totals to match. On July to September plans the corrected 80% range held 79% of the time.

### Creator pool

Creators qualify if they were active in the 60 days before today, had 10,000 to 30 lakh followers and post mostly about one of the named topics. The pool is then drawn at random within each topic, so nobody is included for having done well.

## Online: from a sentence to a plan

1. `talk.ts` sends the manager's words to `api/talk.ts` and gets back a list of changes to the brief. `reader.ts` validates them. A rupee figure is accepted only if the manager said it.
2. `planner.ts` finds each creator's best topic and format for the brief, using the trained trees in `model.ts`.
3. Worth of a post = expected views (moved towards the low end for a careful manager, the high end for a bold one) x fit with the brief x (1 + forecast growth of its topic). Fit combines how closely the topic suits the product with how much of the creator's work is on suitable topics.
4. A grouped knapsack picks creators and 1 to 3 posts each, in steps of ₹500, with a limit on the share any one creator can take.
5. `colleague.ts` writes the reasons from the same numbers. "Why not this creator?" is answered by forcing them in, planning again and reporting what changed.
6. In a creator's panel, a typed title gives a new forecast. Past titles are shipped only as hashed words with the average result of the posts that used them.
7. "What each agent changed" is measured the same way: the plan is solved again with that agent switched off.
8. The app asks a question only if the answer would move at least a quarter of the money. It finds out by planning with each possible answer.
9. Working back from a target searches budgets up to ₹1 crore and solves the plan at each one. More money can occasionally lower the likely total, because the planner maximises suitable views rather than all views, so the answer is "about" the smallest budget.
10. A stand-in is found by solving only the gap a creator leaves, with everyone else fixed. The highest price worth paying is found by raising one creator's price until the plan drops them.
11. A number followed by "views" or "likes" is a target, never money, unless it has a rupee sign. The same rule checks the language model's reading.
12. The stress test solves the plan again for price rises and budget cuts, because a manager would. A creator who never posts is not replaced there, so it shows the full loss.
13. The launch calendar is a rule, not a model: first posts in week one, later ones after two weeks or the creator's usual gap, whichever is longer. Forecasts cover about 120 days of views, so the checkpoint says to expect much less by then.

## Screens

- **Languages.** Every sentence is an English template with named values, in `phrases.ts`. `public/lang/xx.txt` holds one line per template, and only the chosen language is downloaded. Numbers and dates follow the language. Requests typed in another language go to the language model as they are; the built-in reader first maps known product, audience and command words to English with `words.ts`. Tests check that every language is complete, that every value survives translation, and that nine sample requests are understood in all 20.
- **Agent switches.** Switching an agent off solves the plan again without its evidence. Without Influencer Intel, each creator's recent average takes over as the forecast.
- **What you can promise.** A smooth curve through the plan's low, middle and high totals gives the chance of reaching any number.
- **Background.** One WebGL shader in `Backdrop.tsx` draws engraved lines like those on a banknote. Petal widths are each creator's share of the spend and colours match the plan's topics. It lowers its own resolution on slow computers, stops when the tab is hidden, stays still for people who ask for reduced motion, and is replaced by plain paper where WebGL is missing. Charts keep clear paper under them.
- **Saving and sharing.** Plans are kept in the browser's own storage. A link carries the brief, and the plan is solved again when it opens, so no account or database is needed.

## Settling disagreements

| Situation | What happens |
| --- | --- |
| Strong forecast, audit says hold | Off the plan until checked. The manager can vouch for them. |
| Strong forecast, audit says check | One post at most, planned from the low end of the range |
| Topic fading, creator strong | Its value is cut by the forecast drop. It stays if it still wins |
| Topic growing, its creators poor value | Gets nothing, and the app says so |
| Manager disagrees with a forecast | Their adjustment is applied and the plan is solved again |

## If something fails

- Language model slow, down or over its limit: the built-in reader and written explanations take over for a minute, then it is tried again.
- Language model invents a figure: the reply is discarded and the planner's own wording is shown.
- Creator data does not load: the app says so and asks for a reload.

## What we learned and kept

- Trend forecasts improve single-post forecasts by less than 0.1%. We kept them for what they are good at, which is weighing topics, and say so in the app.
- The planner does as well on real views when fed plain recent averages. The trained model earns its place through better single-post forecasts and honest ranges, not through a bigger total. See the report.
