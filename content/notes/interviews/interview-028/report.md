# Interview 28: Report

**2026-12-15, LLD.** Overall 5 of 100, No hire. Scored by sonnet; the delivery numbers are counted from the transcript, not judged.

This loop ended almost before it began. You opened with a short, unfinished sentence and then asked for the problem to be repeated, so the design work for the bakery cake pricing and template system never started. With no requirements, entities or patterns on the table, there was nothing for the interviewer to assess beyond your delivery, which was clean and steady in pace.

## Your work

- [Round 1: LLD, Design a Custom Cake Order Pricing and Template System for a Bakery Chain](/notebook/interviews/interview-028/round-1-lld): nothing was written.

The full transcript and any recordings stay in the app, on the report page of this interview, not in the Notebook.

## Rounds

| Round | Topic | Score | Verdict | Time | Hints |
| --- | --- | --- | --- | --- | --- |
| 1. LLD | Design a Custom Cake Order Pricing and Template System for a Bakery Chain | 5 | No hire | 2 min | 0 |

## Delivery

| Measure | Value | In plain words |
| --- | --- | --- |
| Pace | 152 words a minute | The healthy band is 120 to 160. |
| Fillers per 100 words (approximate) | 0 | The speech engine drops some fillers, so the true number is a little higher. |
| Hedges per 100 words | 0 | "I think", "maybe", "sort of". |
| Long pauses | 0 | Six seconds or more without saying you were thinking. |
| Time to start answering | 1.5 s | Median, from the end of the question to your first word. |
| Talk ratio | 15% | Your speaking time over everyone's. |

- You spoke at about 152 words a minute, a comfortable pace (the healthy band is 120 to 160).

## Scores

### Round 1: LLD, Design a Custom Cake Order Pricing and Template System for a Bakery Chain

| Dimension | Score (1 to 5) | Comment |
| --- | --- | --- |
| Requirements and scope | 1 | You only asked for the problem to be repeated and did not ask any clarifying questions about actors, add-ons, conflicts or scope. The interview ended after about 2 minutes with no requirements pinned down. |
| Entities and relationships | 1 | No classes, interfaces or relationships were named, so there is nothing to judge here. The Cake, decorator and template ideas were never raised. |
| SOLID and patterns | 1 | You did not mention Decorator, Prototype or any other principle or pattern, even though both were on your study list and fit this problem. |
| Extensibility | 1 | You did not discuss how new add-ons or requirements would be added, so no evidence of extensibility thinking was given. |
| Concurrency and edge cases | 1 | No edge cases were raised, such as conflicting add-ons, deep versus shallow copy, or shared template state. |
| Trade-offs | 1 | No alternatives were named or compared, so trade-offs could not be assessed. |

Strengths: You asked for the problem to be repeated rather than guessing, which shows willingness to check before starting.; Your delivery was clean, with no fillers or hedges..

To work on: Start by asking clarifying questions about actors, add-on rules, conflicts, pricing order and scope, without waiting for a prompt.; Speak your thinking aloud when given time, since silence leaves nothing to score.; Move from requirements to entities and patterns, such as a Cake interface with decorators and a clone() on templates..

## How it came across

Turn by turn, the estimate was: flat 1, uncertain 1. These are estimates from your words, with their timing, and can be wrong.

You came across as flat and a little uncertain, and this is an estimate from very little speech.

The uncertainty showed at the start, when you began a sentence and left it unfinished, and again when you asked for the problem to be repeated.

- Round 1, turn 1 (uncertain): "Hi, I like. What I'm going to do now.". You spoke over the interviewer at the start, and the sentence trailed off without a clear plan. Tip: Let the interviewer finish, then open with one clear sentence such as "I'll start by clarifying the requirements."
- Round 1, turn 3 (curious): "Tell me the question of the problem which I'm going to solve.". You asked for the problem to be repeated, which was a reasonable check but came without any follow-up questions. Tip: After hearing the problem again, restate it in your own words and ask your first clarifying question straight away.

## Next

1. Practise opening with a one-minute plan: restate the problem, then ask about actors, add-on rules, conflicts, pricing order and scope before designing.
2. Talk through your thinking aloud, even if rough, so the interviewer can follow and credit your reasoning.
3. Sketch a cake pricing design: a Cake interface with decorator add-ons, and templates that use clone() to create new orders.
