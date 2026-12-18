import React from 'react';
export default function Link({ href, children, prefetch: _, ...props }: any) {
  return <a {...props} href={typeof href === 'string' ? href : '/'} onClick={(event) => { event.preventDefault(); props.onClick?.(event); window.dispatchEvent(new CustomEvent('launcher-open', { detail: href })); }}>{children}</a>;
}
