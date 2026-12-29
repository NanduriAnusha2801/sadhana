import type { Metadata, Viewport } from "next";
import { Anek_Devanagari, Anek_Latin, Anek_Telugu, Tiro_Devanagari_Sanskrit, Tiro_Telugu } from "next/font/google";
import { cookies } from "next/headers";
import "./globals.css";

// Sister families: each has Latin, Telugu and Devanagari drawn to match.
const anek = Anek_Latin({ variable: "--font-anek", subsets: ["latin"] });
const anekTelugu = Anek_Telugu({ variable: "--font-anek-telugu", subsets: ["telugu"], preload: false });
const anekDevanagari = Anek_Devanagari({ variable: "--font-anek-devanagari", subsets: ["devanagari"], preload: false });
const tiro = Tiro_Telugu({ variable: "--font-tiro", weight: "400", subsets: ["latin", "telugu"] });
const tiroDevanagari = Tiro_Devanagari_Sanskrit({ variable: "--font-tiro-deva", weight: "400", subsets: ["devanagari"], preload: false });

export const metadata: Metadata = {
  title: { default: "Sadhana – Sacred Daily Practice", template: "%s – Sadhana" },
  description: "Keep your daily sloka chanting on a digital rudraksha mala.",
  applicationName: "Sadhana",
  appleWebApp: { capable: true, title: "Sadhana", statusBarStyle: "default" },
  robots: { index: false },
};

const GROUND = { LIGHT: "#fbf4e2", DARK: "#1c0b0c" };

/** Mirrored from the saved preference so the first paint has the right theme. */
async function savedTheme() {
  const saved = (await cookies()).get("sadhana_theme")?.value;
  return saved === "DARK" || saved === "SYSTEM" ? saved : "LIGHT";
}

/** Colours the phone's status bar to match the page. */
export async function generateViewport(): Promise<Viewport> {
  const theme = await savedTheme();
  return {
    viewportFit: "cover",
    themeColor:
      theme === "SYSTEM"
        ? [
            { media: "(prefers-color-scheme: light)", color: GROUND.LIGHT },
            { media: "(prefers-color-scheme: dark)", color: GROUND.DARK },
          ]
        : GROUND[theme],
  };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      data-theme={await savedTheme()}
      suppressHydrationWarning
      className={[anek, anekTelugu, anekDevanagari, tiro, tiroDevanagari].map((f) => f.variable).join(" ")}
    >
      <body>{children}</body>
    </html>
  );
}
