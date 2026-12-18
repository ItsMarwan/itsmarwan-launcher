import React from 'react';
export type ImageProps = any;
export type ImageLoaderProps = { src: string; width: number; quality?: number };
export default function Image({ src, alt = '', fill, loader, priority, quality, placeholder, blurDataURL, unoptimized, ...props }: any) {
  const image = typeof src === 'string' ? src : src?.src;
  const bundled = image?.startsWith('/assets/') || image?.startsWith('/@fs/');
  return <img {...props} src={image?.startsWith('/') && !bundled ? `https://store.itsmarwan.xyz${image}` : image} alt={alt} style={{ ...(fill ? { position: 'absolute', inset: 0, width: '100%', height: '100%' } : {}), ...props.style }} />;
}
