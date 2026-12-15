// The app's server listens on every network interface, so anything that runs a program on this PC
// (starting the MySQL container, running a query, launching the Claude CLI) must only answer to a
// page opened on this PC itself: localhost, 127.0.0.1 or [::1]. A phone on the same Wi-Fi is refused.

import type { NextRequest } from "next/server";

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

/** True for the Host header of a page opened on this PC. */
export const isLocalHost = (host: string | null | undefined): boolean => LOCAL.test(host ?? "");

export function isLocalRequest(req: NextRequest): boolean {
  const host = req.headers.get("host") ?? "";
  if (!isLocalHost(host)) return false;
  const origin = req.headers.get("origin");
  if (origin) {
    try {
      if (!LOCAL.test(new URL(origin).host)) return false;
    } catch {
      return false;
    }
  }
  return true;
}

export const LOCAL_ONLY_MESSAGE = "This only works from the PC the app runs on (open it as localhost).";
