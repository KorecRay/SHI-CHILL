import { CATEGORIES } from '../../domain/categories';
import { CREDIT_CATEGORIES, type CreditCategory } from '../../domain/types';
import { useUiStore } from '../../stores/uiStore';
import { SegmentedControl } from '../ui/SegmentedControl';

const OPTIONS = [{ key: '', label: '全部' }, ...CREDIT_CATEGORIES.map((c) => ({ key: c, label: c }))];

const isCategory = (k: string): k is CreditCategory => k in CATEGORIES;

export function CategoryPills() {
    const filter = useUiStore((s) => s.categoryFilter);
    const setFilter = useUiStore((s) => s.setCategoryFilter);
    return (
        <div className="order-last min-w-0 basis-full overflow-x-auto sm:order-none sm:basis-auto sm:flex-1 sm:max-w-md">
            <SegmentedControl
                className="min-w-[22rem]"
                ariaLabel="課程分類篩選"
                options={OPTIONS}
                value={filter ?? ''}
                onChange={(k) => setFilter(isCategory(k) ? k : null)}
                activeClassFor={(k) => `font-medium ${isCategory(k) ? CATEGORIES[k].pillActive : 'text-blue-600 dark:text-blue-400'}`}
            />
        </div>
    );
}
