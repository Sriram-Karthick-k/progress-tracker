?track=dsa Create practice ${number}: DSA, a blind set of ${count} problems.
?track=mysql Create practice ${number}: MySQL, ${count} tasks.
?track=lld Create practice ${number}: LLD, ${count} design problems.
?track=hld Create practice ${number}: HLD, ${count} design problems.
?timeBox The user chose the time box: ${timeBox} in total. Use exactly that on the facts line, as the overview says for a custom time box.
?difficulty The user chose the difficulty: ${difficultyLabel}. Follow the overview's section for a difficulty the user chose; no problem or task may be harder than that.
First read content/notes/practice/overview.md completely and follow it exactly.
Work on your own, without asking questions. The note must be content/notes/practice/practice-${number}.md.
Run node scripts/practice-tools.mjs pool --kind ${track} --count ${count}${poolFlags} --seed ${seed} once, and build the session from the draw it prints: the draw decides what every row is about, you never choose a pattern, problem, kind of query or setting yourself.
Run node scripts/practice-tools.mjs check ${number}${checkFlags} --require-draw and fix everything until it prints READY.
Finish with the short reply the overview describes.
