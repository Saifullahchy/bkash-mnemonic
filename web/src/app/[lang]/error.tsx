"use client";

import { RotateCw, WifiOff } from "lucide-react";
import { useEffect } from "react";
import { Button } from "@/components/ui/Button";
import { useI18n } from "@/lib/i18n/I18nProvider";

/** Shown when the home page can't load offers (e.g. API unreachable). */
export default function HomeError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  const { t } = useI18n();

  useEffect(() => {
    // Hook for error reporting (Sentry etc.) in a later phase.
    console.error(error);
  }, [error]);

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 px-6 py-20 text-center">
      <span className="bg-brand-100 text-brand-500 grid size-14 place-items-center rounded-2xl">
        <WifiOff className="size-7" aria-hidden />
      </span>
      <div>
        <h1 className="text-ink text-lg font-bold">{t.homeError.title}</h1>
        <p className="text-muted mt-1 text-sm">{t.homeError.body}</p>
      </div>
      <Button onClick={() => retry()}>
        <RotateCw className="size-4" />
        {t.homeError.retry}
      </Button>
    </main>
  );
}
