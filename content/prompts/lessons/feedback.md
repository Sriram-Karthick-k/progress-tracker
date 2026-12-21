notJson: The reply was not a lesson in the sections format. Reply with only the sections (@@ folder, @@ id, @@ title, @@ summary, @@ chips, @@ recap, @@ style, @@ defs, then @@ step with @@ say, @@ cues and @@ slide for every slide): no greeting, no commentary and no code fence.
notObject: The reply must be a JSON object.
refused: Do not refuse: every topic can be drawn (you said: "${said}"). Build the picture from node, edge, cell and shape, as the recipes in the format show, and reply with the complete lesson.
noLesson: The reply needs a `lesson` object: {"folder": null, "lesson": { … }}.
noRecap: `recap` is required for a generated lesson: 3 to 6 key points that sum the lesson up as written text.
fewSteps: The lesson has only ${steps} steps; write at least ${min} so the idea is taught, not just named.
longId: `id` is longer than ${max} characters; shorten it.
