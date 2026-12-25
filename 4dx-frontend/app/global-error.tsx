"use client";

/** Only when even the page around the app fails, so it can't rely on anything else. */
export default function GlobalError() {
  return (
    <html lang="en">
      <body style={{ font: "16px/1.5 system-ui, sans-serif", display: "grid", placeContent: "center", minHeight: "95vh", textAlign: "center", padding: 24, color: "CanvasText", background: "Canvas", colorScheme: "light dark" }}>
        <h1 style={{ fontSize: 20, margin: "0 0 8px" }}>Something went wrong</h1>
        <p style={{ margin: "0 0 20px", opacity: 0.75 }}>Your work is safe. Trying again usually fixes it.</p>
        <p>
          <button onClick={() => location.assign("/dashboard")} style={{ font: "inherit", fontWeight: 600, padding: "10px 18px", border: 0, borderRadius: 8, background: "CanvasText", color: "Canvas" }}>
            Try again
          </button>
        </p>
      </body>
    </html>
  );
}
