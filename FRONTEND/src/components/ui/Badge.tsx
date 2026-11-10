import type { ReactNode } from 'react';
import { CATEGORIES } from '../../domain/categories';
import type { CreditCategory } from '../../domain/types';

export function Badge({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <span className={`rounded-md px-2 py-0.5 text-xs ${className}`}>{children}</span>;
}

export function CategoryBadge({ category }: { category: CreditCategory }) {
  return <Badge className={CATEGORIES[category].badge}>{category}</Badge>;
}
