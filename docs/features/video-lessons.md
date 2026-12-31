# Video lessons

Short animated explanations with a voice-over and captions, kept in folders (DSA, LLD, HLD and your own).

- **Make a video:** describe the topic; Claude writes it, it is saved in the open folder and the voice-over is made.
- **Notes** under each video are written by Claude, with diagrams and questions.
- Create and delete folders and videos from the page.

A voice clip is made once per line of text and reused, so editing one step does not redo the whole video. Playing works from
any device; making a voice-over needs the voice engine on the PC.

The lesson format is described in `content/lessons/AUTHORING.md` (and `AUTHORING-SLIDES.md`, `AUTHORING-NOTES.md`). These
files are also the rules Claude follows. Check lessons with `npm run lessons:check`.

**Needs:** `claude` to create, the voice engine for audio · **Code:** `components/lesson/`, `lib/lesson/`
· **Data:** `content/lessons/`, voice clips in `data/lessons/`
