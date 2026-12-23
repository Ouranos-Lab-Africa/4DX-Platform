import type { Metadata, Viewport } from "next";
import "./globals.css";
import Providers from "./providers";

export const metadata: Metadata = {
  title: "4DX",
  description: "Goals, weekly targets and tasks for your team, in one place.",
  applicationName: "4DX",
  appleWebApp: { capable: true, title: "4DX", statusBarStyle: "default" },
};

export const viewport: Viewport = { themeColor: "#ffffff", viewportFit: "cover" };

// Every page depends on who is signed in, so nothing gains from being prerendered.
// It also avoids a Next.js fault: with a prerendered page opened at a ?query, links
// to the same page without that query do nothing.
export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" style={{ height: "100%" }}>
      <body style={{ height: "100%", margin: 0, padding: 0 }}>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
