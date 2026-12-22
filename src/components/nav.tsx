"use client";

import { LayoutDashboard, Link2, List, LogOut, Users } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { AddFeedbackButton, AddMemberButton, useWorkspace } from "./workspace";
import { Logo } from "./ui";

const LINKS = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/team", label: "Team", icon: Users },
  { href: "/feedback", label: "All feedback", icon: List },
  { href: "/jira", label: "Jira", icon: Link2 },
];

function LogOutButton({ className }: { className: string }) {
  const { notify } = useWorkspace();
  const [leaving, setLeaving] = useState(false);
  return (
    <button
      type="button"
      disabled={leaving}
      className={className}
      onClick={async () => {
        setLeaving(true);
        const { error } = await authClient.signOut();
        if (error) {
          setLeaving(false);
          return notify("Couldn't log out. Try again.");
        }
        // A full load clears every page the browser kept in memory.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        window.location.assign("/login");
      }}
    >
      <LogOut className="size-4.5" aria-hidden /> Log out
    </button>
  );
}

export function Nav({ name, email, hasTeam }: { name: string; email: string; hasTeam: boolean }) {
  const pathname = usePathname();
  const current = (href: string) => (pathname.startsWith(href) ? "page" : undefined);

  return (
    <>
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col bg-ink p-4 text-white lg:flex">
        <Logo className="px-3 pt-3 pb-8" />
        {hasTeam ? (
          <AddFeedbackButton className="btn btn-sun mb-6 min-h-12" />
        ) : (
          <AddMemberButton className="btn btn-sun mb-6 min-h-12" />
        )}
        <nav aria-label="Main" className="grid gap-1">
          {LINKS.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              aria-current={current(href)}
              className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium text-white/75 transition-colors hover:text-white aria-[current=page]:bg-white/12 aria-[current=page]:text-white"
            >
              <Icon className="size-4.5" aria-hidden /> {label}
            </Link>
          ))}
        </nav>
        <div className="mt-auto border-t border-white/15 pt-4">
          <p className="truncate px-3 text-sm font-medium"><bdi>{name}</bdi></p>
          <p className="truncate px-3 text-xs text-white/70">{email}</p>
          <LogOutButton className="mt-2 flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium text-white/75 hover:text-white" />
        </div>
      </aside>

      <header className="flex items-center justify-between bg-ink px-4 py-2 text-white lg:hidden">
        <Logo />
        <LogOutButton className="flex min-h-11 items-center gap-2 text-sm font-medium text-white/80" />
      </header>
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-4 border-t border-line bg-white pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        {LINKS.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            aria-current={current(href)}
            className="flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-medium text-muted aria-[current=page]:font-semibold aria-[current=page]:text-ink"
          >
            <Icon className="size-5" aria-hidden /> {label}
          </Link>
        ))}
      </nav>
      {hasTeam && (
        <AddFeedbackButton className="btn btn-sun fixed right-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-10 min-h-13 rounded-full px-5 text-base shadow-lift lg:hidden" />
      )}
    </>
  );
}
