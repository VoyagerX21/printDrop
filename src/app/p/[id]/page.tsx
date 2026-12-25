import type { Metadata } from "next";
import { headers } from "next/headers";
import { ReceiverPrintClient } from "@/components/ReceiverPrintClient";

export const dynamic = "force-dynamic";

const PREVIEW_BOT_UA_REGEX =
  /(WhatsApp|TelegramBot|Slackbot|facebookexternalhit|Facebot|Twitterbot|Discordbot|LinkedInBot|SkypeUriPreview|Googlebot|bingbot)/i;

// Static metadata — NEVER queries Redis or consumes the session.
export async function generateMetadata(): Promise<Metadata> {
  return {
    title: "Secure One-Time Print Link — PrintOnce",
    description:
      "End-to-end encrypted document ready for one-time printing. Zero downloads. Auto-wipes from memory after printing.",
    robots: { index: false, follow: false, noarchive: true },
    openGraph: {
      title: "Secure One-Time Print Link",
      description:
        "Tap to unlock and print directly from your browser. Zero downloads, auto-wiped after printing.",
      type: "website",
      siteName: "PrintOnce",
    },
    twitter: {
      card: "summary",
      title: "Secure One-Time Print Link",
      description:
        "End-to-end encrypted one-time print document via PrintOnce.",
    },
  };
}

interface ReceiverPageProps {
  params: Promise<{ id: string }>;
}

export default async function ReceiverPage({ params }: ReceiverPageProps) {
  const { id } = await params;
  const headerStore = await headers();
  const userAgent = headerStore.get("user-agent") ?? "";
  const isPreviewBot = PREVIEW_BOT_UA_REGEX.test(userAgent);

  // WhatsApp / Telegram / Slack / Discord / Twitter / Facebook crawler protection:
  // Return static HTML without mounting any client code or touching session state.
  if (isPreviewBot) {
    return (
      <main
        style={{
          fontFamily: "system-ui, -apple-system, sans-serif",
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#F4F1EA",
          color: "#05070E",
          padding: "24px",
        }}
      >
        <div
          style={{
            maxWidth: "420px",
            background: "#FFFFFF",
            border: "1px solid #05070E",
            padding: "32px",
            textAlign: "center",
          }}
        >
          <h1 style={{ fontSize: "20px", fontWeight: 700, margin: 0, fontFamily: "ui-monospace, monospace" }}>
            Secure One-Time Print Link
          </h1>
          <p
            style={{
              fontSize: "14px",
              color: "#434E68",
              marginTop: "10px",
              lineHeight: 1.6,
            }}
          >
            End-to-end encrypted document protected by PrintOnce. Opens only in a real browser
            when unlocked by the print shop.
          </p>
        </div>
      </main>
    );
  }

  return <ReceiverPrintClient sessionId={id} />;
}
