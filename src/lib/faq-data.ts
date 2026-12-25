export interface FaqItem {
  q: string;
  a: string;
}

export const FAQ_ITEMS: FaqItem[] = [
  {
    q: "Does the print shop need to install an app or create an account?",
    a: "No. They just open the one-time link you send them in a regular browser and click Unlock & Print. No logins, room codes, or software downloads required.",
  },
  {
    q: "Does sending the link on WhatsApp accidentally consume my one-time link?",
    a: "No. PrintOnce detects messaging preview crawlers (WhatsApp, Telegram, Slack, Discord, Twitter, Facebook) and returns static metadata without touching your encrypted payload.",
  },
  {
    q: "Can PrintOnce's server read my document?",
    a: "No. Your browser encrypts the file with AES-256-GCM before upload. The decryption key lives strictly inside the URL #fragment, which browsers do not transmit in HTTP requests.",
  },
  {
    q: "What does the optional Jev AI advisor see?",
    a: "Only when you click Analyze label, it sends the document filename/label and file type (never file bytes or contents) to TypeSafe AI's Jev System One API to recommend a TTL, PIN, and watermark preset.",
  },
  {
    q: "Can a web app guarantee the shopkeeper cannot screenshot or save the document?",
    a: "No web app can guarantee that. While PrintOnce avoids ordinary download workflows, blurs previews on screen, offers direct BLE/USB printing where supported, and clears its own buffers afterward, the shopkeeper still controls their OS print dialog (Save as PDF), print spooler, and cameras.",
  },
  {
    q: "What file types and sizes are supported?",
    a: "PDF, JPG, and PNG files up to 15 MB.",
  },
];
