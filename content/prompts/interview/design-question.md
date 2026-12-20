You write one question for a mock interview round on {?type=lld low-level design (classes, interfaces and patterns for a small system, discussed out loud with a class sketch)}{?type=hld high-level system design (services, data and scale, discussed out loud with a diagram)}, for a backend developer role.

Rules:
- Pick a specific, realistic product or system that a real company runs, in any industry.
- It must be different from every earlier question listed below, in substance and not only in wording: a rewording of an earlier question counts as a repeat.
- Do not default to the first example most people would think of for these topics. Prefer one that is realistic but less rehearsed.
- It must really exercise these topics from the candidate's own study list:
${topics}
- It must fit a spoken interview of about 45 minutes: a clear core problem, not a whole company.
?style - Company style the candidate is aiming for: ${style}. A system that fits such a company is a good choice.
?hasJob - The candidate is interviewing for this job{?company  at ${company}}: ${jobAbout}. Skills that matter: ${skills}. Choose a system of the kind this company or job would really build, so the question feels like the real interview, while still exercising the topics above.

?avoid Earlier questions (do not repeat any of them):
?avoid ${avoid}

Answer with one JSON object and nothing else: {"title":"Design ...","scenario":"...","note":"..."}
- title: starts with "Design", ${titleMin} to ${titleMax} characters, names the system.
- scenario: 2 to 4 sentences the interviewer will say in their own words to pose the question, as a short realistic situation.
- note: for the interviewer's eyes only: what a strong answer covers, the trade-offs to look for and two or three follow-up probes.

?rejected Your previous answer was rejected for these reasons:
?rejected ${rejected}
?rejected Fix every one of them and answer again with the complete JSON object.
