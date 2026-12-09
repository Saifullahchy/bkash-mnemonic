"use client";

import { useId } from "react";
import { Controller, useFormContext, useWatch } from "react-hook-form";
import { SectionCard } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { Input, Select, Textarea } from "@/components/ui/Input";
import { MaskIcon } from "@/components/ui/MaskIcon";
import { Toggle } from "@/components/ui/Toggle";
import { cn } from "@/lib/cn";
import { env } from "@/lib/env";
import { RichTextEditor } from "@/features/terms/components/RichTextEditor";
import {
  autoValidityDisplay,
  autoValidityLabelBn,
  DEFAULT_PRIZE_HEADLINE,
  DEFAULT_PRIZE_HEADLINE_BN,
  type CampaignFormValues,
} from "../../lib/campaignForm";
import { merchantNameKey, type Merchant } from "../../types";
import { LogoUpload } from "./LogoUpload";
import { SavedPicker } from "./SavedPicker";

const useForm = () => useFormContext<CampaignFormValues>();

/** Figma field rows: 16px between columns, 20px between rows. */
const fieldGrid = "grid gap-x-4 gap-y-5";

export interface MerchantLogo {
  previewUrl: string | null;
  pending: boolean;
  onSelect: (file: File) => void;
}

export function BasicInfoSection({
  merchants,
  categories,
  logo,
  disabled,
}: {
  merchants: Merchant[];
  categories: string[];
  logo: MerchantLogo;
  disabled?: boolean;
}) {
  const {
    register,
    control,
    setValue,
    formState: { errors },
  } = useForm();
  const id = useId();
  const merchantName = useWatch({ control, name: "merchantName" }) ?? "";
  const saved = merchants.find((m) => merchantNameKey(m.name) === merchantNameKey(merchantName));
  const sharedNote = saved ? `Shared by every ${saved.name} campaign.` : undefined;

  const applyMerchant = (m: Merchant) =>
    setValue("merchantCategory", m.category, { shouldDirty: true, shouldValidate: true });

  return (
    <SectionCard title="Basic information" description="Shown on the offer card in the mobile app.">
      <div className={cn(fieldGrid, "sm:grid-cols-2")}>
        <Field label="Campaign name" required htmlFor={`${id}-name`} error={errors.name?.message}>
          <Input
            id={`${id}-name`}
            placeholder="Foodi Food Fest"
            aria-invalid={Boolean(errors.name)}
            {...register("name")}
          />
        </Field>
        <Field
          label="Merchant name"
          required
          htmlFor={`${id}-merchant`}
          error={errors.merchantName?.message}
          hint={
            merchantName.trim() && !saved
              ? "New merchant: saved for reuse with this campaign."
              : "Pick a saved merchant or type a new one."
          }
        >
          <Controller
            control={control}
            name="merchantName"
            render={({ field }) => (
              <SavedPicker
                ref={field.ref}
                id={`${id}-merchant`}
                value={field.value}
                options={merchants.map((m) => ({ ...m, detail: m.category }))}
                noun="merchant"
                placeholder="Search or add a merchant"
                withTile
                invalid={Boolean(errors.merchantName)}
                disabled={disabled}
                onBlur={field.onBlur}
                onChange={(name) => {
                  field.onChange(name);
                  const match = merchants.find(
                    (m) => merchantNameKey(m.name) === merchantNameKey(name),
                  );
                  if (match) applyMerchant(match);
                }}
                onPick={(option) => {
                  field.onChange(option.name);
                  const m = merchants.find((x) => x.id === option.id);
                  if (m) applyMerchant(m);
                }}
              />
            )}
          />
        </Field>
        <Field
          label="Category"
          htmlFor={`${id}-category`}
          error={errors.merchantCategory?.message}
          hint={sharedNote ?? "Pick a saved category or type a new one."}
        >
          <Controller
            control={control}
            name="merchantCategory"
            render={({ field }) => (
              <SavedPicker
                ref={field.ref}
                id={`${id}-category`}
                value={field.value}
                options={categories.map((c) => ({ id: c, name: c }))}
                noun="category"
                placeholder="Search or add a category"
                invalid={Boolean(errors.merchantCategory)}
                disabled={disabled}
                onBlur={field.onBlur}
                onChange={field.onChange}
                onPick={(option) => field.onChange(option.name)}
              />
            )}
          />
        </Field>
        <Field label="Merchant logo" htmlFor={`${id}-logo`}>
          <LogoUpload
            id={`${id}-logo`}
            merchantName={merchantName}
            previewUrl={logo.previewUrl}
            pending={logo.pending}
            disabled={disabled}
            onSelect={logo.onSelect}
          />
        </Field>
        <Field
          label="Offer title"
          required
          htmlFor={`${id}-title`}
          error={errors.offerTitle?.message}
          className="sm:col-span-2"
        >
          <Input
            id={`${id}-title`}
            placeholder="Offer on Favorite Food Orders!"
            aria-invalid={Boolean(errors.offerTitle)}
            {...register("offerTitle")}
          />
        </Field>
        <Field
          label="Offer description"
          htmlFor={`${id}-desc`}
          hint="Up to 3 lines are shown on the offer card."
          error={errors.description?.message}
          className="sm:col-span-2"
        >
          <Textarea
            id={`${id}-desc`}
            rows={3}
            placeholder="Get BDT 100 discount on a BDT 399 order…"
            {...register("description")}
          />
        </Field>
        <Field
          label="Offer finder link"
          htmlFor={`${id}-offer-finder`}
          hint={`Opened by "Click to see the offer details" on the shared link. Leave empty to hide it.`}
          error={errors.offerFinderUrl?.message}
          className="sm:col-span-2"
        >
          <Input
            id={`${id}-offer-finder`}
            type="url"
            inputMode="url"
            placeholder="https://offer-finder.com/…"
            aria-invalid={Boolean(errors.offerFinderUrl)}
            {...register("offerFinderUrl")}
          />
        </Field>
      </div>
    </SectionCard>
  );
}

export function RewardSection() {
  const {
    register,
    control,
    formState: { errors },
  } = useForm();
  const id = useId();
  return (
    <SectionCard title="Reward & winners" description="Who wins and how the leaderboard is ranked.">
      <div className={cn(fieldGrid, "sm:grid-cols-2")}>
        <Field
          label="Reward title"
          required
          htmlFor={`${id}-reward`}
          error={errors.rewardTitle?.message}
        >
          <Input
            id={`${id}-reward`}
            placeholder="Win an iPhone 17 Pro"
            aria-invalid={Boolean(errors.rewardTitle)}
            {...register("rewardTitle")}
          />
        </Field>
        <Field
          label="Prize headline"
          htmlFor={`${id}-headline`}
          hint="Shown above the reward title on the shared-link page."
          error={errors.prizeHeadline?.message}
        >
          <Input
            id={`${id}-headline`}
            placeholder={DEFAULT_PRIZE_HEADLINE}
            aria-invalid={Boolean(errors.prizeHeadline)}
            {...register("prizeHeadline")}
          />
        </Field>
        <Field label="Winner selection" htmlFor={`${id}-selection`}>
          <Select id={`${id}-selection`} defaultValue="top_sharer">
            <option value="top_sharer">Top sharer (Rank #1)</option>
          </Select>
        </Field>
        <Field
          label="Number of winners"
          htmlFor={`${id}-winners`}
          error={errors.numberOfWinners?.message}
        >
          <Input
            id={`${id}-winners`}
            type="number"
            min={1}
            max={100}
            {...register("numberOfWinners", { valueAsNumber: true })}
          />
        </Field>
        <Field label="Ranking basis" htmlFor={`${id}-basis`}>
          <Controller
            control={control}
            name="rankingBasis"
            render={({ field }) => (
              <Select
                id={`${id}-basis`}
                name={field.name}
                value={field.value}
                onChange={(e) => field.onChange(e.target.value)}
                onBlur={field.onBlur}
              >
                <option value="opens">Total link opens</option>
                <option value="shares">Total link shares</option>
              </Select>
            )}
          />
        </Field>
      </div>
    </SectionCard>
  );
}

export function ScheduleSection() {
  const {
    register,
    control,
    formState: { errors },
  } = useForm();
  const endDate = useWatch({ control, name: "endDate" });
  const id = useId();
  const calendar = <MaskIcon src="/images/icons/calendar.svg" size={18} />;
  return (
    <SectionCard title="Schedule" description="Set when the campaign goes live and ends.">
      <div className={cn(fieldGrid, "sm:grid-cols-3")}>
        <Field
          label="Start date"
          required
          htmlFor={`${id}-start`}
          error={errors.startDate?.message}
        >
          <Input
            id={`${id}-start`}
            type="date"
            leading={calendar}
            aria-invalid={Boolean(errors.startDate)}
            {...register("startDate")}
          />
        </Field>
        <Field label="End date" required htmlFor={`${id}-end`} error={errors.endDate?.message}>
          <Input
            id={`${id}-end`}
            type="date"
            leading={calendar}
            aria-invalid={Boolean(errors.endDate)}
            {...register("endDate")}
          />
        </Field>
        <Field label="Validity label" htmlFor={`${id}-label`} error={errors.validityLabel?.message}>
          <Input
            id={`${id}-label`}
            placeholder={autoValidityDisplay(endDate) || "Runs until 30 November 2026"}
            {...register("validityLabel")}
          />
        </Field>
      </div>
    </SectionCard>
  );
}

function SettingRow({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    // Figma "Setting / …": 14px semibold title, 12px grey note, rule 16px below.
    <div className="border-line flex items-center justify-between gap-6 border-b pb-4">
      <div className="flex flex-col gap-0.5 leading-[normal]">
        <p className="text-ink text-sm font-semibold">{title}</p>
        <p className="text-subtle text-xs">{description}</p>
      </div>
      {children}
    </div>
  );
}

/**
 * Figma "Section / Sharing settings". The anti-abuse limits (links per device,
 * opens per network/hour, opens per 10 min) aren't in the design, so they have no
 * fields: new campaigns get the API defaults and edits keep the saved values.
 */
export function SharingSection() {
  const { control } = useForm();
  const id = useId();
  const site = env.NEXT_PUBLIC_SITE_URL.replace(/^https?:\/\//, "");
  const toggles = [
    {
      name: "requirePhone",
      title: "Require phone verification",
      description: "Users enter only their mobile number to get a link — no OTP.",
    },
    {
      name: "showOnHome",
      title: "Show on home page",
      description: "Display this campaign in the live offers list.",
    },
    {
      name: "countLinkOpens",
      title: "Count link opens",
      description: "Include friends opening the link in leaderboard ranking.",
    },
  ] as const;

  return (
    <SectionCard
      title="Sharing settings"
      description="Control how people join and share this campaign."
    >
      <div className="flex flex-col gap-5">
        {toggles.map((t) => (
          <SettingRow key={t.name} title={t.title} description={t.description}>
            <Controller
              control={control}
              name={t.name}
              render={({ field }) => (
                <Toggle checked={field.value} onChange={field.onChange} label={t.title} />
              )}
            />
          </SettingRow>
        ))}

        <Field
          label="Share link format"
          htmlFor={`${id}-format`}
          hint="Each participant gets a unique personal link."
        >
          <Input
            id={`${id}-format`}
            readOnly
            value={`${site}/s/{code}`}
            leading={<MaskIcon src="/images/icons/link.svg" size={18} />}
          />
        </Field>
      </div>
    </SectionCard>
  );
}

/**
 * This campaign's own Terms & Conditions, shown from its offer card, details popup and
 * login. Left empty, the site-wide terms (Terms & Conditions page) are shown instead.
 */
export function CampaignTermsSection({
  resetKey,
  disabled,
}: {
  /** Changes when a different campaign is loaded, to reset the editor. */
  resetKey: string;
  disabled?: boolean;
}) {
  const { control } = useForm();
  return (
    <SectionCard
      title="Terms & conditions"
      description="Only for this campaign. Leave empty to show the site-wide terms."
    >
      <Controller
        control={control}
        name="termsHtml"
        render={({ field, fieldState }) => (
          <div className="flex flex-col gap-2">
            <RichTextEditor
              label="Campaign terms and conditions"
              resetKey={resetKey}
              value={field.value}
              disabled={disabled}
              onChange={(html, stats) => field.onChange(stats.characters ? html : "")}
            />
            {fieldState.error?.message && (
              <p role="alert" className="text-xs text-red-600">
                {fieldState.error.message}
              </p>
            )}
          </div>
        )}
      />
    </SectionCard>
  );
}

/**
 * Optional Bangla versions of the texts above, shown when a visitor switches the
 * offer site to Bangla. Anything left empty shows the default text there too.
 */
export function BanglaSection({
  resetKey,
  disabled,
}: {
  /** Changes when a different campaign is loaded, to reset the editor. */
  resetKey: string;
  disabled?: boolean;
}) {
  const {
    register,
    control,
    formState: { errors },
  } = useForm();
  const id = useId();
  const [name, offerTitle, rewardTitle, endDate, validityLabel] = useWatch({
    control,
    name: ["name", "offerTitle", "rewardTitle", "endDate", "validityLabel"],
  });
  // Without a Bangla label, only an automatic "Runs until …" is translated.
  const labelFallback = validityLabel?.trim() || autoValidityLabelBn(endDate);

  return (
    <SectionCard
      title="Bangla version"
      description="Shown when a visitor switches the offer site to বাংলা. Leave any field empty to show the text above instead."
      aside={<OptionalBadge />}
    >
      <div className={cn(fieldGrid, "sm:grid-cols-2")}>
        <Field label="Campaign name (Bangla)" htmlFor={`${id}-name`} error={errors.bnName?.message}>
          <Input
            id={`${id}-name`}
            lang="bn"
            placeholder={name?.trim() || "ফুডি ফুড ফেস্ট"}
            aria-invalid={Boolean(errors.bnName)}
            {...register("bnName")}
          />
        </Field>
        <Field
          label="Offer title (Bangla)"
          htmlFor={`${id}-title`}
          error={errors.bnOfferTitle?.message}
        >
          <Input
            id={`${id}-title`}
            lang="bn"
            placeholder={offerTitle?.trim() || "পছন্দের খাবারের অর্ডারে অফার!"}
            aria-invalid={Boolean(errors.bnOfferTitle)}
            {...register("bnOfferTitle")}
          />
        </Field>
        <Field
          label="Offer description (Bangla)"
          htmlFor={`${id}-desc`}
          error={errors.bnDescription?.message}
          className="sm:col-span-2"
        >
          <Textarea
            id={`${id}-desc`}
            lang="bn"
            rows={3}
            placeholder="৩৯৯ টাকার অর্ডারে ১০০ টাকা ছাড়…"
            {...register("bnDescription")}
          />
        </Field>
        <Field
          label="Reward title (Bangla)"
          htmlFor={`${id}-reward`}
          error={errors.bnRewardTitle?.message}
        >
          <Input
            id={`${id}-reward`}
            lang="bn"
            placeholder={rewardTitle?.trim() || "আইফোন ১৭ প্রো"}
            aria-invalid={Boolean(errors.bnRewardTitle)}
            {...register("bnRewardTitle")}
          />
        </Field>
        <Field
          label="Prize headline (Bangla)"
          htmlFor={`${id}-headline`}
          hint={`Empty: your headline above, or "${DEFAULT_PRIZE_HEADLINE_BN}" if that is empty too.`}
          error={errors.bnPrizeHeadline?.message}
        >
          <Input
            id={`${id}-headline`}
            lang="bn"
            placeholder={DEFAULT_PRIZE_HEADLINE_BN}
            aria-invalid={Boolean(errors.bnPrizeHeadline)}
            {...register("bnPrizeHeadline")}
          />
        </Field>
        <Field
          label="Validity label (Bangla)"
          htmlFor={`${id}-label`}
          hint="Empty: the automatic label is shown in Bangla; a label you wrote yourself is shown as written."
          error={errors.bnValidityLabel?.message}
          className="sm:col-span-2"
        >
          <Input
            id={`${id}-label`}
            lang="bn"
            placeholder={labelFallback || "চলবে ৩০ নভেম্বর ২০২৬ পর্যন্ত"}
            aria-invalid={Boolean(errors.bnValidityLabel)}
            {...register("bnValidityLabel")}
          />
        </Field>
        <div className="flex flex-col gap-2 sm:col-span-2">
          <p className="text-[13px] leading-[normal] font-semibold text-[#21181c]">
            Terms &amp; conditions (Bangla)
          </p>
          <Controller
            control={control}
            name="bnTermsHtml"
            render={({ field, fieldState }) => (
              <>
                <RichTextEditor
                  label="Campaign terms and conditions in Bangla"
                  resetKey={resetKey}
                  value={field.value}
                  disabled={disabled}
                  onChange={(html, stats) => field.onChange(stats.characters ? html : "")}
                />
                {fieldState.error?.message ? (
                  <p role="alert" className="text-xs text-red-600">
                    {fieldState.error.message}
                  </p>
                ) : (
                  <p className="text-xs leading-[normal] text-[#8e8589]">
                    Empty: this campaign&apos;s terms above, or the site-wide terms.
                  </p>
                )}
              </>
            )}
          />
        </div>
      </div>
    </SectionCard>
  );
}

/** Marks a whole section as optional. */
export function OptionalBadge() {
  return (
    <span className="text-subtle bg-canvas shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold">
      Optional
    </span>
  );
}
