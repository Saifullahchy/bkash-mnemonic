import { AuthButton } from "@/features/auth/components/AuthButton";
import { LanguageToggle } from "./LanguageToggle";

/**
 * Figma "Frame 1948759968" (node 480:582): 345×40 row, 17px left / 13px right.
 * The 24px gap below it is page padding (pt-6), not header padding. It scrolls
 * away with the page (not sticky). The BN / ENG language toggle sits where the
 * brand name used to be.
 */
export function Header({ minimal = false }: { minimal?: boolean }) {
  return (
    <header>
      {minimal ? (
        // Shared-link page (Figma "Top nav", 368:652): toggle only, centred, 12px top.
        <div className="flex items-center justify-center px-[15px] pt-3 md:mx-auto md:max-w-(--page-width) md:px-6">
          <LanguageToggle />
        </div>
      ) : (
        <div className="box-content flex h-10 items-center justify-between pt-[15px] pr-[13px] pl-[17px] md:mx-auto md:box-border md:h-[55px] md:max-w-(--page-width) md:px-6">
          <LanguageToggle />
          <AuthButton />
        </div>
      )}
    </header>
  );
}
