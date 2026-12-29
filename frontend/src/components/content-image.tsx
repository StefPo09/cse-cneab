import Image, { type ImageProps } from "next/image";

import { isOptimizableImage } from "@/lib/image-sources";

/** For image addresses typed in by staff, which may point anywhere. */
export function ContentImage({
  src,
  alt,
  ...props
}: Omit<ImageProps, "src" | "unoptimized"> & { src: string }) {
  return <Image {...props} src={src} alt={alt} unoptimized={!isOptimizableImage(src)} />;
}
