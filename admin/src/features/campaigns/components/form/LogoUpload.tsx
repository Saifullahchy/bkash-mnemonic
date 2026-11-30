"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { checkImage, MEDIA_RULES } from "../../lib/imageCheck";
import { MerchantTile } from "../MerchantTile";

/**
 * Merchant logo picker beside the merchant fields: a 48px tile (logo or initial) and an
 * Upload/Replace button. The file is checked here and uploaded when the campaign is saved.
 */
export function LogoUpload({
  id,
  merchantName,
  previewUrl,
  pending,
  disabled,
  onSelect,
}: {
  id: string;
  merchantName: string;
  previewUrl: string | null;
  pending: boolean;
  disabled?: boolean;
  onSelect: (file: File) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);

  const accept = async (file: File | undefined) => {
    if (!file) return;
    const problem = await checkImage(file, "logo");
    setError(problem);
    if (!problem) onSelect(file);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex h-12 items-center gap-3">
        <MerchantTile
          name={merchantName || "?"}
          logoUrl={previewUrl}
          className="size-12 border border-[#eae3e6]"
        />
        <Button
          type="button"
          variant="outline"
          disabled={disabled}
          onClick={() => inputRef.current?.click()}
        >
          {previewUrl ? "Replace logo" : "Upload logo"}
        </Button>
        {pending && (
          <span className="bg-brand-500 rounded-full px-2 py-0.5 text-[10px] font-semibold text-white">
            Uploads on save
          </span>
        )}
        <input
          ref={inputRef}
          id={id}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          disabled={disabled}
          onChange={(e) => {
            void accept(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
      {error ? (
        <p role="alert" className="text-xs leading-[normal] text-red-600">
          {error}
        </p>
      ) : (
        <p className="text-xs leading-[normal] text-[#8e8589]">{MEDIA_RULES.logo.hint}</p>
      )}
    </div>
  );
}
