import { NextRequest } from "next/server";
import { recordMine, undoMine } from "@/lib/english/english";
import { turnMessage } from "@/lib/english/englishPrompts";
import { partnerBrain } from "@/lib/english/englishPartner";
import { englishStore } from "@/lib/english/englishStore";
import { parseTurnRequest } from "@/lib/interview/interviewApi";
import { BrainError } from "@/lib/interview/interviewBrain";
import type { PromptTurn } from "@/lib/interview/interviewPrompts";
import { fail, guardWrite, loopNumber } from "@/lib/interview/interviewRoute";

// POST /api/practice/english/{id}/turn -> Server-Sent Events, the same stream as an interview turn
//   Body: { round: 0, me: { text, source, t0, t1, words?, audio?, bargeIn } | null, event: null | "start" | "hint" | "repeat"
//           | "think" | "nudge", workspaceChanged, elapsedSec? }
//   My turn is saved first, then the partner answers as a stream:
//     turn      { turn }                     the index the partner's turn will have (always first)
//     sentence  { i, text }                  one finished sentence, ready to be spoken
//     word      { after, word, meaning, example }   a word it taught, right after sentence `after`
//     done      { turn, spoken, ms }         the whole reply
//     error     { code, message, retryable } nothing could be said; my turn was taken back, so the same request can be sent again
//   The partner's turn, and the words that were really heard, are saved when the page confirms (turn/confirm).

export const dynamic = "force-dynamic";

const send = (controller: ReadableStreamDefaultController<Uint8Array>, event: string, data: unknown) => {
  try {
    controller.enqueue(new TextEncoder().encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
  } catch {
    /* the page went away */
  }
};

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const blocked = guardWrite(req);
  if (blocked) return blocked;
  const id = loopNumber(params.id);
  const session = id === null ? null : englishStore.read(id);
  if (id === null || !session) return fail("There is no such conversation.", 404);

  const parsed = parseTurnRequest(await req.json().catch(() => null));
  if (!parsed.ok) return fail(parsed.error, parsed.status ?? 400);
  const request = parsed.value;

  const recorded = recordMine(session, request);
  if (!recorded.ok) return fail(recorded.refusal, 409);
  const { nextK, heard } = recorded.value;
  englishStore.write(recorded.value.session);

  const now = recorded.value.session;
  const message = turnMessage({
    me: request.me ? { text: request.me.text, source: request.me.source, bargeIn: request.me.bargeIn } : null,
    event: request.event,
    elapsedSec: now.elapsedSec,
    heard,
  });
  // Only used if the partner's process has to be rebuilt: everything before this message.
  const history: PromptTurn[] = (request.me ? now.turns.slice(0, -1) : now.turns).map((t) => ({ who: t.who, text: t.text }));
  const brain = partnerBrain(id);

  const abort = new AbortController();
  req.signal.addEventListener("abort", () => abort.abort());

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        send(controller, "turn", { turn: nextK });
        for await (const ev of brain.ask(message, { signal: abort.signal, history })) {
          if (ev.type === "sentence") send(controller, "sentence", { i: ev.i, text: ev.text });
          else if (ev.type === "word") send(controller, "word", { after: ev.after, word: ev.word, meaning: ev.meaning, example: ev.example });
          else if (ev.type === "done") send(controller, "done", { turn: nextK, spoken: ev.text, ms: ev.ms });
        }
      } catch (e) {
        const err = e instanceof BrainError ? e : new BrainError("claude_failed", "The partner could not answer.", true);
        const latest = englishStore.read(id);
        if (latest) englishStore.write(undoMine(latest, request, nextK));
        send(controller, "error", { code: err.code, message: err.message, retryable: err.retryable });
      } finally {
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      }
    },
    cancel() {
      abort.abort();
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" },
  });
}
