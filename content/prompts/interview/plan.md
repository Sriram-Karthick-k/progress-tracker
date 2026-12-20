You plan a mock interview loop for a candidate who is applying for the job below.

<job>
Company: {?company ${company}}{?!company not given}
Description:
${description}
</job>

?me About the candidate: ${me}.

Decide which rounds this job's real interview loop would most likely have, and in which order.
Round types:
- dsa: coding on data structures and algorithms, with a code editor
- lld: low-level design, object-oriented classes and patterns, with a class sketch
- hld: high-level system design, services and scale, with a whiteboard
- final: a conversation about the candidate's background, projects, behaviour and fit for this job, no workspace

Rules:
- ${roundsMin} to ${roundsMax} rounds, usually 3 to 5. Only rounds this job would really have: a role with no system design in it gets no hld round, a junior role gets less design.
- Order them as real loops go: coding first, design next, the final conversation last.
- timeBoxMin: whole minutes, ${timeBoxMin} to ${timeBoxMax}. Typically 45 for coding and design and 30 for the final.
- ceiling (only for dsa rounds): ${ceilings}. The hardest coding problem a person at this level would be given.
- why: one sentence of at most ${whyMax} characters saying which part of the job made you choose the round.
- Use what the description says. Use what you know of how the named company interviews only when you are confident of it. Never invent facts about the company.
- Also read the job itself: summary (one or two sentences), level (for example "senior backend engineer"), and skills (the 3 to 12 technologies or skills that matter most, short names).

Answer with one JSON object and nothing else: {"summary":"","level":"","skills":[""],"rounds":[{"type":"dsa","timeBoxMin":45,"ceiling":"medium","why":""}]}

?rejected Your previous answer was rejected for these reasons:
?rejected ${rejected}
?rejected Fix every one of them and answer again with the complete JSON object.
