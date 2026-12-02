import { useState, type AnchorHTMLAttributes, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Plus } from 'lucide-react';
import { OSMO_MOTION } from '../../styles/tokens';

export type OsmoButtonVariant = 'cobalt' | 'cobaltBright' | 'powder' | 'dark' | 'light' | 'ghost';
export type OsmoButtonSize = 'sm' | 'md' | 'lg';

interface OsmoButtonBaseProps {
  label: string;
  secondaryLabel?: string;
  icon?: ReactNode;
  variant?: OsmoButtonVariant;
  size?: OsmoButtonSize;
  fullWidth?: boolean;
  className?: string;
}

type OsmoRotateButtonAsButton = OsmoButtonBaseProps &
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & {
    href?: undefined;
  };

type OsmoRotateButtonAsAnchor = OsmoButtonBaseProps &
  Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'children'> & {
    href: string;
  };

export type OsmoRotateButtonProps = OsmoRotateButtonAsButton | OsmoRotateButtonAsAnchor;

const BUTTON_VARIANTS: Record<OsmoButtonVariant, string> = {
  cobalt:
    'bg-[#315BDB] text-white hover:bg-[#274BB8] border border-transparent',
  cobaltBright:
    'bg-[#4D74EA] text-white hover:bg-[#3B63DB] border border-transparent',
  powder:
    'bg-[#DCE5F8] text-[#1D3E9E] hover:bg-white border border-transparent',
  dark:
    'bg-[#201D1D] text-[#F4F4F4] hover:bg-[#312E2E] dark:bg-[#F4F4F4] dark:text-[#201D1D] dark:hover:bg-[#EAEAEA] border border-transparent',
  light:
    'bg-white dark:bg-[#201D1D] text-[#201D1D] dark:text-[#F4F4F4] border border-[#E1E1E1] dark:border-white/15 hover:bg-[#EAEAEA] dark:hover:bg-[#312E2E]',
  ghost:
    'bg-transparent text-[#201D1D] dark:text-[#F4F4F4] border border-transparent hover:bg-[#201D1D]/8 dark:hover:bg-white/10',
};

const BUTTON_SIZES: Record<OsmoButtonSize, string> = {
  sm: 'min-h-[40px] sm:min-h-[42px] px-4 text-[0.875rem] rounded-[4px]',
  md: 'min-h-[44px] px-5 text-[0.9375rem] rounded-[4px]',
  lg: 'min-h-[48px] px-6 text-[1rem] rounded-[4px]',
};

export function OsmoRotateButton(props: OsmoRotateButtonProps) {
  const {
    label,
    secondaryLabel,
    icon,
    variant = 'cobalt',
    size = 'md',
    fullWidth = false,
    className = '',
    ...rest
  } = props;

  const prefersReduced = useReducedMotion();
  const [hovered, setHovered] = useState(false);

  const hoverText = secondaryLabel ?? label;
  const active = hovered && !prefersReduced;

  const content = (
    <span className="relative z-10 inline-flex items-center justify-center gap-2.5 overflow-hidden py-1">
      <span className="relative grid place-items-center overflow-hidden leading-none">
        <motion.span
          aria-hidden="false"
          animate={{
            rotate: active ? 18 : 0,
            y: active ? '-120%' : '0%',
            opacity: active ? 0 : 1,
          }}
          transition={{
            duration: prefersReduced ? 0 : OSMO_MOTION.durations.default,
            ease: OSMO_MOTION.ease,
          }}
          style={{ transformOrigin: '50% 600%' }}
          className="col-start-1 row-start-1 inline-block font-osmo-display font-semibold tracking-[-0.02em] whitespace-nowrap"
        >
          {label}
        </motion.span>
        <motion.span
          aria-hidden="true"
          animate={{
            rotate: active ? 0 : -18,
            y: active ? '0%' : '120%',
            opacity: active ? 1 : 0,
          }}
          transition={{
            duration: prefersReduced ? 0 : OSMO_MOTION.durations.default,
            ease: OSMO_MOTION.ease,
          }}
          style={{ transformOrigin: '50% 600%' }}
          className="col-start-1 row-start-1 inline-block font-osmo-display font-semibold tracking-[-0.02em] whitespace-nowrap"
        >
          {hoverText}
        </motion.span>
      </span>
      {icon && (
        <motion.span
          animate={{
            x: active ? 3 : 0,
            rotate: active ? 0 : 0,
          }}
          transition={{
            duration: prefersReduced ? 0 : OSMO_MOTION.durations.default,
            ease: OSMO_MOTION.ease,
          }}
          className="inline-flex shrink-0 items-center justify-center"
        >
          {icon}
        </motion.span>
      )}
    </span>
  );

  const baseClass = `group relative inline-flex items-center justify-center select-none overflow-hidden whitespace-nowrap osmo-transition active:scale-[0.97] disabled:opacity-50 disabled:cursor-not-allowed ${
    BUTTON_VARIANTS[variant]
  } ${BUTTON_SIZES[size]} ${fullWidth ? 'w-full' : ''} ${className}`;

  if ('href' in props && props.href !== undefined) {
    const anchorProps = rest as Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'children'>;
    return (
      <a
        {...anchorProps}
        href={props.href}
        onMouseEnter={(e) => {
          setHovered(true);
          anchorProps.onMouseEnter?.(e);
        }}
        onMouseLeave={(e) => {
          setHovered(false);
          anchorProps.onMouseLeave?.(e);
        }}
        onFocus={(e) => {
          setHovered(true);
          anchorProps.onFocus?.(e);
        }}
        onBlur={(e) => {
          setHovered(false);
          anchorProps.onBlur?.(e);
        }}
        className={baseClass}
      >
        {content}
      </a>
    );
  }

  const buttonProps = rest as Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'>;
  return (
    <button
      type={buttonProps.type ?? 'button'}
      {...buttonProps}
      onMouseEnter={(e) => {
        setHovered(true);
        buttonProps.onMouseEnter?.(e);
      }}
      onMouseLeave={(e) => {
        setHovered(false);
        buttonProps.onMouseLeave?.(e);
      }}
      onFocus={(e) => {
        setHovered(true);
        buttonProps.onFocus?.(e);
      }}
      onBlur={(e) => {
        setHovered(false);
        buttonProps.onBlur?.(e);
      }}
      className={baseClass}
    >
      {content}
    </button>
  );
}

interface OsmoSplitTextProps {
  text: string;
  as?: 'h1' | 'h2' | 'h3' | 'span' | 'p';
  trigger?: 'mount' | 'viewport';
  delay?: number;
  className?: string;
}

export function OsmoSplitText({
  text,
  as = 'h2',
  trigger = 'viewport',
  delay = 0,
  className = '',
}: OsmoSplitTextProps) {
  const prefersReduced = useReducedMotion();
  const words = text.split(' ');
  const Tag = as;

  if (prefersReduced) {
    return <Tag className={className}>{text}</Tag>;
  }

  const renderWords = () =>
    words.map((word, idx) => (
      <span key={`${word}-${idx}`} className="inline-block overflow-hidden align-bottom py-[0.04em] -my-[0.04em]">
        <motion.span
          className="inline-block"
          style={{ transformOrigin: 'bottom left' }}
          initial={{ y: '105%', rotate: 6, opacity: 0 }}
          {...(trigger === 'mount'
            ? { animate: { y: '0%', rotate: 0, opacity: 1 } }
            : {
                whileInView: { y: '0%', rotate: 0, opacity: 1 },
                viewport: { once: true, amount: 0.2 },
              })}
          transition={{
            duration: 0.95,
            ease: OSMO_MOTION.easeExpo,
            delay: delay + idx * OSMO_MOTION.stagger.text,
          }}
        >
          {word}
          {idx < words.length - 1 ? '\u00A0' : ''}
        </motion.span>
      </span>
    ));

  return (
    <Tag className={className} style={{ textWrap: 'balance' }}>
      {renderWords()}
    </Tag>
  );
}

interface OsmoPlayfulCardProps {
  children: ReactNode;
  index?: number;
  className?: string;
}

const CARD_ANGLES = [7, 4.5, 2.5, 5];

export function OsmoPlayfulCard({ children, index = 0, className = '' }: OsmoPlayfulCardProps) {
  const prefersReduced = useReducedMotion();

  if (prefersReduced) {
    return <div className={className}>{children}</div>;
  }

  const startRotate = CARD_ANGLES[index % CARD_ANGLES.length];

  return (
    <motion.div
      initial={{ y: 36, x: 18, rotate: startRotate, opacity: 0 }}
      whileInView={{ y: 0, x: 0, rotate: 0, opacity: 1 }}
      viewport={{ once: true, amount: 0.15 }}
      transition={{
        duration: OSMO_MOTION.durations.enter,
        ease: OSMO_MOTION.easeExpo,
        delay: index * OSMO_MOTION.stagger.card,
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

interface OsmoAccordionItemProps {
  question: string;
  answer: string;
  isOpen: boolean;
  onToggle: () => void;
}

export function OsmoAccordionItem({
  question,
  answer,
  isOpen,
  onToggle,
}: OsmoAccordionItemProps) {
  const prefersReduced = useReducedMotion();

  return (
    <div className="border-b border-[var(--osmo-border)]">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        className="w-full min-h-[56px] flex items-center justify-between gap-6 py-5 text-left group"
      >
        <span className="font-osmo-display font-medium text-[1.0625rem] sm:text-[1.1875rem] leading-[1.3] tracking-[-0.015em] text-[var(--osmo-text)] group-hover:text-[var(--osmo-accent)] osmo-transition">
          {question}
        </span>
        <span
          aria-hidden="true"
          className="w-9 h-9 shrink-0 rounded-full border border-[var(--osmo-border)] flex items-center justify-center text-[var(--osmo-text)] group-hover:border-[var(--osmo-accent)] osmo-transition"
        >
          <Plus
            className="w-4 h-4 osmo-transition"
            style={{
              transform: isOpen ? 'rotate(315deg)' : 'rotate(0deg)',
              transitionDuration: prefersReduced ? '0ms' : '450ms',
            }}
          />
        </span>
      </button>
      <div
        className="grid transition-[grid-template-rows,opacity] ease-[var(--osmo-ease)]"
        style={{
          gridTemplateRows: isOpen ? '1fr' : '0fr',
          opacity: isOpen ? 1 : 0,
          transitionDuration: prefersReduced ? '0ms' : '420ms',
        }}
      >
        <div className="overflow-hidden">
          <p className="pb-6 pr-8 font-osmo-sans text-[0.9375rem] sm:text-[1rem] leading-[1.55] text-[var(--osmo-text-muted)] max-w-2xl">
            {answer}
          </p>
        </div>
      </div>
    </div>
  );
}
