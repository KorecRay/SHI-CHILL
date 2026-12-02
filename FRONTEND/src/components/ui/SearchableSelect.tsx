import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { CheckIcon, ChevronDownIcon, XIcon } from './icons';

interface SearchableSelectProps {
  value: string;
  options: string[];
  onChange: (value: string) => void;
  placeholder?: string;
  emptyLabel?: string;
  ariaLabel?: string;
}

export function SearchableSelect({
  value,
  options,
  onChange,
  placeholder = '請選擇',
  emptyLabel,
  ariaLabel,
}: SearchableSelectProps) {
  const [open, setOpen] = useState(false);
  const [inputValue, setInputValue] = useState(value);
  const [filtering, setFiltering] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listboxId = useId();

  useEffect(() => {
    setInputValue(value);
    setFiltering(false);
  }, [value]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) {
        setOpen(false);
        setFiltering(false);
        setInputValue(value);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [open, value]);

  const query = filtering ? inputValue.trim().toLowerCase() : '';
  const matched = query ? options.filter((o) => o.toLowerCase().includes(query)) : options;
  const items = [
    ...(emptyLabel !== undefined && (!query || emptyLabel.toLowerCase().includes(query))
      ? [{ value: '', label: emptyLabel }]
      : []),
    ...matched.map((o) => ({ value: o, label: o })),
  ];

  useEffect(() => {
    if (!open) return;
    const el = listRef.current?.children[activeIndex] as HTMLElement | undefined;
    el?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, open]);

  const selectOption = (next: string) => {
    onChange(next);
    setInputValue(next);
    setFiltering(false);
    setOpen(false);
  };

  const closeAndRevert = () => {
    setOpen(false);
    setFiltering(false);
    setInputValue(value);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        setActiveIndex(0);
      } else if (items.length > 0) {
        setActiveIndex((i) => (i + 1) % items.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        setActiveIndex(Math.max(0, items.length - 1));
      } else if (items.length > 0) {
        setActiveIndex((i) => (i - 1 + items.length) % items.length);
      }
    } else if (e.key === 'Enter') {
      if (open && items[activeIndex]) {
        e.preventDefault();
        selectOption(items[activeIndex].value);
      }
    } else if (e.key === 'Escape') {
      if (open) {
        e.preventDefault();
        closeAndRevert();
      }
    } else if (e.key === 'Tab') {
      closeAndRevert();
    }
  };

  const showClear = value !== '' || (open && inputValue !== '');

  return (
    <div ref={containerRef} className="relative">
      <div className="flex items-center gap-1 rounded-xl border border-slate-900/[0.08] bg-slate-900/[0.06] px-3 py-2 focus-within:ring-2 focus-within:ring-blue-500/30 dark:border-white/[0.08] dark:bg-white/[0.08]">
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-label={ariaLabel}
          aria-expanded={open}
          aria-controls={listboxId}
          aria-autocomplete="list"
          value={inputValue}
          placeholder={placeholder}
          onFocus={(e) => {
            setOpen(true);
            setFiltering(false);
            setActiveIndex(Math.max(0, items.findIndex((it) => it.value === value)));
            e.currentTarget.select();
          }}
          onChange={(e) => {
            setInputValue(e.target.value);
            setFiltering(true);
            setOpen(true);
            setActiveIndex(0);
          }}
          onKeyDown={handleKeyDown}
          className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-slate-700 dark:placeholder:text-neutral-200"
        />
        {showClear && (
          <button
            type="button"
            aria-label="清除系所"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              onChange('');
              setInputValue('');
              setFiltering(false);
              setActiveIndex(0);
              inputRef.current?.focus();
            }}
            className="shrink-0 text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-neutral-200"
          >
            <XIcon />
          </button>
        )}
        <button
          type="button"
          tabIndex={-1}
          aria-label="展開系所選單"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            if (open) {
              closeAndRevert();
            } else {
              setOpen(true);
              setFiltering(false);
              setActiveIndex(Math.max(0, items.findIndex((it) => it.value === value)));
              inputRef.current?.focus();
            }
          }}
          className="shrink-0 text-slate-600 dark:text-slate-400"
        >
          <ChevronDownIcon className={`transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
      </div>

      {open && (
        <ul
          ref={listRef}
          id={listboxId}
          role="listbox"
          className="absolute left-0 right-0 top-full z-30 mt-1 max-h-60 overflow-y-auto rounded-xl border border-slate-900/[0.14] bg-white p-1 text-sm shadow-lg dark:border-white/[0.1] dark:bg-neutral-800"
        >
          {items.length === 0 ? (
            <li className="px-3 py-2 text-center text-xs text-slate-500 dark:text-neutral-400">找不到符合的系所</li>
          ) : (
            items.map((item, idx) => {
              const selected = item.value === value;
              const active = idx === activeIndex;
              return (
                <li
                  key={item.value || '__all__'}
                  role="option"
                  aria-selected={selected}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    selectOption(item.value);
                  }}
                  onMouseEnter={() => setActiveIndex(idx)}
                  className={`flex cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 ${
                    active ? 'bg-blue-500/10 text-blue-600 dark:bg-blue-500/20 dark:text-blue-400' : 'text-slate-900 dark:text-neutral-100'
                  } ${selected ? 'font-medium' : ''}`}
                >
                  <span className="truncate">{item.label}</span>
                  {selected && <CheckIcon className="shrink-0 text-blue-600 dark:text-blue-400" />}
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
}
