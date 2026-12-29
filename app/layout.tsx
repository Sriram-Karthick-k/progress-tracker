import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import "@fontsource-variable/inter";
import "./globals.css";
import { ProgressProvider } from "@/components/ProgressProvider";
import { ThemeProvider, THEME_NO_FLASH_SCRIPT } from "@/components/ThemeProvider";
import { AppearanceProvider } from "@/components/AppearanceProvider";
import { APPEARANCE_NO_FLASH_SCRIPT } from "@/lib/appearance";
import { APPEARANCE_CSS } from "@/lib/appearanceCss";
import { AppShell } from "@/components/AppShell";
import { LiveFavicon } from "@/components/LiveFavicon";
import { CommandPalette } from "@/components/CommandPalette";
import { NoteEditorHost } from "@/components/notebook/NoteEditorHost";
import { AutoSync } from "@/components/notebook/AutoSync";
import { LeetCodeSync } from "@/components/LeetCodeSync";
import { RouteResume } from "@/components/RouteResume";
import NextTopLoader from "nextjs-toploader";
import { ConfirmProvider, Toaster, TooltipProvider } from "@/components/ui";

export const metadata: Metadata = {
  // every page names itself ("Practice · Interview Prep"); a page that does not shows the default
  title: { default: "Interview Prep", template: "%s · Interview Prep" },
  description: "Track learning across all interview rounds.",
};

// the browser bar and the installed app take the dark page colour, and forms and scrollbars follow the theme
export const viewport: Viewport = { themeColor: "#070a12", colorScheme: "dark light" };

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_NO_FLASH_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: APPEARANCE_NO_FLASH_SCRIPT }} />
        <style dangerouslySetInnerHTML={{ __html: APPEARANCE_CSS }} />
      </head>
      <body className="min-h-screen font-sans text-slate-200 antialiased">
        <ThemeProvider>
          <AppearanceProvider>
            <ProgressProvider>
              <TooltipProvider>
                <ConfirmProvider>
                  <NextTopLoader color="rgb(var(--c-indigo-400))" height={2} showSpinner={false} shadow={false} crawlSpeed={160} speed={260} />
                  <Suspense fallback={null}>
                    <RouteResume />
                  </Suspense>
                  <AppShell>{children}</AppShell>
                  <LiveFavicon />
                  <CommandPalette />
                  <NoteEditorHost />
                  <AutoSync />
                  <LeetCodeSync />
                  <Toaster />
                </ConfirmProvider>
              </TooltipProvider>
            </ProgressProvider>
          </AppearanceProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
