import { useState, type CSSProperties } from "react";
import {
  GALLERY_MAIN_WIDTH,
  GALLERY_THUMB_WIDTH,
  TILE_GRID_SIZES,
  TILE_LARGE_SIZES,
  galleryDeliveryUrl,
  gallerySrcSet,
  isStudioTilePath,
  tileDeliveryUrl,
  tileSrcSet,
} from "@/lib/images/delivery";

export function TilePicture({
  src,
  title,
  priority = false,
  compact = false,
  className,
  style,
  onError,
}: {
  src: string;
  title?: string;
  priority?: boolean;
  compact?: boolean;
  className?: string;
  style?: CSSProperties;
  onError?: () => void;
}) {
  const studio = isStudioTilePath(src);
  const sizes = compact ? TILE_GRID_SIZES : TILE_LARGE_SIZES;
  if (!studio) {
    return (
      <img
        src={src}
        alt=""
        role="presentation"
        width={800}
        height={800}
        sizes={sizes}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : "low"}
        decoding="async"
        onError={onError}
        className={className}
        style={style}
        title={title}
      />
    );
  }
  return (
    <picture className="contents">
      <source type="image/avif" srcSet={tileSrcSet(src, "avif")} sizes={sizes} />
      <source type="image/webp" srcSet={tileSrcSet(src, "webp")} sizes={sizes} />
      <img
        src={tileDeliveryUrl(src, 1024, "jpeg")}
        srcSet={tileSrcSet(src, "jpeg")}
        alt=""
        role="presentation"
        width={800}
        height={800}
        sizes={sizes}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : "low"}
        decoding="async"
        onError={onError}
        className={className}
        style={style}
        title={title}
      />
    </picture>
  );
}

export function GalleryPicture({
  vehicleId,
  originalSrc,
  role,
  className,
  loading,
  onError,
  onLoad,
}: {
  vehicleId: string;
  originalSrc: string;
  role: "thumb" | "main";
  className?: string;
  loading?: "lazy" | "eager";
  onError?: () => void;
  onLoad?: (img: HTMLImageElement) => void;
}) {
  const [failed, setFailed] = useState(false);
  const width = role === "thumb" ? GALLERY_THUMB_WIDTH : GALLERY_MAIN_WIDTH;
  const widths = role === "thumb" ? [GALLERY_THUMB_WIDTH] : [GALLERY_MAIN_WIDTH];
  const sizes = role === "thumb" ? "64px" : "(min-width: 768px) 90vw, 100vw";

  if (failed || !vehicleId || !/^https?:\/\//i.test(originalSrc)) {
    return (
      <img
        src={originalSrc}
        alt=""
        loading={loading}
        className={className}
        onError={onError}
        onLoad={(e) => onLoad?.(e.currentTarget)}
      />
    );
  }

  return (
    <picture className="contents">
      <source
        type="image/avif"
        srcSet={gallerySrcSet(vehicleId, originalSrc, widths, "avif")}
        sizes={sizes}
      />
      <source
        type="image/webp"
        srcSet={gallerySrcSet(vehicleId, originalSrc, widths, "webp")}
        sizes={sizes}
      />
      <img
        src={galleryDeliveryUrl(vehicleId, originalSrc, width, "jpeg")}
        srcSet={gallerySrcSet(vehicleId, originalSrc, widths, "jpeg")}
        sizes={sizes}
        alt=""
        loading={loading}
        className={className}
        onError={() => setFailed(true)}
        onLoad={(e) => onLoad?.(e.currentTarget)}
      />
    </picture>
  );
}
