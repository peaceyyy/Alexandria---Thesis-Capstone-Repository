import type { Metadata } from "next";
import { Inter, Khula, Geist } from "next/font/google";
import "./globals.css";
import { cn } from "@/lib/utils";
import { ToastProvider } from "@/components/ui/toast-provider";
import { TooltipProvider } from "@/components/ui/tooltip";
import { isStagingEnvironment } from "@/lib/services/school-postgres-config";

const geist = Geist({ subsets: ["latin"], variable: "--font-sans" });

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const khula = Khula({
  variable: "--font-khula",
  subsets: ["latin"],
  weight: ["400", "600", "700", "800"],
});

export async function generateMetadata(): Promise<Metadata> {
  const isStaging = isStagingEnvironment();
  return {
    title: {
      default: isStaging ? "[STAGING] Alexandria" : "Alexandria",
      template: isStaging ? "%s | [STAGING] Alexandria" : "%s | Alexandria",
    },
    description: "DCISM thesis and capstone repository.",
  };
}

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const isStaging = isStagingEnvironment();

  return (
    <html
      lang="en"
      className={cn(
        inter.variable,
        khula.variable,
        "font-sans",
        geist.variable,
      )}
      suppressHydrationWarning
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('alexandria-theme');document.documentElement.dataset.theme=t==='light'?'light':'dark';}catch(e){}})();`,
          }}
        />
      </head>
      <body>
        <ToastProvider>
          <TooltipProvider>{children}</TooltipProvider>
        </ToastProvider>
        {isStaging && (
          <div
            aria-label="Staging environment"
            className="pointer-events-none fixed right-3 bottom-3 z-50 rounded-full border border-amber-600/60 bg-amber-400 px-3 py-1 text-[11px] font-bold tracking-wider text-amber-950 uppercase shadow-sm"
          >
            Staging
          </div>
        )}
      </body>
    </html>
  );
}
