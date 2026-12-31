"use client";

/** The last resort, when the page around everything else has failed. It can rely on nothing. */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, background: "#101010", color: "#F7F3ED", fontFamily: "Georgia, serif" }}>
        <main style={{ minHeight: "100svh", display: "grid", alignContent: "center", padding: "2rem", maxWidth: "36rem", margin: "0 auto" }}>
          <h1 style={{ fontWeight: 400, fontSize: "2.5rem", lineHeight: 1.1 }}>Something went wrong on our side</h1>
          <p style={{ fontFamily: "system-ui, sans-serif", lineHeight: 1.6 }}>It has been recorded. Please try again.</p>
          <p lang="es" style={{ fontFamily: "system-ui, sans-serif", lineHeight: 1.6, opacity: 0.75 }}>
            Algo ha fallado por nuestra parte. Inténtalo de nuevo.
          </p>
          <button
            type="button"
            onClick={reset}
            style={{ justifySelf: "start", marginTop: "1rem", padding: "0.9rem 1.6rem", border: 0, background: "#F7F3ED", color: "#101010", font: "500 0.95rem system-ui, sans-serif", cursor: "pointer" }}
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
