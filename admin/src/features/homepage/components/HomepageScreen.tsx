"use client";

/* eslint-disable @next/next/no-img-element -- uploaded images come from the API/CDN host */
import { ArrowDown, ArrowUp, Trash2, X } from "lucide-react";
import { useRef, useState, type DragEvent } from "react";
import { PageHeader } from "@/components/layout/PageHeader";
import { SectionCard } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { MaskIcon } from "@/components/ui/MaskIcon";
import { Spinner } from "@/components/ui/Spinner";
import { useToast } from "@/components/ui/Toast";
import { Toggle } from "@/components/ui/Toggle";
import { canManage, useMeQuery } from "@/features/auth/api/authApi";
import { getApiErrorMessage } from "@/lib/api/errors";
import { cn } from "@/lib/cn";
import {
  useAddHeroImageMutation,
  useGetHomepageQuery,
  useRemoveHeroImageBanglaMutation,
  useRemoveHeroImageMutation,
  useSetHeroImageBanglaMutation,
  useUpdateHomepageMutation,
  type Homepage,
} from "../api/homepageApi";

const MAX_IMAGES = 10;
const TYPES = ["image/png", "image/jpeg", "image/webp"];

/** Same rules as the API (HERO_IMAGE_RULES), checked here for instant feedback. */
async function checkBanner(file: File): Promise<string | null> {
  if (!TYPES.includes(file.type)) return "Banner image must be PNG, JPG or WebP";
  if (file.size > 3 * 1024 * 1024) return "Banner image must be under 3MB";
  try {
    const bitmap = await createImageBitmap(file);
    const { width, height } = bitmap;
    bitmap.close();
    if (width < 600 || height < 150) return "Banner image must be at least 600 × 150 px";
    const ratio = width / height;
    if (ratio < 1 || ratio > 4.5)
      return `This image is ${width} × ${height} px. Use a wide image, like 1200 × 400 px.`;
  } catch {
    return "This file isn't a readable image";
  }
  return null;
}

/**
 * Admin "Homepage": the banner images at the top of the offer site (they replace the
 * built-in "Share Offers, Win Prizes" card; two or more become a slideshow), each
 * with an optional Bangla version for the site's Bangla mode, and the
 * "people sharing today" count. Changes are saved as soon as they're made.
 */
export function HomepageScreen() {
  const toast = useToast();
  const { data: me } = useMeQuery();
  const canEdit = canManage(me?.role);
  const { data, isLoading, isError, refetch } = useGetHomepageQuery();
  const [addImage] = useAddHeroImageMutation();
  const [removeImage, { isLoading: removing }] = useRemoveHeroImageMutation();
  const [updateHomepage] = useUpdateHomepageMutation();
  const [setBangla] = useSetHeroImageBanglaMutation();
  const [removeBangla] = useRemoveHeroImageBanglaMutation();
  /** Banner whose Bangla version is being uploaded or removed. */
  const [banglaBusyId, setBanglaBusyId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(0);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const images = data?.heroImages ?? [];

  const upload = async (files: File[]) => {
    const room = MAX_IMAGES - images.length;
    if (files.length > room) toast.error(`Up to ${MAX_IMAGES} banner images.`);
    for (const file of files.slice(0, Math.max(0, room))) {
      const problem = await checkBanner(file);
      if (problem) {
        toast.error(`${file.name}: ${problem}`);
        continue;
      }
      setUploading((n) => n + 1);
      const result = await addImage(file);
      setUploading((n) => n - 1);
      if (result.error) toast.error(getApiErrorMessage(result.error));
    }
  };

  const save = async (body: Parameters<typeof updateHomepage>[0], message: string) => {
    const result = await updateHomepage(body);
    if (result.error) toast.error(getApiErrorMessage(result.error));
    else toast.success(message);
  };

  const move = (index: number, step: -1 | 1) => {
    const ids = images.map((i) => i.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(index + step, 0, moved!);
    void save({ imageIds: ids }, "Order saved");
  };

  const uploadBangla = async (id: string, file: File) => {
    const problem = await checkBanner(file);
    if (problem) return toast.error(`${file.name}: ${problem}`);
    setBanglaBusyId(id);
    const result = await setBangla({ id, file });
    setBanglaBusyId(null);
    if (result.error) toast.error(getApiErrorMessage(result.error));
    else toast.success("Bangla banner saved");
  };

  const clearBangla = async (id: string) => {
    setBanglaBusyId(id);
    const result = await removeBangla(id);
    setBanglaBusyId(null);
    if (result.error) toast.error(getApiErrorMessage(result.error));
    else toast.success("Bangla banner removed");
  };

  const remove = async () => {
    if (!confirmId) return;
    const result = await removeImage(confirmId);
    setConfirmId(null);
    if (result.error) toast.error(getApiErrorMessage(result.error));
    else toast.success("Banner removed");
  };

  return (
    <>
      <PageHeader
        title="Homepage"
        description="The top of the offer site. Changes go live as soon as you make them."
      />

      {isLoading ? (
        <div className="grid place-items-center py-20">
          <Spinner />
        </div>
      ) : isError || !data ? (
        <SectionCard title="Couldn't load the homepage settings">
          <button type="button" onClick={() => void refetch()} className="text-brand-500 text-sm">
            Try again
          </button>
        </SectionCard>
      ) : (
        <div className="grid max-w-4xl gap-6">
          <SectionCard
            title="Top banner"
            description={bannerDescription(images.length)}
            aside={
              <span className="text-subtle text-xs font-medium">
                {images.length}/{MAX_IMAGES}
              </span>
            }
          >
            <div className="flex flex-col gap-4">
              {images.map((image, i) => (
                <BannerRow
                  key={image.id}
                  image={image}
                  position={i + 1}
                  canEdit={canEdit}
                  isFirst={i === 0}
                  isLast={i === images.length - 1}
                  onMove={(step) => move(i, step)}
                  onRemove={() => setConfirmId(image.id)}
                  banglaBusy={banglaBusyId === image.id}
                  onBanglaFile={(file) => void uploadBangla(image.id, file)}
                  onBanglaRemove={() => void clearBangla(image.id)}
                />
              ))}
              {canEdit && images.length < MAX_IMAGES && (
                <AddBanner busy={uploading > 0} onFiles={(files) => void upload(files)} />
              )}
            </div>
          </SectionCard>

          <SectionCard
            title="People sharing today"
            description="The live “🔥 4 people sharing today” count under the top banner."
          >
            <div className="flex items-center justify-between gap-6">
              <div className="flex flex-col gap-0.5 leading-[normal]">
                <p className="text-ink text-sm font-semibold">Show the count</p>
                <p className="text-subtle text-xs">
                  Turn off to hide it. The number itself updates automatically.
                </p>
              </div>
              <Toggle
                checked={data.showPeopleSharing}
                disabled={!canEdit}
                label="Show people sharing today"
                onChange={(value) =>
                  void save(
                    { showPeopleSharing: value },
                    value ? "People count shown" : "People count hidden",
                  )
                }
              />
            </div>
          </SectionCard>
        </div>
      )}

      <ConfirmDialog
        open={confirmId !== null}
        title="Remove this banner?"
        description="It disappears from the offer site straight away, together with its Bangla version."
        confirmLabel="Remove"
        destructive
        busy={removing}
        onConfirm={() => void remove()}
        onCancel={() => setConfirmId(null)}
      />
    </>
  );
}

function bannerDescription(count: number): string {
  if (count === 0)
    return "No images yet: the site shows the built-in “Share Offers, Win Prizes” card. Add one to replace it.";
  if (count === 1)
    return "One image: shown on its own, no slideshow. Add more to make a slideshow.";
  return `${count} images: shown as a slideshow in this order, with dots to switch.`;
}

function BannerRow({
  image,
  position,
  canEdit,
  isFirst,
  isLast,
  onMove,
  onRemove,
  banglaBusy,
  onBanglaFile,
  onBanglaRemove,
}: {
  image: Homepage["heroImages"][number];
  position: number;
  canEdit: boolean;
  isFirst: boolean;
  isLast: boolean;
  onMove: (step: -1 | 1) => void;
  onRemove: () => void;
  banglaBusy: boolean;
  onBanglaFile: (file: File) => void;
  onBanglaRemove: () => void;
}) {
  const banglaInput = useRef<HTMLInputElement>(null);
  const iconButton =
    "border-line grid size-8 place-items-center rounded-lg border bg-white hover:bg-canvas disabled:opacity-40";
  const textButton = "text-[13px] font-semibold text-[#e2136e] hover:underline disabled:opacity-50";
  return (
    <div className="border-line flex flex-col gap-3 rounded-2xl border p-3">
      <div className="flex items-center gap-4">
        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[#fce7f0] text-xs font-bold text-[#e2136e]">
          {position}
        </span>
        <img
          src={image.url}
          alt={`Banner ${position}`}
          className="h-20 max-w-[60%] min-w-0 flex-1 rounded-xl object-cover"
          style={{ aspectRatio: `${image.width} / ${image.height}` }}
        />
        <span className="text-subtle hidden text-xs sm:block">
          {image.width} × {image.height}
        </span>
        {canEdit && (
          <div className="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              className={iconButton}
              disabled={isFirst}
              onClick={() => onMove(-1)}
              aria-label={`Move banner ${position} up`}
            >
              <ArrowUp className="size-4" />
            </button>
            <button
              type="button"
              className={iconButton}
              disabled={isLast}
              onClick={() => onMove(1)}
              aria-label={`Move banner ${position} down`}
            >
              <ArrowDown className="size-4" />
            </button>
            <button
              type="button"
              className={cn(iconButton, "text-red-600")}
              onClick={onRemove}
              aria-label={`Remove banner ${position}`}
            >
              <Trash2 className="size-4" />
            </button>
          </div>
        )}
      </div>

      {/* Optional Bangla version of this banner, shown in its place in Bangla mode. */}
      {(canEdit || image.bn) && (
        <div className="border-line flex items-center gap-3 border-t pt-3 pl-11 leading-[normal]">
          {image.bn && (
            <img
              src={image.bn.url}
              alt={`Bangla version of banner ${position}`}
              className="h-12 max-w-[40%] min-w-0 rounded-lg object-cover"
              style={{ aspectRatio: `${image.bn.width} / ${image.bn.height}` }}
            />
          )}
          <div className="flex min-w-0 flex-col gap-0.5">
            <p className="text-ink text-[13px] font-semibold">
              Bangla version <span className="text-subtle font-medium">· optional</span>
            </p>
            <p className="text-subtle text-xs">
              {image.bn
                ? `${image.bn.width} × ${image.bn.height} · shown when the site is in বাংলা`
                : "None: this banner is also shown when the site is in বাংলা."}
            </p>
          </div>
          {canEdit && (
            <div className="ml-auto flex shrink-0 items-center gap-3">
              {banglaBusy && <Spinner />}
              <button
                type="button"
                className={textButton}
                disabled={banglaBusy}
                onClick={() => banglaInput.current?.click()}
                aria-label={`${image.bn ? "Replace" : "Add"} the Bangla version of banner ${position}`}
              >
                {image.bn ? "Replace" : "Add Bangla image"}
              </button>
              {image.bn && (
                <button
                  type="button"
                  className={cn(iconButton, "text-red-600")}
                  disabled={banglaBusy}
                  onClick={onBanglaRemove}
                  aria-label={`Remove the Bangla version of banner ${position}`}
                >
                  <X className="size-4" />
                </button>
              )}
              <input
                ref={banglaInput}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onBanglaFile(file);
                  e.target.value = "";
                }}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function AddBanner({ busy, onFiles }: { busy: boolean; onFiles: (files: File[]) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    onFiles([...event.dataTransfer.files]);
  };
  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      className={cn(
        "flex h-[132px] items-center justify-center rounded-[14px] border border-dashed border-[#e2136e] transition-colors",
        dragging ? "bg-[#fce7f0]" : "bg-[#f7f5f6]",
      )}
    >
      <button
        type="button"
        disabled={busy}
        onClick={() => inputRef.current?.click()}
        className="flex size-full flex-col items-center justify-center gap-2 px-4 leading-[normal]"
      >
        <span className="grid size-9 place-items-center rounded-full bg-[#fce7f0] text-[#e2136e]">
          {busy ? <Spinner /> : <MaskIcon src="/images/icons/upload.svg" size={18} />}
        </span>
        <span className="flex gap-1 text-[13px]">
          <span className="font-semibold text-[#e2136e]">
            {busy ? "Uploading…" : "Click to add banner images"}
          </span>
          {!busy && <span className="text-muted">or drag &amp; drop</span>}
        </span>
        <span className="text-subtle text-xs">
          Wide image, like 1200 × 400 px · PNG, JPG or WebP · up to 3MB
        </span>
      </button>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        onChange={(e) => {
          onFiles([...(e.target.files ?? [])]);
          e.target.value = "";
        }}
      />
    </div>
  );
}
