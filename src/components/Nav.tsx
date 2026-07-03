import Link from 'next/link';
import { Logo } from './Logo';

const links = [
  { href: '/chat', label: 'Assistant' },
  { href: '/dashboard', label: 'Dashboard' },
  { href: '/knowledge', label: 'Knowledge Base' },
];

export function Nav() {
  return (
    <header className="sticky top-0 z-20 border-b border-ink/5 bg-white/80 backdrop-blur">
      <nav className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
        <Link href="/" aria-label="HR Copilot home" className="text-ink">
          <Logo />
        </Link>
        <div className="flex items-center gap-1 sm:gap-6">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="rounded px-2 py-1 text-xs font-medium uppercase tracking-widest text-muted transition hover:text-ink sm:text-[13px]"
            >
              {link.label}
            </Link>
          ))}
        </div>
      </nav>
    </header>
  );
}
