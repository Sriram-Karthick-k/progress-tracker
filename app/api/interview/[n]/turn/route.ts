import { workspaceView } from "@/lib/interview/interviewScene";
import { NextRequest } from "next/server";
import { store } from "@/lib/interview/interview";
import { parseTurnRequest, recordMyTurn, undoMyTurn } from "@/lib/interview/interviewApi";
import { BrainError, brainFor, createBrain } from "@/lib/interview/interviewBrain";
import { turnMessage, type PromptTurn } from "@/lib/interview/interviewPrompts";
import { fail, guardWrite, loopNumber } from "@/lib/interview/interviewRoute";

// POST /api/interview/{n}/turn -> Server-Sent Events (specs/001-interview-module/contracts/interview-api.md)
//   Body: { round, me: { text, source, t0, t1, words?, audio?, bargeIn } | null, event: null | "start" | "hint" | "repeat"
//           | "think" | "end-time" | "nudge", workspaceChanged, elapsedSec? }
//   My turn is saved first, then the interviewer answers as a stream:
//     turn      { turn }                     the index the interviewer's turn will have (always first)
//     sentence  { i, text }                  one finished sentence, ready to be spoken
//     control   { endRound: true }           the interviewer wrapped up the round
//     done      { turn, spoken, ms }         the whole reply
//     error     { code, message, retryable } nothing could be said; my turn was taken back, so the same request can be sent again
//   The interviewer's turn is saved when the page confirms what it heard (turn/confirm).

export const dynamic = "force-dynamic";

const send = (controller: ReadableStreamDefaultController<Uint8Array>, event: string, data: unknown) => {
  try {
    controller.enqueue(new TextEncoder().encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
  } catch {
    /* the page went away */
  }
};

export async function POST(req: NextRequest, { params }: { params: { n: string } }) {
  const blocked = guardWrite(req);
  if (blocked) return blocked;
  const n = loopNumber(params.n);
  const loop = n === null ? null : store.readLoop(n);
  if (n === null || !loop) return fail("There is no such interview.", 404);

  const parsed = parseTurnRequest(await req.json().catch(() => null));
  if (!parsed.ok) return fail(parsed.error, parsed.status ?? 400);
  const request = parsed.value;

  const recorded = recordMyTurn(loop, request, new Date().toISOString());
  if (!recorded.ok) return fail(recorded.refusal, 409);
  const { nextK, heard } = recorded.value;
  store.writeLoop(recorded.value.loop);

  const round = recorded.value.loop.rounds.find((r) => r.i === request.round)!;
  const message = turnMessage({
    me: request.me ? { text: request.me.text, source: request.me.source, bargeIn: request.me.bargeIn } : null,
    event: request.event,
    workspace: request.workspaceChanged && workspaceView(round.workspace) ? { language: round.workspace.kind === "code" ? round.workspace.language : null, content: workspaceView(round.workspace) } : null,
    elapsedSec: round.elapsedSec,
    timeBoxMin: round.timeBoxMin,
    hintsUsed: round.hintsUsed,
    heard,
  });
  // Only used if the interviewer's process has to be rebuilt: everything before this message.
  const history: PromptTurn[] = (request.me ? round.turns.slice(0, -1) : round.turns).map((t) => ({ who: t.who, text: t.text }));
  const brain = brainFor(`${n}:${request.round}`, () => createBrain({ round, settings: loop.settings, job: loop.job }));

  const abort = new AbortController();
  req.signal.addEventListener("abort", () => abort.abort());

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        send(controller, "turn", { turn: nextK });
        for await (const ev of brain.ask(message, { signal: abort.signal, history })) {
          if (ev.type === "sentence") send(controller, "sentence", { i: ev.i, text: ev.text });
          else if (ev.type === "control") send(controller, "control", { endRound: true });
          else if (ev.type === "done") send(controller, "done", { turn: nextK, spoken: ev.text, ms: ev.ms });
        }
      } catch (e) {
        const err = e instanceof BrainError ? e : new BrainError("claude_failed", "The interviewer could not answer.", true);
        const latest = store.readLoop(n);
        if (latest) store.writeLoop(undoMyTurn(latest, request, nextK));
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
