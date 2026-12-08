"use client";

import { QRCodeSVG } from "qrcode.react";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { getApiErrorCode, getApiErrorMessage } from "@/lib/api/errors";
import {
  useTwoFactorEnableMutation,
  useTwoFactorSetupMutation,
  useTwoFactorVerifyMutation,
  type TwoFactorSetup,
} from "../api/authApi";

const primaryButton =
  "flex h-12 w-full items-center justify-center rounded-xl bg-[#e2136e] text-[15px] leading-[normal] font-bold text-white drop-shadow-[0_4px_6px_rgb(74_25_48/0.18)] transition-colors hover:bg-[#c70f60] disabled:opacity-70";
const linkButton = "text-[13px] font-semibold text-[#e2136e] hover:underline";

function Heading({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <h2 className="text-3xl leading-[normal] font-extrabold text-[#21181c]">{title}</h2>
      <p className="text-sm leading-[21px] text-[#5d5358]">{children}</p>
    </div>
  );
}

function ErrorNote({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
      {message}
    </p>
  );
}

function CodeInput({
  label,
  value,
  onChange,
  backup = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Backup codes are letters and digits; app codes are six digits. */
  backup?: boolean;
}) {
  const id = useId();
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), [backup]);
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[13px] font-semibold text-[#21181c]">
        {label}
      </label>
      <input
        ref={ref}
        id={id}
        name="code"
        value={value}
        onChange={(e) =>
          onChange(
            backup ? e.target.value.slice(0, 20) : e.target.value.replace(/\D/g, "").slice(0, 6),
          )
        }
        inputMode={backup ? "text" : "numeric"}
        autoComplete="one-time-code"
        autoCapitalize="characters"
        spellCheck={false}
        placeholder={backup ? "XXXXX-XXXXX" : "000000"}
        className="h-12 w-full rounded-xl border border-[#d7cfd3] bg-white px-4 text-center font-mono text-xl tracking-[0.3em] text-[#21181c] outline-none placeholder:text-[#c9c1c5] focus:border-[#e2136e] focus:ring-2 focus:ring-[#e2136e]/20"
      />
    </div>
  );
}

interface StepProps {
  /** Signed in: go to the panel. */
  onDone: () => void;
  /** The password step timed out, or the admin wants to start over. */
  onRestart: (message?: string) => void;
}

/** True when the password step is no longer good and the admin must start again. */
const expired = (error: Parameters<typeof getApiErrorCode>[0]) =>
  getApiErrorCode(error) === "TWO_FACTOR_SESSION_EXPIRED";

/** Second sign-in step: a code from the authenticator app, or a backup code. */
export function TwoFactorCodeStep({ onDone, onRestart }: StepProps) {
  const [verify, { isLoading }] = useTwoFactorVerifyMutation();
  const [code, setCode] = useState("");
  const [backup, setBackup] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const result = await verify({ code });
    if ("error" in result) {
      if (expired(result.error)) return onRestart(getApiErrorMessage(result.error));
      setError(getApiErrorMessage(result.error));
      setCode("");
      return;
    }
    onDone();
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-6">
      <Heading title="Enter your code">
        {backup
          ? "Enter one of the backup codes you saved when you set up your authenticator. Each code works once."
          : "Open your authenticator app (Google Authenticator or similar) and enter the 6-digit code for Mnemonic Admin."}
      </Heading>
      <CodeInput
        key={backup ? "backup" : "app"}
        label={backup ? "Backup code" : "Authenticator code"}
        value={code}
        onChange={setCode}
        backup={backup}
      />
      <ErrorNote message={error} />
      <button type="submit" disabled={isLoading || code.length < 6} className={primaryButton}>
        {isLoading ? "Checking…" : "Verify and sign in"}
      </button>
      <div className="flex items-center justify-between">
        <button
          type="button"
          className={linkButton}
          onClick={() => {
            setBackup((v) => !v);
            setCode("");
            setError(null);
          }}
        >
          {backup ? "Use the authenticator app" : "Use a backup code"}
        </button>
        <button type="button" className={linkButton} onClick={() => onRestart()}>
          Back to sign in
        </button>
      </div>
    </form>
  );
}

/** First sign-in: scan the QR code, confirm with a code, then save the backup codes. */
export function TwoFactorSetupStep({ onDone, onRestart }: StepProps) {
  const [beginSetup] = useTwoFactorSetupMutation();
  const [enable, { isLoading }] = useTwoFactorEnableMutation();
  const [setup, setSetup] = useState<TwoFactorSetup | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);
  const [copied, setCopied] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return; // one secret per visit (effects run twice in dev)
    started.current = true;
    void beginSetup().then((result) => {
      if ("error" in result) {
        if (expired(result.error)) return onRestart(getApiErrorMessage(result.error));
        setError(getApiErrorMessage(result.error));
        return;
      }
      setSetup(result.data);
    });
  }, [beginSetup, onRestart]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const result = await enable({ code });
    if ("error" in result) {
      if (expired(result.error)) return onRestart(getApiErrorMessage(result.error));
      setError(getApiErrorMessage(result.error));
      setCode("");
      return;
    }
    setBackupCodes(result.data.backupCodes);
  };

  if (backupCodes) {
    const text = backupCodes.join("\n");
    return (
      <div className="flex flex-col gap-6">
        <Heading title="Save your backup codes">
          If you lose your phone, one of these codes signs you in instead. Each works once. They are
          shown only now, so keep them somewhere safe.
        </Heading>
        <ul className="grid grid-cols-2 gap-2 rounded-xl border border-[#eee6ea] bg-[#f7f5f6] p-4 font-mono text-sm text-[#21181c]">
          {backupCodes.map((backupCode) => (
            <li key={backupCode} className="text-center tracking-wider">
              {backupCode}
            </li>
          ))}
        </ul>
        <div className="flex gap-3">
          <button
            type="button"
            className="h-11 flex-1 rounded-xl border border-[#d7cfd3] text-sm font-semibold text-[#21181c] hover:bg-[#f7f5f6]"
            onClick={() => {
              void navigator.clipboard.writeText(text).then(() => setCopied(true));
            }}
          >
            {copied ? "Copied" : "Copy"}
          </button>
          <a
            className="flex h-11 flex-1 items-center justify-center rounded-xl border border-[#d7cfd3] text-sm font-semibold text-[#21181c] hover:bg-[#f7f5f6]"
            href={`data:text/plain;charset=utf-8,${encodeURIComponent(`Mnemonic Admin backup codes\n\n${text}\n`)}`}
            download="mnemonic-admin-backup-codes.txt"
          >
            Download
          </a>
        </div>
        <button type="button" className={primaryButton} onClick={onDone}>
          I saved them, continue
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-6">
      <Heading title="Set up your authenticator">
        Admin accounts need a second step to sign in. Scan this QR code with Google Authenticator
        (or any authenticator app), then enter the 6-digit code it shows.
      </Heading>
      <div className="flex flex-col items-center gap-3 rounded-xl border border-[#eee6ea] bg-white p-4">
        {setup ? (
          <>
            <QRCodeSVG value={setup.uri} size={176} marginSize={2} title="Authenticator QR code" />
            <p className="text-center text-xs text-[#5d5358]">
              Can&apos;t scan? Enter this key in the app:
              <span className="mt-1 block font-mono text-[13px] tracking-wider break-all text-[#21181c] select-all">
                {setup.secret.match(/.{1,4}/g)?.join(" ")}
              </span>
            </p>
          </>
        ) : (
          <div className="grid size-[176px] place-items-center text-xs text-[#8e8589]">
            {error ? "Could not load" : "Loading…"}
          </div>
        )}
      </div>
      <CodeInput label="Code from the app" value={code} onChange={setCode} />
      <ErrorNote message={error} />
      <button
        type="submit"
        disabled={isLoading || !setup || code.length < 6}
        className={primaryButton}
      >
        {isLoading ? "Checking…" : "Turn on and sign in"}
      </button>
      <button type="button" className={`${linkButton} self-center`} onClick={() => onRestart()}>
        Back to sign in
      </button>
    </form>
  );
}
