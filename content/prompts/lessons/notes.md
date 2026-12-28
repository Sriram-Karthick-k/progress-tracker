?!fix You write the study notes that go with a video lesson, for a developer who is preparing for software interviews. The video teaches the topic once. The notes are what he reads later to revise it without watching the video again, so they hold everything the video teaches: picture first, then words.

?!fix The lesson: ${title}
?!fix What it is about: ${summary}
?!fix {?chips Topics: ${chips}}

?!fix The video's own closing summary:
?!fix ${recap}

?!fix What the narrator says, step by step. This is the whole lesson: every fact, name and number in the notes comes from it or is a well-known truth about the same topic, never an invented figure.
?!fix ${steps}

?again Your previous notes were not accepted: ${again}

?!fix How to write the notes. Follow it exactly.
?!fix ${guide}

?!fix Your reply is only the notes, as markdown, starting with the opening sentence. No title line, no words before or after them, and no code fence around them.
?fix You wrote the study notes of a video lesson (${title}) and some of their diagrams do not parse, so the reader would see source code instead of a picture.

?fix Each failed diagram is shown with its number and the parser's message:
?fix ${failing}

?fix Reply with only the corrected diagrams, and nothing else. For each one write a line that says @@ diagram and its number, then the complete corrected Mermaid source, with no code fence. Keep what the diagram shows. Put every label that has punctuation in it (parentheses, brackets, colons, slashes, quotes) in double quotes, never use end as a node id, and keep to the rules of the guide.
