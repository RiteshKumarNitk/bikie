import Image from "next/image";

/** ADR-120 — the icon a listing without photos shows, from its category. */
export function bikeIcon(categorySlug?: string | null): string {
  const slug = (categorySlug ?? "").toLowerCase();
  return slug.includes("scooter") || slug.includes("electric") ? "🛵" : "🏍️";
}

/**
 * ADR-120 — a bike's picture: its photo when the server sends one (the bike's own, from before
 * ADR-120, or its model's one common photo), otherwise its category icon. Providers never upload
 * photos. Fills its (relatively positioned) parent.
 */
export function BikeImage({
  src,
  alt,
  categorySlug,
  sizes,
  priority,
  iconClassName = "text-5xl",
}: {
  src: string | null | undefined;
  alt: string;
  categorySlug?: string | null;
  sizes?: string;
  priority?: boolean;
  iconClassName?: string;
}) {
  if (src) return <Image src={src} alt={alt} fill sizes={sizes} priority={priority} className="object-cover" />;
  return (
    <div role="img" aria-label={alt} className="absolute inset-0 flex items-center justify-center bg-foreground/5">
      <span aria-hidden className={iconClassName}>
        {bikeIcon(categorySlug)}
      </span>
    </div>
  );
}
