"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

import { AppNavigation } from "@/components/AppNavigation";

function BrandMark() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 64 64"
      className="h-9 w-9"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect x="18" y="4" width="10" height="26" rx="5" fill="#ffffff" stroke="#111111" strokeWidth="4" />
      <rect x="36" y="4" width="10" height="26" rx="5" fill="#ffffff" stroke="#111111" strokeWidth="4" />
      <rect x="10" y="22" width="44" height="38" rx="18" fill="#ffffff" stroke="#111111" strokeWidth="4" />
      <circle cx="26" cy="40" r="3" fill="#111111" />
      <circle cx="38" cy="40" r="3" fill="#111111" />
      <rect x="30" y="46" width="4" height="8" rx="2" fill="#111111" />
    </svg>
  );
}

function CaretIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-3.5 w-3.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

export function AppShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [isTopNavCollapsed, setIsTopNavCollapsed] = useState(false);
  const isDocumentReaderRoute = pathname.startsWith("/document/");

  useEffect(() => {
    function handleTopNavVisibility(event: Event) {
      const customEvent = event as CustomEvent<{ collapsed?: boolean }>;

      if (typeof customEvent.detail?.collapsed !== "boolean") {
        return;
      }

      setIsTopNavCollapsed(customEvent.detail.collapsed);
    }

    window.addEventListener(
      "lumina:top-nav-visibility",
      handleTopNavVisibility as EventListener,
    );

    return () => {
      window.removeEventListener(
        "lumina:top-nav-visibility",
        handleTopNavVisibility as EventListener,
      );
    };
  }, []);

  return (
    <div className="flex min-h-screen flex-col">
      {!isDocumentReaderRoute || !isTopNavCollapsed ? (
        <header className="sticky top-0 z-40 bg-[#49b186] text-white shadow-[0_14px_34px_-28px_rgba(22,73,55,0.85)]">
          <div className="mx-auto w-full max-w-[1200px] px-6 pt-4 pb-0">
            <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
              <Link href="/" className="flex items-center gap-3">
                <BrandMark />
                <span className="text-[1.35rem] font-semibold tracking-tight text-white">
                  Lumina
                </span>
              </Link>

              <div className="flex flex-wrap items-center gap-4 text-sm font-medium text-white/90 xl:text-lg">
                <div className="inline-flex items-center gap-2">
                  Source: English
                  <CaretIcon />
                </div>
                <div className="inline-flex items-center gap-2">
                  Target: German
                  <CaretIcon />
                </div>
              </div>

              <div className="flex items-center gap-3">
                <span className="inline-flex items-center rounded-full bg-[#3da077] px-3 py-2 text-sm font-semibold text-white">
                  Local-first
                </span>
                <Link
                  href="/settings"
                  aria-label="Open settings"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full border-2 border-white bg-[#1f8cd6] text-sm font-semibold text-white transition hover:bg-[#1878b9]"
                >
                  L
                </Link>
              </div>
            </div>

            <div className="mt-4">
              <AppNavigation />
            </div>
          </div>
        </header>
      ) : null}

      <div className="flex-1">{children}</div>
    </div>
  );
}
