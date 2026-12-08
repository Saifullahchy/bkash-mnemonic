"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { Spinner } from "@/components/ui/Spinner";
import { getApiErrorCode } from "@/lib/api/errors";
import { useMeQuery } from "@/features/auth/api/authApi";
import { ChangePasswordForm } from "@/features/auth/components/ChangePasswordForm";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";

/**
 * Authenticated layout. The proxy already redirects visitors without a cookie;
 * this verifies the session with the API (expired, revoked or deactivated
 * admins are sent back to /login).
 */
export function AdminShell({ children }: { children: ReactNode }) {
  const { data: admin, isError, error } = useMeQuery();
  const router = useRouter();
  const pathname = usePathname();
  const mainRef = useRef<HTMLElement>(null);

  // The content area is the scroller (not the window), so start each page at the top.
  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
  }, [pathname]);

  useEffect(() => {
    // A changed network is sent to the code step by the API layer (store/baseApi.ts).
    if (isError && getApiErrorCode(error) !== "NETWORK_CHANGED") {
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    }
  }, [isError, error, pathname, router]);

  if (!admin) {
    return (
      <div className="grid min-h-dvh place-items-center">
        <Spinner className="size-7" label="Checking your session" />
      </div>
    );
  }

  // A temporary password (new member, or reset by a super admin) opens nothing else.
  if (admin.mustChangePassword) {
    return (
      <div className="bg-canvas grid min-h-dvh place-items-center p-6">
        <div className="border-line shadow-card w-full max-w-[440px] rounded-[18px] border bg-white p-8">
          <h1 className="text-ink text-2xl font-extrabold">Set your own password</h1>
          <p className="text-muted mt-1.5 mb-6 text-sm">
            Your password was set by a super admin. Choose your own to continue, {admin.name}.
          </p>
          <ChangePasswordForm
            currentLabel="Password you were given"
            submitLabel="Save and continue"
          />
        </div>
      </div>
    );
  }

  return (
    // App-style shell: the window never scrolls. Sidebar and top bar stay put and
    // only the page content scrolls, so nothing shifts or bounces (e.g. when a
    // drawer opens and the page scrollbar would otherwise disappear).
    <div className="flex h-dvh overflow-hidden">
      <Sidebar admin={admin} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar admin={admin} />
        {/*
          Figma "Body": 32px padding; content is 1112px wide (1440 frame − 264 sidebar
          − 2×32). Wider screens keep that width, centred, on every page.
        */}
        {/*
          `relative` makes this scroller the containing block for absolutely positioned
          descendants (e.g. Tailwind's `sr-only` inputs and labels). Without it they are
          positioned against the page, stretch it past the viewport and let the whole
          window scroll the shell off screen.
        */}
        <main
          ref={mainRef}
          className="scrollbar-pink relative min-h-0 flex-1 [scrollbar-gutter:stable] overflow-y-auto overscroll-contain p-8"
        >
          <div className="mx-auto w-full max-w-[1112px]">{children}</div>
        </main>
      </div>
    </div>
  );
}
