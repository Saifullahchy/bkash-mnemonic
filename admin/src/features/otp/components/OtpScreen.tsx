"use client";

import { useState } from "react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/Button";
import { SectionCard } from "@/components/ui/Card";
import { Spinner } from "@/components/ui/Spinner";
import { TextAreaField } from "@/components/ui/TextField";
import { useToast } from "@/components/ui/Toast";
import { useMeQuery } from "@/features/auth/api/authApi";
import { getApiErrorMessage } from "@/lib/api/errors";
import { cn } from "@/lib/cn";
import {
  useGetOtpSettingsQuery,
  useSaveOtpMessagesMutation,
  type OtpMessages,
  type OtpSettings,
} from "../api/otpApi";

const PLACEHOLDER = "{OTP}";
const MAX_LENGTH = 320;
const SAMPLE_CODE = "123456";

/**
 * How many SMS a text is billed as. Plain English letters, digits and common punctuation
 * fit 160 characters in one SMS (153 each when split); anything else — Bangla, or a curly
 * quote pasted from a document — switches the whole message to 70 (67 each when split).
 */
function smsParts(text: string): { parts: number; unicode: boolean } {
  const sent = text.replaceAll(PLACEHOLDER, SAMPLE_CODE);
  const unicode = /[^\n\r\x20-\x7e]/.test(sent);
  const [single, split] = unicode ? [70, 67] : [160, 153];
  const length = sent.length;
  return { parts: length <= single ? 1 : Math.ceil(length / split), unicode };
}

function problemWith(text: string, language: string): string | undefined {
  const value = text.trim();
  if (!value) return `Write the ${language} message`;
  if (!value.includes(PLACEHOLDER)) return `Add ${PLACEHOLDER} where the code should appear`;
  if (value.length > MAX_LENGTH) return `Keep it under ${MAX_LENGTH} characters`;
  return undefined;
}

/**
 * Admin "OTP SMS": the text messages that carry the login code, one per site language.
 * Whether codes are asked for at all, and which provider sends them, is set on the
 * server and only shown here.
 */
export function OtpScreen() {
  const { data, isLoading, isError, refetch } = useGetOtpSettingsQuery();

  return (
    <>
      <PageHeader
        title="OTP SMS"
        description="The text message visitors get with their login code."
      />
      {isLoading ? (
        <div className="grid place-items-center py-20">
          <Spinner />
        </div>
      ) : isError || !data ? (
        <SectionCard title="Couldn't load the OTP settings">
          <Button variant="secondary" onClick={() => void refetch()}>
            Try again
          </Button>
        </SectionCard>
      ) : (
        // Remount when saved texts change, so the form starts from what is stored.
        <OtpForm key={`${data.messages.en}\n${data.messages.bn}`} settings={data} />
      )}
    </>
  );
}

function OtpForm({ settings }: { settings: OtpSettings }) {
  const toast = useToast();
  const { data: me } = useMeQuery();
  const canEdit = me?.role === "admin";
  const [save, { isLoading: saving }] = useSaveOtpMessagesMutation();
  const [values, setValues] = useState<OtpMessages>(settings.messages);
  const [showErrors, setShowErrors] = useState(false);

  const errors = {
    en: problemWith(values.en, "English"),
    bn: problemWith(values.bn, "Bangla"),
  };
  const dirty = values.en !== settings.messages.en || values.bn !== settings.messages.bn;
  const isDefault = values.en === settings.defaults.en && values.bn === settings.defaults.bn;

  const submit = async () => {
    setShowErrors(true);
    if (errors.en || errors.bn) return;
    const result = await save({ en: values.en.trim(), bn: values.bn.trim() });
    if (result.error) toast.error(getApiErrorMessage(result.error));
    else toast.success("OTP messages saved");
  };

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <StatusCard settings={settings} />

      <SectionCard
        title="Message text"
        description={`${PLACEHOLDER} is replaced by the 6-digit code. Visitors get the message in the language the site is showing.`}
      >
        <div className="flex flex-col gap-6">
          {(
            [
              ["en", "English message"],
              ["bn", "Bangla message"],
            ] as const
          ).map(([key, label]) => {
            const { parts, unicode } = smsParts(values[key]);
            return (
              <TextAreaField
                key={key}
                label={label}
                required
                rows={4}
                maxLength={MAX_LENGTH}
                disabled={!canEdit}
                value={values[key]}
                onChange={(e) => setValues((v) => ({ ...v, [key]: e.target.value }))}
                error={showErrors ? errors[key] : undefined}
                aside={
                  <span className="text-xs text-[#8e8589]">
                    {values[key].length}/{MAX_LENGTH}
                  </span>
                }
                hint={
                  <>
                    Billed as about{" "}
                    <strong className={cn(parts > 1 && "text-[#b45309]")}>{parts} SMS</strong> per
                    login.
                    {key === "en" && unicode
                      ? " It contains a character outside plain English (often a curly quote or dash), which makes each SMS hold 70 characters instead of 160."
                      : ""}
                    {key === "bn" ? " Bangla text holds 70 characters per SMS." : ""}
                  </>
                }
              />
            );
          })}

          {canEdit ? (
            <div className="flex flex-wrap items-center justify-end gap-3">
              <Button
                variant="ghost"
                disabled={isDefault || saving}
                onClick={() => setValues(settings.defaults)}
              >
                Use the built-in text
              </Button>
              <Button disabled={!dirty || saving} onClick={() => void submit()}>
                {saving ? "Saving…" : "Save messages"}
              </Button>
            </div>
          ) : (
            <p className="text-xs text-[#8e8589]">Only admins can change these messages.</p>
          )}
        </div>
      </SectionCard>
    </div>
  );
}

function StatusCard({ settings }: { settings: OtpSettings }) {
  const rows: [string, string, boolean][] = [
    [
      "Login code",
      settings.enabled
        ? "On: visitors must enter the code sent to their number."
        : "Off: visitors log in with their number alone and no SMS is sent.",
      settings.enabled,
    ],
    [
      "SMS provider",
      settings.driver === "bulksmsbd"
        ? "BulkSMSBD: real SMS are sent."
        : "Not connected: codes are only written to the server log.",
      settings.driver === "bulksmsbd",
    ],
  ];
  return (
    <SectionCard
      title="Status"
      description="Set on the server (OTP_ENABLED and the BulkSMSBD key), not from this page."
    >
      <dl className="flex flex-col gap-3">
        {rows.map(([name, text, good]) => (
          <div key={name} className="flex items-start gap-3 text-sm">
            <span
              aria-hidden
              className={cn(
                "mt-1.5 size-2 shrink-0 rounded-full",
                good ? "bg-emerald-500" : "bg-zinc-300",
              )}
            />
            <dt className="w-28 shrink-0 font-semibold text-[#21181c]">{name}</dt>
            <dd className="text-[#5d5358]">{text}</dd>
          </div>
        ))}
      </dl>
    </SectionCard>
  );
}
