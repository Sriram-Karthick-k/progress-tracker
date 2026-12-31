import { NextResponse } from "next/server";
import { buildWorkspaceIndex } from "@/lib/server/searchIndex";

// The part of the global search that lives on disk (videos, interviews, practice, English talks, weekly plans), read fresh on
// every request like /api/notes/search. See lib/server/searchIndex.ts for what is deliberately left out.
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(buildWorkspaceIndex());
}
