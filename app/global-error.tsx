"use client";

// The last safety net: the page frame itself failed. It cannot use the app's styles or components, so it is plain.
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: "100vh", display: "grid", placeItems: "center", background: "#070a12", color: "#e2e8f0", fontFamily: "system-ui, sans-serif" }}>
        <div style={{ textAlign: "center", maxWidth: 360, padding: 24 }}>
          <h1 style={{ fontSize: 24, margin: 0 }}>Something went wrong</h1>
          <p style={{ color: "#94a3b8", lineHeight: 1.6 }}>The app could not start this page. Your notes and progress are safe.</p>
          <button onClick={reset} style={{ marginTop: 12, height: 40, padding: "0 18px", borderRadius: 10, border: 0, background: "#6366f1", color: "#fff", fontWeight: 600, cursor: "pointer" }}>
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
