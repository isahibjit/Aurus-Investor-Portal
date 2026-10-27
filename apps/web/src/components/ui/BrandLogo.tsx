import { useEffect, useState } from 'react';
import { useTheme } from '../../contexts/ThemeContext';
import { cn } from '../../lib/utils';

interface BrandLogoProps {
  className?: string;
  alt?: string;
}

export function BrandLogo({ className = 'h-8 w-auto', alt = 'Aurus Logo' }: BrandLogoProps) {
  const { theme } = useTheme();
  const [isSystemDark, setIsSystemDark] = useState(false);

  useEffect(() => {
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    setIsSystemDark(query.matches);

    const onChange = (event: MediaQueryListEvent) => setIsSystemDark(event.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  const isDark = theme === 'dark' || (theme === 'system' && isSystemDark);
  const src = isDark ? '/Dark_Logo.png' : '/Logo.png';

  return (
    <img
      src={src}
      alt={alt}
      className={cn(className, 'object-contain')}
    />
  );
}
