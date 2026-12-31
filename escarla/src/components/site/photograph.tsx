import Image, { type ImageProps } from "next/image";
import artwork from "./artwork.json";

export type ArtworkName = keyof typeof artwork;
export const veilOf = (name: ArtworkName) => artwork[name].blur;

/** The site's own photography. Members' pictures never come through here. */
export function Photograph({ name, alt, ...props }: Omit<ImageProps, "src" | "width" | "height"> & { name: ArtworkName }) {
  const { width, height, blur } = artwork[name];
  const dimensions = props.fill ? {} : { width, height };
  return <Image src={`/images/${name}.webp`} alt={alt} {...dimensions} placeholder="blur" blurDataURL={blur} quality={82} {...props} />;
}
