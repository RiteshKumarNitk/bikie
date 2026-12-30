"use client";

import { useState } from "react";
import Image from "next/image";
import { BikeImage } from "@/components/shared/BikeImage";

/** ADR-120 — a bike with no photos (every new listing) shows its category icon instead. */
export function BikeGallery({ images, alt, categorySlug }: { images: string[]; alt: string; categorySlug?: string }) {
  const [active, setActive] = useState(0);
  const gallery = images.filter(Boolean);

  return (
    <div>
      <div className="relative aspect-[16/9] overflow-hidden rounded-3xl">
        <BikeImage src={gallery[active]} alt={alt} categorySlug={categorySlug} priority sizes="100vw" iconClassName="text-8xl" />
      </div>
      {gallery.length > 1 && (
        <div className="mt-3 grid grid-cols-4 gap-3 sm:grid-cols-6">
          {gallery.map((src, index) => (
            <button
              key={src + index}
              type="button"
              onClick={() => setActive(index)}
              className={`relative aspect-square overflow-hidden rounded-xl border-2 ${
                active === index ? "border-accent" : "border-transparent"
              }`}
            >
              <Image src={src} alt={`${alt} ${index + 1}`} fill className="object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
