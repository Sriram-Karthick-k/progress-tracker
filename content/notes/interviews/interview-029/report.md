# Interview 29: Report

**2026-12-15, DSA + LLD + HLD.** Overall 5 of 100, No hire. Scored by sonnet; the delivery numbers are counted from the transcript, not judged.

This loop did not give the interviewers much to assess. In the DSA round you never engaged with the problem and your one reply was hostile. In the HLD round you spent the whole time checking whether the interviewer could read your board, and no requirements or design came out of it. The LLD round was not attempted. The tool concern was fair, but it needed to be quick and the problem needed to come first.

## Your work

- [Round 1: DSA, 459. Repeated Substring Pattern](/notebook/interviews/interview-029/round-1-dsa): nothing was written.
- [Round 2: LLD, Design a Multi-Vendor Stage Lighting Console Preset and Undo System](/notebook/interviews/interview-029/round-2-lld): nothing was written.
- [Round 3: HLD, Design a Fleet Telemetry Ingestion Pipeline for an Electric Scooter Rental Company](/notebook/interviews/interview-029/round-3-hld): a whiteboard of 5 shapes.

The full transcript and any recordings stay in the app, on the report page of this interview, not in the Notebook.

## Rounds

| Round | Topic | Score | Verdict | Time | Hints |
| --- | --- | --- | --- | --- | --- |
| 1. DSA | 459. Repeated Substring Pattern | 5 | No hire | 1 min | 0 |
| 2. LLD | Design a Multi-Vendor Stage Lighting Console Preset and Undo System | not scored |  | 1 min | 0 |
| 3. HLD | Design a Fleet Telemetry Ingestion Pipeline for an Electric Scooter Rental Company | 5 | No hire | 4 min | 0 |

## Delivery

| Measure | Value | In plain words |
| --- | --- | --- |
| Pace | 180 words a minute | The healthy band is 120 to 160. |
| Fillers per 100 words (approximate) | 0.69 | The speech engine drops some fillers, so the true number is a little higher. |
| Hedges per 100 words | 0 | "I think", "maybe", "sort of". |
| Long pauses | 0 | Six seconds or more without saying you were thinking. |
| Time to start answering | 3.4 s | Median, from the end of the question to your first word. |
| Talk ratio | 29% | Your speaking time over everyone's. |

- You spoke at about 180 words a minute, which is fast. Slow down at the key points so the interviewer can follow.

## Scores

### Round 1: DSA, 459. Repeated Substring Pattern

| Dimension | Score (1 to 5) | Comment |
| --- | --- | --- |
| Clarifying questions | 1 | You asked no questions about the input, limits or edge cases, and the only thing you said was a dismissive remark. |
| Approach before code | 1 | You gave no approach, brute force or otherwise, so there was nothing to compare or build on. |
| Complexity analysis | 1 | You stated no time or space cost, and there was no solution to analyse. |
| Correctness | 1 | No code was written and no example was traced, so correctness can't be credited. |
| Code quality | 1 | The workspace has no code, so there is nothing to assess for structure or naming. |
| Thinking aloud | 1 | Your only contribution was a dismissive remark that said nothing about the problem, so the interviewer had no view of your reasoning. |
| Hint dependence | 3 | You asked for no hints, but this reflects not engaging with the problem rather than working independently, so I'm scoring it neutral. |

Strengths: You asked for no hints during the session..

To work on: Engage with the problem: restate it and say where you'd start, even if you're unsure.; Keep your tone professional and respectful toward the interviewer, who offered you time and a prompt to think aloud.; Ask clarifying questions about the string's length, character set and empty input before choosing a method.; Name a brute force first, such as trying each divisor length of the string, and then improve on it..

### Round 3: HLD, Design a Fleet Telemetry Ingestion Pipeline for an Electric Scooter Rental Company

| Dimension | Score (1 to 5) | Comment |
| --- | --- | --- |
| Requirements and estimation | 1 | You never asked about scale, latency, delivery guarantees or what the ops map needs, and gave no capacity estimate. The time went on checking what the interviewer could see of the board. |
| API and data model | 1 | You defined no APIs, event schema or storage choice. The board holds only two placeholder boxes. |
| Component design | 1 | The board shows two boxes labelled "Testing you alex" and "I dont care about you anymore", which are unrelated to the scooter pipeline. No gateway, queue, state store or alerting service was named. |
| Scaling and bottlenecks | 1 | You did not discuss partitioning, throughput, hot spots or what breaks at higher load. The scenario's 200,000 scooters were never addressed. |
| Reliability and consistency | 1 | You said nothing about slow downstream services, reconnecting devices resending data, deduplication, ordering or failure handling. These were the core of the prompt. |
| Trade-offs and deep dive | 1 | No design was reached, so there was no deep dive and no alternatives were weighed. Only about 4 minutes were used, spent on tool checks. |

Strengths: You were careful to understand how the interviewer sees the board, which is a fair question about the tool.; You kept asking for clarification rather than guessing..

To work on: Start with requirements questions straight away: scale, latency for the ops map, alert types, and how long devices buffer data.; Do any board or tool check in one short turn, then move on instead of returning to it repeatedly.; Draw a labelled design that relates to the problem, such as device gateway, Kafka, consumers and state store.; Talk through event flow, backpressure and replay handling out loud, since the interviewer sees only labels and connections..

## How it came across

Turn by turn, the estimate was: frustrated 2, uncertain 2, anxious 1, curious 1, steady 1, defensive 1. These are estimates from your words, with their timing, and can be wrong.

You came across as frustrated at the start of the DSA round, and the tone was dismissive toward the interviewer.

In the HLD round you seemed uncertain and anxious about the board, and became somewhat defensive and insistent when you talked over the interviewer. These are estimates from the transcript only.

- Round 1, turn 3 (frustrated): "I don't give a shit about you anything.". This was your only reply in the DSA round, and it ended any chance to show your problem solving. Tip: If you feel frustrated, take a breath and say so politely, then restate the problem and offer a first idea, even if it is only brute force.
- Round 3, turn 1 (uncertain): "Can you read the board?". You opened the HLD round with a tool check instead of requirements, and this set the pattern for the round. Tip: Ask once whether the interviewer can see your board, then move straight to clarifying scale and latency.
- Round 3, turn 9 (defensive): "No, no, no, no, no, no, before we move forward". You talked over the interviewer to keep pressing on how the board is read, which stalled the session. Tip: Let the interviewer finish, accept their answer about the board, and say you will label things clearly as you go.
- Round 3, turn 13 (anxious): "Because currently there are Many things. which we need to consider before we move on.". You said there were many things to consider but never named them, so the interviewer had nothing to respond to. Tip: When you say there are things to consider, list them right away, such as expected device count, alert types and offline buffering.

## Next

1. Practise opening every problem by restating it and asking two or three clarifying questions about scale, inputs and constraints before anything else.
2. Rehearse a brute force then an improvement for Repeated Substring Pattern, such as trying each divisor length, and say it aloud.
3. Do a board check in one short turn, then state requirements and sketch a labelled design while narrating the data flow aloud.
