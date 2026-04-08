"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

type HomeWorkspaceSection = "home" | "library" | "saved" | "import";

function HomeIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3.5 11.5 12 4l8.5 7.5" />
      <path d="M6.5 10.8v8.7h11v-8.7" />
      <path d="M10 19.5v-5h4v5" />
    </svg>
  );
}

function ReviewIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M8 6.5h10" />
      <path d="M8 11.5h10" />
      <path d="M8 16.5h6" />
      <path d="M4.5 6.5h.01" />
      <path d="M4.5 11.5h.01" />
      <path d="M4.5 16.5h.01" />
    </svg>
  );
}

function SettingsIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="12" cy="12" r="3.25" />
      <path d="M19.4 15a1 1 0 0 0 .2 1.1l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1 1 0 0 0-1.1-.2 1 1 0 0 0-.6.9V20a2 2 0 1 1-4 0v-.2a1 1 0 0 0-.7-.9 1 1 0 0 0-1 .2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1 1 0 0 0 .2-1.1 1 1 0 0 0-.9-.6H4a2 2 0 1 1 0-4h.2a1 1 0 0 0 .9-.7 1 1 0 0 0-.2-1l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1 1 0 0 0 1.1.2 1 1 0 0 0 .6-.9V4a2 2 0 1 1 4 0v.2a1 1 0 0 0 .7.9 1 1 0 0 0 1-.2l.1-.1a2 2 0 0 1 2.8 2.8l-.1.1a1 1 0 0 0-.2 1.1 1 1 0 0 0 .9.6h.2a2 2 0 1 1 0 4H20a1 1 0 0 0-.6.7Z" />
    </svg>
  );
}

function LibraryIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M5 5.5h10.5a2 2 0 0 1 2 2V19H7a2 2 0 0 0-2 2V5.5Z" />
      <path d="M7 19V5.5" />
      <path d="M9.5 9.5h5.5" />
      <path d="M9.5 13h5.5" />
    </svg>
  );
}

function BookmarkIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M7 4.5h10a1.5 1.5 0 0 1 1.5 1.5v13L12 15l-6.5 4V6A1.5 1.5 0 0 1 7 4.5Z" />
    </svg>
  );
}

function normalizeHash(hash: string): string {
  if (hash === "#library" || hash === "#saved-sentences" || hash === "#import") {
    return hash;
  }

  return "";
}

function getHashForSection(section: HomeWorkspaceSection): string {
  if (section === "library") {
    return "#library";
  }

  if (section === "saved") {
    return "#saved-sentences";
  }

  if (section === "import") {
    return "#import";
  }

  return "";
}

function isActivePath(pathname: string, hash: string, href: string): boolean {
  if (href === "/") {
    return (
      pathname === "/" &&
      hash !== "#library" &&
      hash !== "#saved-sentences" &&
      hash !== "#import"
    ) || pathname.startsWith("/document/");
  }

  if (href.startsWith("/#")) {
    return pathname === "/" && hash === href.slice(1);
  }

  return pathname === href || pathname.startsWith(`${href}/`);
}

const links = [
  { href: "/", label: "Home", icon: <HomeIcon /> },
  { href: "/#library", label: "Library", icon: <LibraryIcon /> },
  { href: "/#saved-sentences", label: "Saved Sentences", icon: <BookmarkIcon /> },
  { href: "/review", label: "Review", icon: <ReviewIcon /> },
  { href: "/settings", label: "Settings", icon: <SettingsIcon /> },
] as const;

export function AppNavigation() {
  const pathname = usePathname();
  const [activeHash, setActiveHash] = useState("");

  useEffect(() => {
    function syncHash() {
      setActiveHash(normalizeHash(window.location.hash));
    }

    syncHash();
    window.addEventListener("hashchange", syncHash);
    window.addEventListener("popstate", syncHash);

    return () => {
      window.removeEventListener("hashchange", syncHash);
      window.removeEventListener("popstate", syncHash);
    };
  }, [pathname]);

  function handleHomeSectionNavigation(section: HomeWorkspaceSection): void {
    const nextHash = getHashForSection(section);
    const nextUrl = nextHash ? `/${nextHash}` : "/";

    window.history.pushState(null, "", nextUrl);
    setActiveHash(nextHash);
    window.dispatchEvent(
      new CustomEvent("lumina:workspace-section", {
        detail: { section },
      }),
    );
  }

  return (
    <nav className="flex flex-wrap items-end gap-2">
      {links.map((link) => {
        const active = isActivePath(pathname, activeHash, link.href);
        const isHomeWorkspaceLink =
          link.href === "/" ||
          link.href === "/#library" ||
          link.href === "/#saved-sentences";

        if (pathname === "/" && isHomeWorkspaceLink) {
          const section: HomeWorkspaceSection =
            link.href === "/"
              ? "home"
              : link.href === "/#library"
                ? "library"
                : "saved";

          return (
            <button
              key={link.href}
              type="button"
              onClick={() => {
                handleHomeSectionNavigation(section);
              }}
              className={`inline-flex items-center gap-2 rounded-t-md px-4 py-2 text-sm font-semibold transition ${
                active
                  ? "bg-[#e6efe8] text-[#1a1a1a]"
                  : "bg-[#a8d5c0] text-[#2e6f58] hover:bg-[#b7dfcc] hover:text-[#1a1a1a]"
              }`}
            >
              {link.icon}
              {link.label}
            </button>
          );
        }

        return (
          <Link
            key={link.href}
            href={link.href}
            className={`inline-flex items-center gap-2 rounded-t-md px-4 py-2 text-sm font-semibold transition ${
              active
                ? "bg-[#e6efe8] text-[#1a1a1a]"
                : "bg-[#a8d5c0] text-[#2e6f58] hover:bg-[#b7dfcc] hover:text-[#1a1a1a]"
            }`}
          >
            {link.icon}
            {link.label}
          </Link>
        );
      })}

      <div className="flex-1" />

      {pathname === "/" ? (
        <button
          type="button"
          onClick={() => {
            handleHomeSectionNavigation("import");
          }}
          className={`mb-2 inline-flex items-center justify-center rounded-md px-4 py-2 text-sm font-semibold transition ${
            activeHash === "#import"
              ? "bg-[#e6efe8] text-[#1a1a1a]"
              : "bg-[#3b8f70] text-white hover:bg-[#337b61]"
          }`}
        >
          Import Material
        </button>
      ) : (
        <Link
          href="/#import"
          className="mb-2 inline-flex items-center justify-center rounded-md bg-[#3b8f70] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#337b61]"
        >
          Import Material
        </Link>
      )}
    </nav>
  );
}
