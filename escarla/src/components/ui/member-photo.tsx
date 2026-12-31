import { Lock } from "lucide-react";
import { useTranslations } from "next-intl";
import type { CSSProperties } from "react";
import { cn } from "@/lib/cn";

export type PhotoView = {
  id: string;
  veil: string;
  alt: string;
  access: "clear" | "veiled";
};

const address = (id: string, size: "s" | "m" | "l") => `/api/media/photo/${id}?size=${size}`;

/**
 * A member's photograph, or its veil. A veiled picture is never requested: what sits behind the
 * veil is a wash of colour eight pixels wide, and the server would refuse the file anyway.
 */
export function MemberPhoto({
  photo, sizes, priority = false, className, imageClassName, quiet = false,
}: {
  photo: PhotoView | null;
  sizes: string;
  priority?: boolean;
  className?: string;
  imageClassName?: string;
  /** Drops the words from the veil, for places too small to hold them. */
  quiet?: boolean;
}) {
  const t = useTranslations("app.photo");
  const veil = { "--veil-image": photo?.veil ? `url("${photo.veil}")` : "none" } as CSSProperties;

  if (!photo || photo.access !== "clear") {
    return (
      <div
        data-tone="wine"
        style={veil}
        className={cn("veil-surface relative grid place-items-center overflow-hidden text-ivory", className)}
      >
        {quiet ? (
          <span className="sr-only">{photo ? t("veiled") : t("none")}</span>
        ) : (
          <span className="grid justify-items-center gap-3 px-6 text-center type-small">
            {photo ? <Lock aria-hidden className="size-5" strokeWidth={1.25} /> : null}
            {photo ? t("veiled") : t("none")}
          </span>
        )}
      </div>
    );
  }
  return (
    <div className={cn("relative overflow-hidden bg-sunk", className)}>
      <div aria-hidden style={veil} className="absolute inset-0 bg-[image:var(--veil-image)] bg-cover bg-center" />
      {/* Private images must not pass through the shared image optimiser or its cache. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={address(photo.id, "m")}
        srcSet={`${address(photo.id, "s")} 480w, ${address(photo.id, "m")} 960w, ${address(photo.id, "l")} 1600w`}
        sizes={sizes}
        alt={photo.alt}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : undefined}
        decoding="async"
        draggable={false}
        className={cn("absolute inset-0 size-full object-cover", imageClassName)}
      />
    </div>
  );
}

export function Avatar({ photo, name, size = "md", className }: {
  photo: PhotoView | null;
  name: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const side = { sm: "size-9", md: "size-13", lg: "size-18" }[size];
  return (
    <span className={cn("relative block shrink-0 overflow-hidden rounded-full", side, className)}>
      {photo ? (
        <MemberPhoto photo={{ ...photo, alt: "" }} sizes="72px" quiet className="size-full" />
      ) : (
        <span aria-hidden className="grid size-full place-items-center bg-burgundy font-display text-[1.25em] text-ivory">
          {name.slice(0, 1).toUpperCase()}
        </span>
      )}
    </span>
  );
}
