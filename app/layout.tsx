import { headers } from "next/headers";
import { isPetalHost } from "@/lib/studios";
import { StudioProvider } from "@/components/studio-context";
import "./petalstories.css";
import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ScrollRevealProvider } from "@/hooks/ScrollRevealProvider";
import { SiteChrome } from "@/components/site-chrome";

async function petalHost() {
  return isPetalHost((await headers()).get("host"));
}

export async function generateMetadata(): Promise<Metadata> {
  return await petalHost() ? {
    title: "Petal Stories | Pixtack",
    description: "Maternity, newborn and family photography in Hyderabad by Petal Stories.",
    icons: { icon: "/petalstories/icon.svg" },
  } : {
    title: "Roselanes by Jeev | Pixtack",
    icons: { icon: "/brand/favicon.png" },
    description: "Luxe Wedding and Lifestyle Photography",
  };
}

/* Keep Safari's browser chrome and the display-cutout area in the brand colour. */
export async function generateViewport(): Promise<Viewport> {
  return {
    width: "device-width",
    initialScale: 1,
    viewportFit: "cover",
    themeColor: await petalHost() ? "#f3dfd2" : "#5c0c24",
  };
}

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const petal = await petalHost();
  return (
    <html lang="en" data-studio={petal ? "petalstories" : "roselanes"}>
      <body>
        <StudioProvider value={petal}>
          <SiteChrome />
          <ScrollRevealProvider />
          {children}
        </StudioProvider>
      </body>
    </html>
  );
}