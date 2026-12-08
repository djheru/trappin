import { useEffect, useRef, type ReactNode } from 'react';

export const money = (amount: number): string =>
  `${amount < 0 ? '-' : ''}$${Math.abs(amount).toLocaleString('en-US')}`;

type KeyMap = Record<string, (() => void) | undefined | false>;

/**
 * Runs a function when the player presses a key.
 * Letter keys are lower case. Other keys use their browser names ("Escape").
 * Keys do nothing while the player types in a field, except Escape.
 * Enter in a field sends the form that the field is in.
 */
export function useHotkeys(keys: KeyMap, active = true): void {
  const latest = useRef(keys);
  latest.current = keys;

  useEffect(() => {
    if (!active) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const typing = target !== null && ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName);
      if (typing && event.key !== 'Escape') return;
      // Enter on a button presses that button. Do not also run a command.
      if (event.key === 'Enter' && target?.tagName === 'BUTTON') return;
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      const run = latest.current[key];
      if (run) {
        event.preventDefault();
        run();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [active]);
}

export function Cursor() {
  return <span className="cursor" aria-hidden="true" />;
}

interface CommandProps {
  hotkey: string;
  label: string;
  onPress: () => void;
  disabled?: boolean;
}

/** A command button that shows its key, for example "B Buy". */
export function Command({ hotkey, label, onPress, disabled }: CommandProps) {
  return (
    <button type="button" className="command" onClick={onPress} disabled={disabled}>
      <span className="command-key">{hotkey}</span>
      {label}
    </button>
  );
}

export function Panel({ title, children, className = '' }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className={`panel ${className}`}>
      <h2 className="panel-title">{title}</h2>
      {children}
    </section>
  );
}

interface WindowProps {
  title: string;
  children: ReactNode;
  /** Leave out for a window that the player must answer. */
  onClose?: () => void;
}

/** A dialog window in the middle of the screen. Escape closes it. */
export function Window({ title, children, onClose }: WindowProps) {
  useHotkeys({ Escape: onClose });
  return (
    <div
      className="backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose?.();
      }}
    >
      <div className="window" role="dialog" aria-modal="true" aria-label={title}>
        <h2 className="window-title">{title}</h2>
        {children}
        {onClose && (
          <div className="mt-3 text-right">
            <Command hotkey="Esc" label="Cancel" onPress={onClose} />
          </div>
        )}
      </div>
    </div>
  );
}

export interface MenuItem {
  label: ReactNode;
  detail?: ReactNode;
  disabled?: boolean;
  onPick: () => void;
}

const MENU_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];

/** A numbered list. The player presses the number or picks the row. */
export function Menu({ items, empty }: { items: MenuItem[]; empty?: string }) {
  const keys: KeyMap = {};
  items.forEach((item, index) => {
    if (!item.disabled && MENU_KEYS[index]) keys[MENU_KEYS[index]] = item.onPick;
  });
  useHotkeys(keys);

  if (items.length === 0) return <p className="m-0">{empty}</p>;
  return (
    <ul className="m-0 list-none p-0">
      {items.map((item, index) => (
        <li key={index}>
          <button
            type="button"
            className="pick"
            disabled={item.disabled}
            onClick={item.onPick}
            autoFocus={index === items.findIndex((candidate) => !candidate.disabled)}
          >
            <span className="text-key">{MENU_KEYS[index] ?? ' '}</span>
            <span className="flex-1">{item.label}</span>
            {item.detail !== undefined && <span>{item.detail}</span>}
          </button>
        </li>
      ))}
    </ul>
  );
}
