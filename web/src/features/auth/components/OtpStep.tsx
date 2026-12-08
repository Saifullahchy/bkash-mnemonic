"use client";

import { Loader2 } from "lucide-react";
import Image from "next/image";
import { useEffect, useId, useState, type FormEvent } from "react";
import { isApiErrorBody } from "@/lib/api/envelope";
import { getApiErrorCode, getApiErrorMessage } from "@/lib/api/errors";
import { cn } from "@/lib/cn";
import { PHONE_COUNTRY_CODE } from "@/lib/constants";
import { formatNumber } from "@/lib/formatters";
import { useI18n } from "@/lib/i18n/I18nProvider";
import { useAppDispatch } from "@/store/hooks";
import { useLoginWithPhoneMutation, useVerifyOtpMutation } from "../api/authApi";
import { OTP_LENGTH, toEnglishDigits } from "../schemas";
import { completeLogin } from "../thunks";

interface OtpStepProps {
  titleId: string;
  /** The number the code was sent to (01XXXXXXXXX). */
  phone: string;
  /** Seconds until another code may be asked for. */
  resendInSeconds: number;
  onChangeNumber: () => void;
}

/** A number in the API error's `details`, e.g. `attemptsLeft` or `retryAfterSeconds`. */
function errorDetail(error: unknown, key: string): number | undefined {
  if (!error || typeof error !== "object" || !("data" in error)) return undefined;
  if (!isApiErrorBody(error.data)) return undefined;
  const details = error.data.error.details;
  if (!details || typeof details !== "object") return undefined;
  const value = (details as Record<string, unknown>)[key];
  return typeof value === "number" ? value : undefined;
}

/**
 * Second step of the login popup when the API asks for an SMS code: enter the code,
 * ask for another after the wait, or go back and change the number.
 */
export function OtpStep({ titleId, phone, resendInSeconds, onChangeNumber }: OtpStepProps) {
  const dispatch = useAppDispatch();
  const { locale, t } = useI18n();
  const codeId = useId();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(resendInSeconds);
  const [verifyOtp, { isLoading: verifying }] = useVerifyOtpMutation();
  const [loginWithPhone, { isLoading: resending }] = useLoginWithPhoneMutation();

  const waiting = secondsLeft > 0;
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(() => setSecondsLeft((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [waiting]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setNotice(null);
    if (code.length !== OTP_LENGTH) {
      setError(t.login.otp.codeRequired);
      return;
    }
    const result = await verifyOtp({ phone, code });
    if ("error" in result) {
      const left = errorDetail(result.error, "attemptsLeft");
      setError(
        getApiErrorCode(result.error) === "OTP_INVALID" && left !== undefined && left > 0
          ? t.login.otp.wrongCode(formatNumber(left, locale))
          : getApiErrorMessage(result.error, t.errors),
      );
      setCode("");
      return;
    }
    if (result.data.participant) dispatch(completeLogin(result.data.participant));
  };

  const resend = async () => {
    setError(null);
    setNotice(null);
    const result = await loginWithPhone({ phone });
    if ("error" in result) {
      const wait = errorDetail(result.error, "retryAfterSeconds");
      if (wait !== undefined) setSecondsLeft(wait);
      setError(getApiErrorMessage(result.error, t.errors));
      return;
    }
    // OTP was switched off in between: the number is simply logged in.
    if (result.data.participant) {
      dispatch(completeLogin(result.data.participant));
      return;
    }
    setCode("");
    setSecondsLeft(result.data.otp?.resendInSeconds ?? resendInSeconds);
    setNotice(t.login.otp.resent);
  };

  return (
    <form onSubmit={submit} noValidate className="contents">
      <div className="flex flex-col gap-5">
        <div className="flex items-center gap-2.5">
          <span className="grid size-[55px] shrink-0 place-items-center rounded-lg bg-[#fce7f1]">
            <Image
              src="/images/icons/smartphone.svg"
              alt=""
              aria-hidden
              width={37}
              height={37}
              unoptimized
            />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
            <h2 id={titleId} className="text-[17px] leading-[21px] font-semibold text-[#21181c]">
              {t.login.otp.title}
            </h2>
            <p className="text-xs leading-[1.4] text-[#5d5358]">
              {t.login.otp.sentTo(`${PHONE_COUNTRY_CODE} ${phone}`)}
            </p>
          </div>
        </div>

        <div>
          <label htmlFor={codeId} className="sr-only">
            {t.login.otp.codeLabel}
          </label>
          <input
            id={codeId}
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="••••••"
            maxLength={OTP_LENGTH}
            autoFocus
            value={code}
            onChange={(e) => {
              setCode(toEnglishDigits(e.target.value).slice(0, OTP_LENGTH));
              setError(null);
            }}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? `${codeId}-error` : undefined}
            // 16px or more: iPhones zoom the page into any text field smaller than that.
            className={cn(
              "h-12 w-full rounded-xl border border-[#eae3e6] bg-[#f7f5f6] px-[13px] text-center text-xl leading-[normal] font-extrabold tracking-[0.5em] text-[#21181c] transition-colors outline-none placeholder:text-[#8e8589] focus:border-[#e2136e]",
              error && "border-red-500 focus:border-red-500",
            )}
          />
        </div>
      </div>

      {error && (
        <p
          id={`${codeId}-error`}
          role="alert"
          className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700"
        >
          {error}
        </p>
      )}
      {notice && !error && (
        <p role="status" className="rounded-lg bg-[#fce7f1] px-3 py-2 text-xs text-[#b70d57]">
          {notice}
        </p>
      )}

      <button
        type="submit"
        disabled={verifying}
        aria-busy={verifying}
        className="flex h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#e2136e] px-4 text-sm leading-[normal] font-bold text-white shadow-[0_6px_18px_-6px_rgb(74_25_48/0.08)] transition-colors hover:bg-[#c70f60] disabled:opacity-70"
      >
        {verifying && <Loader2 className="size-4 animate-spin" aria-hidden />}
        {/* In a span so the spinner goes next to an element (see PhoneLoginModal). */}
        <span>{verifying ? t.login.otp.verifying : t.login.otp.verify}</span>
      </button>

      <div className="flex items-center justify-between gap-3 text-xs leading-[normal] font-medium">
        <button
          type="button"
          onClick={onChangeNumber}
          className="text-[#5d5358] underline hover:text-[#21181c]"
        >
          {t.login.otp.changeNumber}
        </button>
        <button
          type="button"
          onClick={resend}
          disabled={waiting || resending}
          className="text-[#e2136e] underline disabled:text-[#8e8589] disabled:no-underline"
        >
          <span>
            {resending
              ? t.login.otp.resending
              : waiting
                ? t.login.otp.resendIn(formatNumber(secondsLeft, locale))
                : t.login.otp.resend}
          </span>
        </button>
      </div>
    </form>
  );
}
