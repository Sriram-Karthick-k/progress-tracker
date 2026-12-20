Plan the study week that starts on Monday ${week} for the user.
First read content/plans/rules.md completely and follow it exactly.
Then read content/plans/.work/context.md: it holds everything about the user and the request, and the ids you may use. Read files with the Read tool; the shell is only for the check command.
Work on your own, without asking questions. Write the plan to content/plans/${week}.json.
Run node scripts/plan-tools.mjs check ${week} and fix everything until it prints READY.
Finish with a reply of at most three lines: what the week focuses on and why.
