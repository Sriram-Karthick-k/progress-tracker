// Small helpers shared by the /api/interview routes (server-only).

import { NextRequest, NextResponse } from "next/server";
import { LOCAL_ONLY_MESSAGE, isLocalRequest } from "../server/localOnly";

export const EDITABLE = process.env.NEXT_PUBLIC_NOTES_READONLY !== "1";

export const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/** A write may only come from the PC itself, and not on a read-only build. Returns the answer to send, or null to go on. */
export function guardWrite(req: NextRequest): NextResponse | null {
  if (!isLocalRequest(req)) return fail(LOCAL_ONLY_MESSAGE, 403);
  if (!EDITABLE) return fail("Editing is disabled on this build.", 403);
  return null;
}

/** The loop number of a `[n]` route segment, or null when it is not a whole number of 1 or more. */
export function loopNumber(param: string): number | null {
  return /^\d{1,6}$/.test(param) && Number(param) >= 1 ? Number(param) : null;
}

export const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
