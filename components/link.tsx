import NextLink from 'next/link';
import type {ComponentProps} from 'react';

export default function Link(props: ComponentProps<typeof NextLink>) {
  // The operations menu exposes dozens of routes at once. Fetch each route on demand.
  return <NextLink prefetch={false} {...props}/>;
}
