# Practice sessions

Timed sets that get harder as you go. Each session is a note, `content/notes/practice/practice-<N>.md`.

| Kind | Where you answer | Most per session | Default time each |
| --- | --- | --- | --- |
| DSA | on LeetCode (the pattern stays hidden) | 25 | 30 min (11 or more: untimed) |
| MySQL | in the app, against a real MySQL 8.4 | 12 | 15 min |
| LLD | in the app, notes and class sketch | 6 | 30 min |
| HLD | in the app, notes and whiteboard | 4 | 45 min |

**New session:** choose the kind, how many, a time box and a difficulty limit. Claude writes it from a random draw, so the
same topics do not keep coming back, and the app checks the result. You can also paste the offered prompt into Claude Code.

While working: a timer (kept in this browser), Run and Submit for MySQL, **Ask Claude** to judge your approach, swapping a
problem you have already solved, and marking the session completed.

The full rules for writing a session are in `content/notes/practice/overview.md`.

**Needs:** `claude` to create and review, Docker for MySQL · **Code:** `components/practice/`, `lib/practice/`
· **Data:** sessions in `content/notes/practice/`, your answers in `data/practice/`
