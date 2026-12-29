import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search, X } from 'lucide-react';

interface Choice<T extends string> {
  id: T;
  name: string;
  detail?: string;
  icon: ReactNode;
  keywords?: string;
}

interface PickerProps<T extends string> {
  label: string;
  hint: string;
  value: T;
  options: Choice<T>[];
  onChange: (id: T) => void;
}

function ChoiceLabel({ option }: { option: Choice<string> }) {
  return <>
    <span className="picker-art" aria-hidden>{option.icon}</span>
    <span className="picker-name">{option.name}</span>
    {option.detail && <span className="picker-detail">{option.detail}</span>}
  </>;
}

function revealActive(list: HTMLDivElement | null) {
  const row = list?.querySelector<HTMLElement>('[data-active=true]');
  if (!list || !row) return;
  const top = row.offsetTop, bottom = top + row.offsetHeight;
  if (top < list.scrollTop) list.scrollTop = top;
  else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
}

export function WorkshopPicker<T extends string>({ label, hint, value, options, onChange }: PickerProps<T>) {
  const trigger = useRef<HTMLButtonElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState<T | null>(null);
  const selected = options.find(o => o.id === value);
  const filter = query.trim().toLowerCase();
  const matches = filter ? options.filter(o =>
    [o.name, o.detail, o.keywords].some(text => text?.toLowerCase().includes(filter))) : options;
  const index = Math.max(0, matches.findIndex(o => o.id === cursor));
  const active = matches[index];

  function show() {
    setQuery('');
    setCursor(value);
    setOpen(true);
  }

  function close() {
    setOpen(false);
    trigger.current?.focus({preventScroll:true});
  }

  function choose(choice: Choice<T>) {
    onChange(choice.id);
    close();
  }

  // The sheet scrolls and has a transformed ancestor. Position the list in the
  // viewport so it can open above the button without clipping at either edge.
  useLayoutEffect(() => {
    if (!open) return;
    const button = trigger.current!, menu = popover.current!, rows = list.current!;
    const rowHeight = rows.firstElementChild!.clientHeight;
    const chrome = menu.offsetHeight - rows.offsetHeight;
    const sheet = button.closest('.work-sheet')!;
    const bar = document.querySelector('.top-bar');
    function position() {
      const box = button.getBoundingClientRect();
      // On short displays the toolbar may occupy two lines. Keep it visible
      // whenever there is room for the search field and at least two choices.
      const barBottom = bar?.getBoundingClientRect().bottom ?? 0;
      const roomAbove = box.top - 18;
      const roomBelow = innerHeight - box.bottom - 18;
      const avoidBar = roomAbove - barBottom >= chrome + 2 * rowHeight;
      const above = avoidBar || roomAbove >= roomBelow;
      const space = above ? roomAbove - (avoidBar ? barBottom : 0) : roomBelow;
      const count = Math.max(1, Math.floor((space - chrome) / rowHeight));
      const left = Math.min(box.left, innerWidth - menu.offsetWidth - 10);
      menu.dataset.above = String(above);
      menu.style.left = Math.max(10, left) + 'px';
      menu.style.bottom = above ? innerHeight - box.top + 6 + 'px' : 'auto';
      menu.style.top = above ? 'auto' : box.bottom + 6 + 'px';
      menu.style.maxHeight = Math.min(space, chrome + count * rowHeight) + 'px';
      revealActive(rows);
    }
    function dismiss(event: Event) {
      if (event.target instanceof Node && (button.contains(event.target) || menu.contains(event.target))) return;
      setOpen(false);
      // A click away should not also select a villager behind the menu.
      if (event.target instanceof Element && event.target.matches('.terrarium-canvas')) event.stopPropagation();
    }
    position();
    input.current?.focus({preventScroll:true});
    const observer = new ResizeObserver(position);
    observer.observe(sheet);
    if (bar) observer.observe(bar);
    window.addEventListener('resize', position);
    sheet.addEventListener('scroll', position);
    document.addEventListener('pointerdown', dismiss, true);
    document.addEventListener('focusin', dismiss);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', position);
      sheet.removeEventListener('scroll', position);
      document.removeEventListener('pointerdown', dismiss, true);
      document.removeEventListener('focusin', dismiss);
    };
  }, [open]);

  // Keep keyboard navigation local to the list, without moving the sheet.
  useLayoutEffect(() => {
    revealActive(list.current);
  }, [open, index, active?.id, matches.length]);

  function navigate(e: KeyboardEvent<HTMLInputElement>) {
    e.stopPropagation();
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Tab') { close(); return; }
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (!active) return;
    if (!query && (e.key === 'Home' || e.key === 'End')) {
      e.preventDefault();
      setCursor(matches[e.key === 'Home' ? 0 : matches.length-1].id);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setCursor(matches[(index + step + matches.length) % matches.length].id);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(active);
    }
  }

  return <>
    <button type="button" className="picker-trigger" ref={trigger}
      aria-label={[label, selected?.name, selected?.detail].filter(Boolean).join('，')}
      aria-expanded={open} aria-controls={open ? listId : undefined} aria-haspopup="listbox"
      onClick={() => open ? close() : show()}
      onKeyDown={e => {
        if (['ArrowDown','ArrowUp','Enter',' '].includes(e.key)) {
          e.preventDefault();
          e.stopPropagation();
          if (!open) show();
        }
      }}>
      {selected && <ChoiceLabel option={selected}/>}
      <ChevronDown size={14} aria-hidden/>
    </button>
    {open && createPortal(
      <div className="picker-popover" ref={popover}>
        <div className="picker-search">
          <Search aria-hidden size={14}/>
          <input ref={input} role="combobox" aria-label={label} aria-expanded="true"
            aria-autocomplete="list" aria-controls={listId}
            aria-activedescendant={active ? listId+'-'+index : undefined}
            placeholder={hint} autoComplete="off" spellCheck={false} value={query}
            onChange={e => { setQuery(e.target.value); setCursor(null); }} onKeyDown={navigate}/>
          {query && <button type="button" aria-label="清空搜索" tabIndex={-1}
            onMouseDown={e => e.preventDefault()}
            onClick={() => { setQuery(''); setCursor(value); input.current?.focus(); }}>
            <X size={13}/>
          </button>}
          <span aria-live="polite">{filter ? matches.length+' / ' : ''}{options.length}</span>
        </div>
        <div className="picker-list" ref={list} role="listbox" id={listId} aria-label={label}>
          {matches.map((o,i) =>
            <div role="option" id={listId+'-'+i} key={o.id} aria-selected={o.id===value}
              data-active={i===index} onMouseDown={e => e.preventDefault()} onClick={() => choose(o)}>
              <ChoiceLabel option={o}/>
              {o.id===value && <Check className="picker-check" size={15} strokeWidth={2.4} aria-hidden/>}
            </div>)}
        </div>
        {!matches.length && <div role="status" className="picker-empty">没有匹配的选项</div>}
      </div>,
      document.body,
    )}
  </>;
}
