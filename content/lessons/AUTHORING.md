# Writing an animated lesson

A lesson is a JSON file in a folder of `content/lessons` (`DSA`, `LLD`, `HLD`, or any folder you make): `content/lessons/<folder>/<id>.json`.
It plays as a **video**: the picture moves, a voice reads each step, and the words appear as captions. There is no step list
for the viewer, so every step must make sense on its own and the picture should change on every step. A lesson is data,
never code: do not write React, CSS or pixel coordinates.

**Every topic can be drawn.** Never refuse and never say a picture is missing: pick the closest picture below and build it from
its parts. Graphs, trees, linked lists, stacks, queues, tables, matrices, memory, state machines, timelines and class designs
are all made from `node`, `edge`, `cell` and `shape` (see "Recipes").

## The shape

```jsonc
{ "version": 1, "id": "container-with-most-water", "title": "…", "summary": "one sentence", "chips": ["Two pointers"],
  "recap": ["key point", "key point"],
  "steps": [ { "say": "What is said aloud.", "ops": [ { "id": "h0", "kind": "box", "value": 4 } ] } ] }
```

- `id` is a slug (lower-case words joined by dashes) and must match the file name. 3 to 40 steps; 10 to 22 is a good lesson.
- `title` up to 80 characters, `summary` one sentence up to 160, `chips` up to 6 short tags (24 characters each).
- `recap` is the **summary shown as written text under the video**: 1 to 8 key points, each up to 220 characters. It is not spoken, so
  it may use any characters. Write what a viewer should remember, as full sentences.
- The picture at step N is every operation of steps 0 to N applied in order. An operation names a node by `id` (lower-case
  letters, digits and dashes, starting with a letter, at most 24 characters): an id that does not exist yet is **created**
  (it needs a `kind`), one that exists is **changed** (only the props you give), `{ "id": "x", "gone": true }` removes it.
  The player animates whatever differs between two steps, so you never describe motion, only the new state.

## What can be drawn

Three picture styles. A scene uses **one of them**, never a mix: to change style, remove the old things with `gone: true` first.

### 1. Boxes: arrays of numbers, pointers, windows, ranges

| kind | props | what it is |
|---|---|---|
| `box` | `value` (height, 0 or more), `label` (up to 12 characters), `caption` (up to 12), `tone` | A column. Boxes stand in a row, left to right, in the order they were created. `label` defaults to the value, `""` hides it. `caption` is the small text under it (usually its position). 2 to 24 boxes. |
| `pointer` | `at` (a box, node or cell id), `label` (up to 6 characters), `tone` | An arrow at a box, node or cell. Change `at` and it slides there. |
| `band` | `from`, `to` (box ids), `level` (a height in the boxes' units), `label` (up to 24), `tone` | A tinted region from the middle of one box to the middle of the other, as high as `level`. Water, a window, a range. |

### 2. Components: systems, services, classes calling each other

| kind | props | what it is |
|---|---|---|
| `component` | `label` (up to 16), `icon`, `col` (0 to 6), `row` (0 to 3), `sub` (up to 18, a product or role), `count` (1 to 4), `tone` | A part of a system, drawn as a card. `icon` is one of `client user server database cache queue balancer cdn storage worker gateway search notify dns mobile browser api auth lock key cloud monitor file stream mail payment analytics scheduler container service function ai bot class package` (`class` is for a class or interface in a design, `service` for a microservice). `count` above 1 draws replicas with a ×N badge. |
| `link` | `from`, `to` (component ids), `label` (up to 16), `dashed`, `arrows` (`"to"`, `"both"`, `"none"`), `tone` | A line with an arrow between two components. `dashed` is for asynchronous traffic (a queue, an event). |
| `packet` | `at` (a component id), `label` (up to 14), `tone` | A request, response or message that sits on a component. **Change `at` and it travels there along the links**, through any components in between. It lights up the component it is on. At most 4 at once. |

Layout (a grid of 7 columns by 4 rows; halves are allowed, e.g. `"col": 1.5`):

- Flow reads left to right: client at column 0, entry points (balancer, gateway) at 1 to 2, services at 3, stores at 4 to 6. Branch with rows 0 to 3; `row` 1.5 is the middle.
- Two components need at least one column **or** one row between their positions, or they overlap.
- Two components that are **linked** need room for the arrow: at least 1.5 columns apart in a row, or at least 1.5 rows apart in a column.
- At most 12 components, 20 links and 4 packets at once. One link per pair of components.
- A packet can only travel where a chain of links exists, so add the link in the same step or before.
- To rebuild a diagram, remove what leaves with `gone: true` and add the new parts; do not move components around while explaining something else.

### 3. Canvas: graphs, trees, linked lists, tables, and anything else

The canvas is a free area. Position things with **percentages**: `x` 0 to 100 from the left edge, `y` 0 to 100 from the top edge.

| kind | props | what it is |
|---|---|---|
| `node` | `label` (up to 6 characters, text or a number), `x`, `y`, `shape` (`"circle"` default, `"square"`, `"diamond"`), `sub` (up to 10, shown under it: a distance, a state), `tone` | A vertex: a graph node, a tree node, a list node, an array slot, a state. |
| `edge` | `from`, `to` (node ids), `label` (up to 10, text or a number: a weight), `arrows` (`"none"` default, `"to"`, `"both"`), `dashed`, `tone` | A line between two nodes. Use `arrows: "to"` for directed graphs, linked lists and `next` pointers. |
| `cell` | `text` (up to 8 characters, text or a number, `""` for empty), `row`, `col` (whole numbers from 0; up to 9 rows and 12 columns), `tone` | One cell of a table: a DP table, a matrix, a board, a stack, a queue, a row of values. The table is sized to fit all its cells and centred. |
| `shape` | `shape` (`"rect"`, `"ellipse"`, `"line"`, `"arrow"`, `"label"`), `x`, `y`, then `w`, `h` for a rect or ellipse (percent of the canvas size, `x` `y` is its middle), or `x2`, `y2` for a line or arrow (it runs from `x` `y` to `x2` `y2`), `text` (up to 24), `dashed`, `tone` | A free drawing: a region, a memory block, a boundary, a note, an annotation, a timeline. `label` is just text at a point. |

Rules the checker enforces (it says exactly which thing to move):

- Node centres at least **90 pixels apart**: about 9 percent in x or 30 percent in y. Plan columns and rows, not random points. Up to 18 nodes, 30 edges, 72 cells, 14 shapes.
- An edge must not pass through another node. Lay out so lines run between neighbours.
- One edge per pair of nodes. A scene has either nodes or cells, not both (for an array beside a tree, draw the array as `square` nodes).
- Keep `y` between 8 and 92 and `x` between 5 and 95 so nothing touches the border. `pointer` can also point at a node or a cell.
- Show an algorithm by changing **tones**: `neutral` = not looked at yet, `accent` = being looked at now, `good` = chosen or finished, `bad` = rejected, `dim` = out of play. A colour change flares, so the viewer sees it.

### Recipes

- **Graph**: nodes spread in two or three rows or a ring (for four nodes: `x` 10, 40, 40, 75 with `y` 50, 10, 90, 50). Edges between neighbours, weights as `label`. Mark picked edges `good` and rejected ones `bad`.
- **Binary tree**: one `y` per level (8, 36, 64, 92), nodes of a level spread evenly in `x` (level 1: 50; level 2: 25, 75; level 3: 12, 38, 62, 88). An `edge` from each parent to its children. A traversal is a `pointer` that moves, or tones that turn `good` in visit order.
- **Linked list**: nodes in one row (`y` 50, `x` 8, 26, 44, 62, 80), `edge` with `"arrows": "to"` between neighbours, a `label` such as `head` as a `label` shape or a `pointer`. Reversing a list is changing which way the edges point: remove an edge and add one the other way.
- **Table or DP grid**: `cell` for every entry, headers as cells with tone `accent` or `dim`, the entry being computed `warn`, and the cells it depends on `accent`. Create the whole table in the first step (empty cells have `text: ""`) and fill it in later steps by changing `text`.
- **Stack**: `cell`s in one column (`col` 0, `row` counting from the top), push adds a cell, pop removes one. **Queue**: cells in one row, add on the right, remove on the left.
- **Array where heights do not matter** (binary search, sorting, prefix sums): a row of `cell`s with `row` 0, indices as a second row of `dim` cells, and a `pointer` at the cell being looked at. Use `box` instead when the height itself is the point.
- **Memory, call stack, layers**: stacked `rect` shapes with `text`, an `arrow` shape for a reference, a `label` for names.
- **State machine**: `node`s for states, `edge` with `arrows: "to"` and the event as its `label`. **Timeline**: a `line` shape with `label` shapes and small `node`s along it. **Venn or sets**: overlapping `ellipse` shapes with `label`s.

### Text and variables (all styles)

| kind | props | what it is |
|---|---|---|
| `text` | `text` (up to 160 characters), `tone` | A line under the picture. Not spoken, so it may use symbols; `code` between backticks is shown as a formula. At most 3 on screen at once (remove one with `gone`). |
| `chip` | `label` (up to 12), `value` (up to 12 characters), `tone` | A small name and value: a variable, a number, a decision. At most 8 on screen at once. |

Tones: `neutral`, `accent`, `good`, `warn`, `bad`, `dim`. Use them with one meaning throughout a lesson: `good` and `accent` for
the two things being compared, `warn` for what is about to change or a risk, `bad` for what was rejected, `dim` for what is out
of play.

## Writing the spoken line (`say`)

- It is spoken and shown as the caption. One to three short sentences, 280 characters at most (about 2.5 words a second).
- **Words only.** The voice cannot read symbols, so the validator refuses `= < > × * / \ { } [ ] _ | # ~ ^` and backticks.
  Write "times", "equals", "less than", "O of n", "n minus 1", "per second", "or". Digits and commas are fine.
- Say why, not only what. "The right wall is shorter, so it moves" beats "Move right".
- The picture changes first and the voice follows half a second later, so the line may refer to what is already on screen.
- Do not read what is plainly visible. Say what it means.

## Shaping the lesson

1. The problem, in one picture.
2. The obvious approach and why it is not enough, in one line.
3. The idea, in its own step, with the thing it is about highlighted.
4. The walk: one step per move, with the full explanation for the first two or three and short lines after that.
5. The result, highlighted.
6. The cost or the trade-off.

For a **system design** lesson: what the service does (two calls, with a packet each), the numbers (writes and reads per second,
storage) as chips, then add one part at a time, each solving a problem the previous design had, and say that problem first.
Finish with the weak points and the trade-offs.

Keep one idea per step. Everything that is no longer in play goes `dim`; do not remove things unless the idea does.

## Numbers must be right

Every number you say or show has to be correct. Work them out before writing, keep the inputs small, and recompute sums,
products, counts, indices and which item wins at the end. A wrong number in a video is worse than no number.

## Three complete examples

A row of boxes:

```json
{
  "version": 1,
  "id": "find-the-tallest",
  "title": "Find the tallest wall",
  "summary": "One pass over the walls, remembering the best so far.",
  "chips": ["Array", "Time O(n)"],
  "recap": ["Walk once from left to right and remember the tallest wall seen so far.", "Each wall is looked at once, so the time is O of n and the space is O of 1."],
  "steps": [
    { "say": "Here are four walls. Each number is the height of a wall.", "ops": [
      { "id": "h0", "kind": "box", "value": 3, "caption": "0" },
      { "id": "h1", "kind": "box", "value": 1, "caption": "1" },
      { "id": "h2", "kind": "box", "value": 4, "caption": "2" },
      { "id": "h3", "kind": "box", "value": 2, "caption": "3" } ] },
    { "say": "We walk from left to right and remember the tallest wall so far. We start with the first wall, so the best is three.", "ops": [
      { "id": "i", "kind": "pointer", "at": "h0", "label": "i" },
      { "id": "best", "kind": "chip", "label": "best", "value": "3", "tone": "accent" },
      { "id": "h0", "tone": "accent" } ] },
    { "say": "At position two the wall is four, taller than three, so the best changes to four.", "ops": [
      { "id": "i", "at": "h2" },
      { "id": "best", "value": "4", "tone": "good" },
      { "id": "h0", "tone": "dim" },
      { "id": "h2", "tone": "good" } ] },
    { "say": "The last wall is only two, so nothing changes. The tallest wall is four, and we looked at each wall once.", "ops": [
      { "id": "i", "at": "h3" },
      { "id": "h3", "tone": "dim" },
      { "id": "t1", "kind": "text", "text": "Tallest = 4 at position 2", "tone": "good" } ] }
  ]
}
```

A system diagram with a request travelling through it:

```json
{
  "version": 1,
  "id": "page-request",
  "title": "How a page request travels",
  "summary": "A browser, a server and a database, and the trip of one request.",
  "chips": ["System design"],
  "recap": ["The browser sends a request to the server.", "The server asks the database for the data and sends the page back."],
  "steps": [
    { "say": "A browser asks a server for a page.", "ops": [
      { "id": "browser", "kind": "component", "label": "Browser", "icon": "client", "col": 0, "row": 1.5 },
      { "id": "server", "kind": "component", "label": "Server", "icon": "server", "col": 3, "row": 1.5, "tone": "accent" },
      { "id": "l1", "kind": "link", "from": "browser", "to": "server", "label": "HTTP" },
      { "id": "p", "kind": "packet", "at": "browser", "label": "request" } ] },
    { "say": "The request travels to the server.", "ops": [ { "id": "p", "at": "server" } ] },
    { "say": "The page needs data, so the server asks the database.", "ops": [
      { "id": "db", "kind": "component", "label": "Database", "icon": "database", "col": 6, "row": 1.5, "sub": "SQL" },
      { "id": "l2", "kind": "link", "from": "server", "to": "db", "label": "query" },
      { "id": "p", "at": "db", "label": "query", "tone": "warn" } ] },
    { "say": "The answer goes back through the server to the browser, and that is one whole trip.", "ops": [
      { "id": "p", "at": "browser", "label": "page", "tone": "good" } ] }
  ]
}
```

A graph on the canvas, with edges picked and rejected:

```json
{
  "version": 1,
  "id": "kruskal-spanning-tree",
  "title": "Kruskal's minimum spanning tree",
  "summary": "Take the cheapest cables first, and skip any that would close a loop.",
  "chips": ["Graph", "Greedy", "Time O(E log E)"],
  "recap": [
    "A spanning tree joins every node with no loop, so a graph with n nodes uses exactly n minus 1 edges.",
    "Kruskal sorts the edges from cheapest to dearest and keeps each one unless it joins two nodes that are already connected.",
    "In the example the kept edges cost 1, 2 and 3, a total of 6; the edges of cost 4 and 5 would each close a loop.",
    "Sorting the edges dominates, so the time is O of E log E."
  ],
  "steps": [
    { "say": "Here are four towns, A to D, and the cost of laying a cable between some of them. We want to connect every town as cheaply as we can.", "ops": [
      { "id": "a", "kind": "node", "label": "A", "x": 10, "y": 50 },
      { "id": "b", "kind": "node", "label": "B", "x": 40, "y": 10 },
      { "id": "c", "kind": "node", "label": "C", "x": 40, "y": 90 },
      { "id": "d", "kind": "node", "label": "D", "x": 75, "y": 50 },
      { "id": "e-ab", "kind": "edge", "from": "a", "to": "b", "label": 1 },
      { "id": "e-bc", "kind": "edge", "from": "b", "to": "c", "label": 2 },
      { "id": "e-cd", "kind": "edge", "from": "c", "to": "d", "label": 3 },
      { "id": "e-ac", "kind": "edge", "from": "a", "to": "c", "label": 4 },
      { "id": "e-bd", "kind": "edge", "from": "b", "to": "d", "label": 5 } ] },
    { "say": "A spanning tree touches every town with no loop. With four towns it needs exactly three cables, and we want the cheapest three.", "ops": [
      { "id": "picked", "kind": "chip", "label": "cables", "value": "0 of 3" },
      { "id": "cost", "kind": "chip", "label": "cost", "value": 0 } ] },
    { "say": "Kruskal's idea is to go through the cables from cheapest to dearest, and take each one unless it would close a loop.", "ops": [
      { "id": "t1", "kind": "text", "text": "Order of cost: 1, 2, 3, 4, 5", "tone": "accent" } ] },
    { "say": "The cheapest cable joins A and B at cost one. Neither is connected to anything yet, so no loop. We keep it.", "ops": [
      { "id": "e-ab", "tone": "good" }, { "id": "a", "tone": "good" }, { "id": "b", "tone": "good" },
      { "id": "picked", "value": "1 of 3" }, { "id": "cost", "value": 1 } ] },
    { "say": "Next is B to C at cost two. C is new, so there is no loop. We keep it.", "ops": [
      { "id": "e-bc", "tone": "good" }, { "id": "c", "tone": "good" },
      { "id": "picked", "value": "2 of 3" }, { "id": "cost", "value": 3 } ] },
    { "say": "Next is C to D at cost three. D is new, so again no loop. We keep it, and now all four towns are joined.", "ops": [
      { "id": "e-cd", "tone": "good" }, { "id": "d", "tone": "good" },
      { "id": "picked", "value": "3 of 3" }, { "id": "cost", "value": 6 } ] },
    { "say": "A to C at cost four is next. But A and C are already connected through B, so this cable would close a loop. We reject it.", "ops": [
      { "id": "e-ac", "tone": "bad" } ] },
    { "say": "B to D at cost five is the same story. B and D are already connected through C, so it is rejected too.", "ops": [
      { "id": "e-bd", "tone": "bad" } ] },
    { "say": "The cheapest way to connect the four towns costs six, using the cables A to B, B to C and C to D.", "ops": [
      { "id": "e-ac", "tone": "dim" }, { "id": "e-bd", "tone": "dim" },
      { "id": "t1", "gone": true },
      { "id": "t2", "kind": "text", "text": "Minimum cost = 1 + 2 + 3 = 6", "tone": "good" } ] },
    { "say": "Sorting the cables is the main cost, so Kruskal runs in O of E log E time, where E is the number of cables.", "ops": [
      { "id": "t3", "kind": "text", "text": "Time `O(E log E)`, from sorting the edges", "tone": "accent" } ] }
  ]
}
```

<!-- humans -->

## For people who write a generator script

Numbers can also come from running the algorithm: write a small script that emits the steps, so the lesson cannot disagree
with the code. See `scripts/lessons/container-water.ts` (boxes) and `scripts/lessons/url-shortener.ts` (a system diagram):
they use `LessonBuilder`, `box`, `pointer`, `band`, `text`, `chip`, `component`, `link`, `packet`, `node`, `edge`, `cell`,
`shape`, `set` and `gone` from `lib/lesson/build.ts`, and write the JSON with `serializeLesson`. Their tests
(`tests/interview/lesson.test.ts`, `tests/interview/lessonDiagram.test.ts`) check the files against a brute-force answer and
against what the script writes, so change the script and rerun it instead of editing the JSON.

Check every lesson with `npm run lessons:check`. Each problem comes back as one sentence that says where it is.

The **Generate video** button on the Lessons page asks Claude to write a lesson from a request, using everything above the
line `humans` in this file as its instructions, and saves it only when it passes the same check. Claude is never allowed to
refuse a topic: if the checker rejects a lesson, the reasons go back to Claude and it fixes the lesson.
