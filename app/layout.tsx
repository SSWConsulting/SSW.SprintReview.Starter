import React from "react";
import "./globals.css";
import { cssVariables } from "../components/email/theme";
import { getSettings } from "../lib/settings";

export const metadata = {
  title: "Sprint Reviews",
};

// The CMS writes the settings file while the dev server is running, and the colours come from it.
export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const style = cssVariables(await getSettings().catch(() => ({})));
  return (
    <html lang="en" style={style}>
      <body>
        <main>{children}</main>
      </body>
    </html>
  );
}
