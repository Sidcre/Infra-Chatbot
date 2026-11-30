import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/toaster";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Infra Runbook Assistant — RAG chatbot for DevOps troubleshooting",
  description:
    "Ask infrastructure questions or paste error logs; get answers with citations from nginx, Docker, Linux and Cloudflare documentation. Retrieval-augmented generation with local embeddings (all-MiniLM-L6-v2).",
  keywords: ["RAG", "DevOps", "runbook", "troubleshooting", "nginx", "Docker", "Linux", "Cloudflare", "on-call", "SRE"],
  icons: {
    icon: "/logo.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased bg-background text-foreground`}
      >
        {children}
        <Toaster />
      </body>
    </html>
  );
}
