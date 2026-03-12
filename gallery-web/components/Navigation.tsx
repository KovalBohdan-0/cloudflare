'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

export default function Navigation() {
  const pathname = usePathname();

  return (
    <nav>
      <Link href="/" style={{ fontWeight: 700, color: '#f97316', marginRight: 'auto' }}>
        Edge Gallery
      </Link>
      <NavLink href="/"        current={pathname}>Home</NavLink>
      <NavLink href="/upload"  current={pathname}>Upload</NavLink>
    </nav>
  );
}

function NavLink({
  href,
  current,
  children,
}: {
  href: string;
  current: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      style={{
        color: current === href ? '#f97316' : '#ededed',
        textDecoration: 'none',
        fontWeight: 500,
      }}
    >
      {children}
    </Link>
  );
}
