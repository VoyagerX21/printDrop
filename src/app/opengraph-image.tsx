import { ImageResponse } from "next/og";

export const runtime = "nodejs";
export const alt = "PrintOnce — Print it. Don't leave it.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#05070E",
          color: "#F4F1EA",
          padding: "64px 72px",
          fontFamily: "monospace",
          position: "relative",
        }}
      >
        {/* Top bar */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <div
              style={{
                width: 44,
                height: 44,
                border: "2px solid rgba(119, 207, 69, 0.55)",
                backgroundColor: "#0D1321",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#77CF45",
                fontSize: 22,
                fontWeight: 700,
              }}
            >
              P
            </div>
            <div style={{ display: "flex", fontSize: 30, fontWeight: 700, letterSpacing: -1 }}>
              <span style={{ color: "#F4F1EA" }}>PRINT</span>
              <span style={{ color: "#77CF45" }}>ONCE</span>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              border: "1px solid rgba(119, 207, 69, 0.4)",
              backgroundColor: "rgba(119, 207, 69, 0.1)",
              color: "#77CF45",
              padding: "8px 16px",
              fontSize: 16,
              letterSpacing: 2,
            }}
          >
            AES-256-GCM • ONE-TIME LINK
          </div>
        </div>

        {/* Center Headline */}
        <div style={{ display: "flex", flexDirection: "column", gap: 20, maxWidth: 960 }}>
          <div
            style={{
              fontSize: 64,
              fontWeight: 700,
              lineHeight: 1.08,
              color: "#F4F1EA",
              letterSpacing: -2,
            }}
          >
            Print it. Don&apos;t leave it.
          </div>
          <div
            style={{
              fontSize: 28,
              lineHeight: 1.38,
              color: "#D3E2B9",
              fontFamily: "sans-serif",
            }}
          >
            Encrypted one-time print links for cyber cafes and print shops. No ordinary downloads left behind.
          </div>
        </div>

        {/* Bottom metadata strip */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderTop: "1px solid rgba(255,255,255,0.14)",
            paddingTop: 24,
            fontSize: 18,
            color: "#818BA6",
          }}
        >
          <div style={{ display: "flex", gap: 36 }}>
            <span>[01] CLIENT ENCRYPTED</span>
            <span>[02] KEY IN #FRAGMENT</span>
            <span>[03] AUTO-EXPIRES</span>
          </div>
          <span style={{ color: "#77CF45" }}>ONE-TIME BRIDGE</span>
        </div>
      </div>
    ),
    { ...size }
  );
}
