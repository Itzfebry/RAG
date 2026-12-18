import type { Metadata } from "next";
import { Geist, Newsreader } from "next/font/google";
import "./globals.css";
import { cn } from "@/lib/utils";
import SmoothScroll from "@/components/smooth-scroll";
import SplashScreen from "@/components/SplashScreen";

const SITE_URL = "https://www.itzai.site";
const OWNER_NAME = "Mochammad Ginata Febryansyah";

const geist = Geist({
  subsets: ["latin"],
  variable: "--font-geist-sans",
  display: "swap",
});

/* Serif editorial untuk judul konsultasi: memberi karakter "meja kerja"
   tanpa menambah beban visual. Bobot dibatasi supaya tidak norak. */
const newsreader = Newsreader({
  subsets: ["latin"],
  variable: "--font-newsreader",
  display: "swap",
  weight: ["400", "500", "600"],
  style: ["normal", "italic"],
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: `ITZ AI — Sistem AI & Konsultasi Bisnis oleh ${OWNER_NAME}`,
    template: "%s | ITZ AI",
  },
  description: `ITZ AI adalah platform konsultasi bisnis AI dan Production RAG Engine yang dikembangkan oleh ${OWNER_NAME} (M G Febryansyah / ItzFebry).`,
  applicationName: "ITZ AI",
  keywords: [
    "ITZ AI",
    OWNER_NAME,
    "M G Febryansyah",
    "ItzFebry",
    "RAG Engine",
    "Konsultasi AI Bisnis",
    "AI Chatbot Indonesia",
    "Next.js FastAPI RAG",
  ],
  authors: [{ name: OWNER_NAME, url: SITE_URL }],
  creator: OWNER_NAME,
  publisher: "ITZ AI",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    locale: "id_ID",
    url: SITE_URL,
    siteName: "ITZ AI",
    title: `ITZ AI — Sistem AI & Konsultasi Bisnis oleh ${OWNER_NAME}`,
    description: `Platform konsultasi bisnis AI dan Production RAG Engine yang dikembangkan oleh ${OWNER_NAME} (ItzFebry).`,
    images: [
      {
        url: "/image/itzai.png",
        width: 512,
        height: 512,
        alt: "ITZ AI Logo",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: `ITZ AI — Sistem AI & RAG oleh ${OWNER_NAME}`,
    description: `Platform konsultasi bisnis AI dan Production RAG Engine oleh ${OWNER_NAME} (ItzFebry).`,
    images: ["/image/itzai.png"],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  icons: {
    icon: "/image/favicon.png",
    shortcut: "/image/favicon.png",
    apple: "/image/favicon.png",
  },
  verification: {
    google: "XGw9Io4GxDtsr9fP4hUeqsA5RW9fv0SP32JtJVDQssI",
  },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      url: SITE_URL,
      name: "ITZ AI",
      alternateName: ["ITZ AI Indonesia", "ITZ AI RAG"],
      inLanguage: "id-ID",
      publisher: { "@id": `${SITE_URL}/#person` },
    },
    {
      "@type": "Person",
      "@id": `${SITE_URL}/#person`,
      name: OWNER_NAME,
      alternateName: ["M G Febryansyah", "ItzFebry", "Febryansyah"],
      url: SITE_URL,
      jobTitle: "AI & Full-Stack Software Engineer",
      sameAs: [
        "https://github.com/Itzfebry",
        "https://www.linkedin.com/in/mochammad-ginata-febryansyah-29708337a/",
      ],
    },
    {
      "@type": "SoftwareApplication",
      "@id": `${SITE_URL}/#app`,
      name: "ITZ AI",
      url: SITE_URL,
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      description:
        "Platform konsultasi bisnis berbasis AI dan Production RAG Engine untuk memetakan kebutuhan sistem dan menjawab berdasarkan basis pengetahuan resmi.",
      author: { "@id": `${SITE_URL}/#person` },
      creator: { "@id": `${SITE_URL}/#person` },
    },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" className={cn("h-full dark", geist.variable, newsreader.variable)}>
      <body className="font-sans bg-background text-foreground antialiased h-full">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        <SplashScreen />
        <SmoothScroll />
        {children}
      </body>
    </html>
  );
}
