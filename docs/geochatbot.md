# GeoChatBot

GeoChatBot is the question field of the atlas. It takes questions about the map in English and Turkish, typed, spoken or as a click on the map, and answers with a sentence, a chart and a map view.

It uses no language-model API. A classifier trained for this map finds out what is asked, and ordinary code counts the answer in the map data. Both run in the browser. A typed question therefore never leaves the device, and every number can be traced to a file. The drawback is that a wording far from the training questions may be misread.

## How a question becomes a computation

```mermaid
flowchart TB
    Q["Question<br/>And in 2019?"] --> P["Find places and years<br/>1,338 names"]
    P --> M["Replace them<br/>by placeholders"]
    M --> C["Classifier<br/>19 intents"]
    T["Turn before<br/>Arnavutköy, loss_amount"] --> C
    C --> R["Rules fill the gaps<br/>loss_amount, Arnavutköy, 2019"]
    T --> R
    R --> F["Tool counts<br/>239 ha"]
    D["Map data"] --> F
    F --> A["Sentence, chart, map view"]
```

1. Places are looked up in a list of 1,338 names: the 39 districts, 1,274 villages, neighborhoods and lakes from OpenStreetMap, 14 well-known sites, the 10 largest loss patches and the motorway. Turkish case endings are removed first, so "Beykoz'da" becomes Beykoz. One wrong letter is forgiven, in long names two.
2. Years can be single, a range, or an expression such as "since 2020" or "in the last five years". They are resolved to the summers from 2013 to 2026.
3. The classifier sees the question with placeholders for names and years. In this way it learns the form "how much did PLACE lose in YEAR" once for all districts. It chooses between 19 intents, among them `loss_amount`, `loss_when`, `loss_rank`, `loss_to` (what stands there now), `regrowth`, `landcover`, `accuracy` and `out_of_scope`.
4. In a conversation the intent of the turn before is one more input of the classifier. A follow-up that names no place or no year takes over the earlier one.
5. One of eight functions, called tools here, counts the answer and writes the sentence.

| Tool | Example | Answer |
|---|---|---|
| `tree_loss` | How much has Pendik lost since 2020? | 209 ha between 2020 and 2025, with the peak in 2021 |
| `rank_loss` | Which district lost the most trees? | Arnavutköy with 4,023 ha, then Şile and Eyüpsultan |
| `rank_tree_cover` | Which district has the most forest? | Çatalca with 83,432 ha in summer 2026 |
| `compare_places` | Compare Şile and Beykoz | 1,523 ha (2.4%) and 622 ha (2.5%) |
| `land_cover` | How much farmland is there in Silivri? | 45,176 ha in 2013 and 38,218 ha in 2026, with a note that single summers vary |
| `read_point` | What happened here? (after a click) | land cover of 14 summers, year of loss and NBR of that pixel |
| `show_on_map` | Compare 2013 and 2026 at the airport | both summers side by side, with a handle between them |
| `explain` | How accurate is the map? | the test results of the classifiers and of the random sample |

Totals of the province, the districts and the motorway strip were counted in advance from the 30 m maps ([`annual.json`](../site/data/annual.json)). For a village, a site or a box drawn on the map the browser does the counting, on a copy of the maps with 60 m pixels. A name without an outline stands for a circle of 2 km, and the answer says so.

After the first question, which loads the data, an answer takes a few milliseconds on a laptop.

## Training

The classifier is a multinomial logistic regression ([`14_bot_intents.py`](../src/14_bot_intents.py)). Its 9,000 inputs are sequences of two to five letters, words, pairs of words, the intent of the turn before, and a list of concepts that ties English and Turkish words of the same meaning together. With weights stored in 8 bits the whole model is a file of 366 KB, [`intents.json`](../site/assets/intents.json).

It learned from 2,943 different single questions and 600 short conversations. The files in [`data/bot`](../data/bot) hold 2,988 single questions (1,468 English, 1,520 Turkish), 45 of which repeat another one once names and years are replaced. Some of the conversations were corrected after the training. They were written and labeled by language models in separate sessions. No question comes from a real user.

## Blind tests

An answer counts as correct only if intent, places and years are all right.

| Test | Single questions | Follow-up questions |
|---|---|---|
| Cross-validation in five parts, on the training questions | 84.8% | 85.0% |
| First test, first run | 146 of 152 | 8 of 24 |
| Second test, one run on a frozen version | 74 of 76 (95% interval 90.9 to 99.3%) | 51 of 60 (73.9 to 91.9%) |

The first test showed that GeoChatBot lost the thread in a conversation. The 600 conversations were written after it. The new version was then frozen and received 136 questions it had never seen, once. In 135 of 136 cases the answer came in the language of the question.

Some training conversations and rules were corrected after that run. The version in this repository reaches 147 of 152 and 21 of 24 on the first test, which by then was no longer blind.

Three of the eleven errors in the second test:

| Question | What went wrong |
|---|---|
| What does a plot of land cost around here these days? | Taken for a question about a clicked point |
| How often does the map flag tree loss where nothing actually happened? | Answered with the largest loss patches in place of the accuracy |
| How much forest has Bakırköy lost? -> Sorry, I meant how much it still has. | The loss was repeated |

All questions, expected readings and outcomes are in [`results/chatbot`](../results/chatbot).

## What it declines

These are replies of the published version, shortened after the first sentence:

| Question | Reply |
|---|---|
| Was it burnt? | *The map cannot tell a fire from cutting.* Then follow the facts the map has about the place |
| What will happen in 2035? | *That is outside the subject of this map.* The same reply goes to questions about other provinces and other subjects |
| How much forest did Gebze lose? | *No place called "Gebze" was found.* The town lies in the neighboring province |
| How much was lost in 2026? | *Losses first seen in summer 2026 are not counted yet, because a loss has to show in two summers in a row.* |
| How many trees were cut in Beykoz? | *The map measures area, it does not count single trees.* Then follow the hectares |

If the most likely intent stays below a probability of 0.28 and the question names neither a place nor a year, GeoChatBot says that it did not understand and offers three questions to choose from.

<p align="center">
  <img src="../assets/screens/refusals.jpg" width="320" alt="Conversation panel. To the question whether the forest was burnt GeoChatBot answers that the map cannot tell a fire from cutting and lists what stands on the land in 2026. To the question about 2035 it answers that this is outside the subject of the map.">
</p>

## Speech

The microphone uses the speech recognition of the browser. In most browsers that is a service of the vendor, so spoken questions, unlike typed ones, may leave the device. The live site reads its answers aloud from recordings of a synthetic voice, which are not part of this repository. How well speech is recognized was not measured.

## Limits

- The test questions come from language models, and real visitors may ask differently.
- A misspelled short name can slip through. "ne kadar orman gitti şiledee" (how much forest went in Şile, with a typing error) is answered for the whole province.
- Each question leads to one tool. A combined condition such as "loss on steep slopes near a lake" is beyond it.

## Where the code is

| Part | File |
|---|---|
| Reading of questions, tools, sentences | [`site/assets/bot.js`](../site/assets/bot.js) |
| Counting in circles and boxes | [`site/assets/core.js`](../site/assets/core.js) |
| Microphone, reading aloud | [`site/assets/ear.js`](../site/assets/ear.js), [`site/assets/voice.js`](../site/assets/voice.js) |
| Training | [`src/14_bot_intents.py`](../src/14_bot_intents.py) with `bot_mask.mjs` |
| Tests | [`src/16_bot_eval.mjs`](../src/16_bot_eval.mjs), `bot_rules_cv.mjs` |
