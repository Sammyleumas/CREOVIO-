import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FocusEvent,
  type FormEvent,
  type InputHTMLAttributes,
  type ReactNode,
} from 'react';
import { motion, useAnimate, useReducedMotion } from 'motion/react';
import { Eye, EyeOff } from 'lucide-react';
import { Card, type CardProps } from './Card';
import { Input } from './Input';
import { SPOTLIGHT_FORM_MOTION } from '../../styles/tokens';

export type SpotlightFormStatus = 'idle' | 'focused' | 'submitting' | 'error' | 'success';

interface BeamGeometry {
  leftAngle: number;
  rightAngle: number;
  leftScaleY: number;
  rightScaleY: number;
}

interface SpotlightFormContextValue {
  stageLit: boolean;
  activeFieldKey: string | null;
  isSwitchingField: boolean;
  status: SpotlightFormStatus;
  reducedMotion: boolean;
}

const SpotlightFormContext = createContext<SpotlightFormContextValue>({
  stageLit: false,
  activeFieldKey: null,
  isSwitchingField: false,
  status: 'idle',
  reducedMotion: false,
});

const DEFAULT_REST_GEOMETRY: BeamGeometry = {
  leftAngle: -38,
  rightAngle: 38,
  leftScaleY: 0.35,
  rightScaleY: 0.35,
};

const BASE_BEAM_HEIGHT = 480;
const FIXTURE_PIVOT_OFFSET_X = 24;
const FIXTURE_PIVOT_OFFSET_Y = 24;

function getSafeFieldSelector(fieldKey: string): string {
  const escaped =
    typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
      ? CSS.escape(fieldKey)
      : fieldKey.replace(/["\\]/g, '\\$&');
  return `[data-spotlight-field="${escaped}"]`;
}

function StudioSpotlightFixture({
  side,
  active,
  angleDeg,
  accentTone,
  reducedMotion,
}: {
  side: 'left' | 'right';
  active: boolean;
  angleDeg: number;
  accentTone: 'default' | 'error' | 'success';
  reducedMotion: boolean;
}) {
  const lensColor =
    accentTone === 'error'
      ? 'var(--studio-spotlight-rim-clay)'
      : accentTone === 'success'
        ? 'var(--studio-spotlight-rim-sage)'
        : 'var(--studio-spotlight-lens)';

  const transition = reducedMotion
    ? { duration: 0 }
    : {
        duration: active
          ? SPOTLIGHT_FORM_MOTION.durations.sweep
          : SPOTLIGHT_FORM_MOTION.durations.turnOff,
        ease: SPOTLIGHT_FORM_MOTION.easeSweep,
      };

  return (
    <motion.div
      aria-hidden="true"
      className={`pointer-events-none select-none absolute top-3 z-20 ${
        side === 'left' ? 'left-3' : 'right-3'
      }`}
      initial={false}
      animate={{
        opacity: active
          ? SPOTLIGHT_FORM_MOTION.opacity.fixtureActive
          : SPOTLIGHT_FORM_MOTION.opacity.fixtureIdle,
      }}
      transition={
        reducedMotion
          ? { duration: 0 }
          : {
              duration: active
                ? SPOTLIGHT_FORM_MOTION.durations.turnOn
                : SPOTLIGHT_FORM_MOTION.durations.turnOff,
              ease: SPOTLIGHT_FORM_MOTION.easeExpo,
            }
      }
    >
      {/* Subtle lens bloom */}
      <motion.div
        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full blur-[6px]"
        style={{ backgroundColor: lensColor }}
        initial={false}
        animate={{
          opacity: active ? 0.55 : 0,
          scale: active ? 1 : 0.6,
        }}
        transition={
          reducedMotion
            ? { duration: 0 }
            : {
                duration: active
                  ? SPOTLIGHT_FORM_MOTION.durations.turnOn
                  : SPOTLIGHT_FORM_MOTION.durations.turnOff,
                ease: SPOTLIGHT_FORM_MOTION.easeExpo,
              }
        }
      />

      {/* Pivoting miniature studio barn-door fixture */}
      <motion.svg
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        className="relative"
        style={{ transformOrigin: '12px 6px' }}
        initial={false}
        animate={{ rotate: angleDeg }}
        transition={transition}
      >
        <path
          d="M9 3.5H15M12 3.5V6.5"
          stroke="var(--studio-spotlight-fixture)"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
        <rect
          x="8.5"
          y="6.5"
          width="7"
          height="9"
          rx="2"
          fill="var(--studio-surface)"
          stroke="var(--studio-spotlight-fixture)"
          strokeWidth="1.35"
        />
        <line
          x1="9.7"
          y1="9"
          x2="14.3"
          y2="9"
          stroke="var(--studio-spotlight-fixture)"
          strokeWidth="1"
          strokeOpacity="0.6"
        />
        <line
          x1="9.7"
          y1="11.2"
          x2="14.3"
          y2="11.2"
          stroke="var(--studio-spotlight-fixture)"
          strokeWidth="1"
          strokeOpacity="0.6"
        />
        <path
          d="M8.5 14.8L6.5 17.5M15.5 14.8L17.5 17.5"
          stroke="var(--studio-spotlight-fixture)"
          strokeWidth="1.3"
          strokeLinecap="round"
        />
        <ellipse
          cx="12"
          cy="15.5"
          rx="2.6"
          ry="1"
          fill={active ? lensColor : 'var(--studio-spotlight-fixture)'}
          fillOpacity={active ? 0.95 : 0.45}
        />
      </motion.svg>
    </motion.div>
  );
}

const MOTES_LEFT = [
  { x: '46%', y: '20%', size: 2, delay: '0s' },
  { x: '54%', y: '34%', size: 1.5, delay: '0.6s' },
  { x: '43%', y: '48%', size: 2, delay: '1.1s' },
  { x: '57%', y: '60%', size: 1.5, delay: '1.7s' },
];

const MOTES_RIGHT = [
  { x: '52%', y: '22%', size: 1.5, delay: '0.3s' },
  { x: '45%', y: '38%', size: 2, delay: '0.9s' },
  { x: '56%', y: '52%', size: 1.5, delay: '1.4s' },
  { x: '47%', y: '66%', size: 2, delay: '2.0s' },
];

function VolumetricBeam({
  side,
  active,
  beamOpacity,
  angleDeg,
  scaleY,
  accentTone,
  reducedMotion,
}: {
  side: 'left' | 'right';
  active: boolean;
  beamOpacity: number;
  angleDeg: number;
  scaleY: number;
  accentTone: 'default' | 'error' | 'success';
  reducedMotion: boolean;
}) {
  const beamColor =
    accentTone === 'error'
      ? 'var(--studio-spotlight-beam-clay)'
      : accentTone === 'success'
        ? 'var(--studio-spotlight-beam-sage)'
        : 'var(--studio-spotlight-beam)';

  const coreColor =
    accentTone === 'error'
      ? 'var(--studio-spotlight-beam-clay)'
      : accentTone === 'success'
        ? 'var(--studio-spotlight-beam-sage)'
        : 'var(--studio-spotlight-beam-core)';

  const motes = side === 'left' ? MOTES_LEFT : MOTES_RIGHT;

  return (
    <motion.div
      aria-hidden="true"
      className="pointer-events-none select-none absolute z-10 w-[230px] h-[480px]"
      style={{
        top: FIXTURE_PIVOT_OFFSET_Y,
        left: side === 'left' ? FIXTURE_PIVOT_OFFSET_X : undefined,
        right: side === 'right' ? FIXTURE_PIVOT_OFFSET_X : undefined,
        marginLeft: side === 'left' ? -115 : undefined,
        marginRight: side === 'right' ? -115 : undefined,
        transformOrigin: '50% 0%',
        willChange: 'transform, opacity',
      }}
      initial={false}
      animate={{
        opacity: active ? beamOpacity : 0,
        rotate: angleDeg,
        scaleY: active ? scaleY : 0.35,
      }}
      transition={
        reducedMotion
          ? { duration: 0 }
          : {
              opacity: {
                duration: active
                  ? SPOTLIGHT_FORM_MOTION.durations.turnOn
                  : SPOTLIGHT_FORM_MOTION.durations.turnOff,
                ease: SPOTLIGHT_FORM_MOTION.easeExpo,
              },
              rotate: {
                duration: SPOTLIGHT_FORM_MOTION.durations.sweep,
                ease: SPOTLIGHT_FORM_MOTION.easeSweep,
              },
              scaleY: {
                duration: active
                  ? SPOTLIGHT_FORM_MOTION.durations.sweep
                  : SPOTLIGHT_FORM_MOTION.durations.turnOff,
                ease: SPOTLIGHT_FORM_MOTION.easeSweep,
              },
            }
      }
    >
      {/* Wide feathered volumetric shaft */}
      <div
        className="absolute inset-0 blur-[7px]"
        style={{
          clipPath: 'polygon(48% 0%, 52% 0%, 96% 100%, 4% 100%)',
          background: `linear-gradient(180deg, ${coreColor} 0%, ${beamColor} 45%, rgba(255,255,255,0) 100%)`,
          maskImage:
            'linear-gradient(90deg, transparent 0%, black 24%, black 76%, transparent 100%)',
          WebkitMaskImage:
            'linear-gradient(90deg, transparent 0%, black 24%, black 76%, transparent 100%)',
        }}
      />
      {/* Bright inner core ray */}
      <div
        className="absolute inset-0 blur-[4px]"
        style={{
          clipPath: 'polygon(49% 0%, 51% 0%, 78% 100%, 22% 100%)',
          background: `linear-gradient(180deg, ${coreColor} 0%, ${beamColor} 58%, rgba(255,255,255,0) 94%)`,
        }}
      />
      {/* Subtle atmospheric dust motes inside the beam */}
      {!reducedMotion &&
        active &&
        motes.map((mote, index) => (
          <span
            key={index}
            className="animate-spotlight-mote absolute rounded-full"
            style={{
              left: mote.x,
              top: mote.y,
              width: mote.size,
              height: mote.size,
              backgroundColor: 'var(--studio-spotlight-lens)',
              animationDelay: mote.delay,
            }}
          />
        ))}
    </motion.div>
  );
}

export interface SpotlightFieldProps {
  fieldKey: string;
  label: string;
  htmlFor: string;
  hint?: string;
  error?: string;
  required?: boolean;
  labelRightSlot?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function SpotlightField({
  fieldKey,
  label,
  htmlFor,
  hint,
  error,
  required,
  labelRightSlot,
  children,
  className = '',
}: SpotlightFieldProps) {
  const { stageLit, activeFieldKey, isSwitchingField, status, reducedMotion } =
    useContext(SpotlightFormContext);

  const isLit = stageLit && activeFieldKey === fieldKey;
  const isDimmed = stageLit && !isLit;

  const rimColor =
    status === 'error' || error
      ? 'var(--studio-spotlight-rim-clay)'
      : status === 'success'
        ? 'var(--studio-spotlight-rim-sage)'
        : 'var(--studio-spotlight-rim)';

  return (
    <motion.div
      data-spotlight-field={fieldKey}
      className={`space-y-1.5 relative z-10 ${className}`}
      initial={false}
      animate={{
        opacity: isDimmed ? SPOTLIGHT_FORM_MOTION.opacity.fieldDimmed : 1,
      }}
      whileHover={isDimmed ? { opacity: 0.88 } : undefined}
      transition={
        reducedMotion
          ? { duration: 0 }
          : {
              duration: SPOTLIGHT_FORM_MOTION.durations.dim,
              ease: SPOTLIGHT_FORM_MOTION.easeSweep,
            }
      }
    >
      <div className="flex items-center justify-between gap-2 min-h-[24px]">
        <label
          htmlFor={htmlFor}
          className="block text-[0.75rem] font-medium leading-[1.35] text-[#24262B] dark:text-[#F6F3ED]"
        >
          {label}
          {required && (
            <span className="ml-0.5 text-[#9A4229] dark:text-[#FAD2C5]" aria-hidden="true">
              *
            </span>
          )}
        </label>
        {labelRightSlot}
      </div>

      {/* Stage-illuminated field container */}
      <motion.div
        className="studio-spotlight-field-shell relative rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] overflow-hidden"
        style={{
          boxShadow: isLit ? 'var(--studio-spotlight-shadow)' : undefined,
        }}
        initial={false}
        animate={{
          y: isLit && !reducedMotion ? -1 : 0,
        }}
        transition={
          reducedMotion
            ? { duration: 0 }
            : {
                duration: SPOTLIGHT_FORM_MOTION.durations.fieldLit,
                delay: isLit && isSwitchingField ? SPOTLIGHT_FORM_MOTION.delays.fieldSwitchLit : 0,
                ease: SPOTLIGHT_FORM_MOTION.easeSweep,
              }
        }
      >
        {/* Illuminated base surface fill */}
        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{ backgroundColor: 'var(--studio-spotlight-field-bg)' }}
          initial={false}
          animate={{ opacity: isLit ? 1 : 0 }}
          transition={
            reducedMotion
              ? { duration: 0 }
              : {
                  duration: SPOTLIGHT_FORM_MOTION.durations.fieldLit,
                  delay:
                    isLit && isSwitchingField ? SPOTLIGHT_FORM_MOTION.delays.fieldSwitchLit : 0,
                  ease: SPOTLIGHT_FORM_MOTION.easeSweep,
                }
          }
        />

        {/* Dual-beam optical sheen wash across interior */}
        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{ backgroundImage: 'var(--studio-spotlight-field-sheen)' }}
          initial={false}
          animate={{ opacity: isLit ? 1 : 0 }}
          transition={
            reducedMotion
              ? { duration: 0 }
              : {
                  duration: SPOTLIGHT_FORM_MOTION.durations.fieldLit,
                  delay:
                    isLit && isSwitchingField ? SPOTLIGHT_FORM_MOTION.delays.fieldSwitchLit : 0,
                  ease: SPOTLIGHT_FORM_MOTION.easeSweep,
                }
          }
        />

        {/* Top specular strike hairline */}
        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[1.5px]"
          style={{
            background: `linear-gradient(90deg, transparent 4%, ${rimColor} 28%, #FFFFFF 50%, ${rimColor} 72%, transparent 96%)`,
          }}
          initial={false}
          animate={{ opacity: isLit ? 1 : 0 }}
          transition={
            reducedMotion
              ? { duration: 0 }
              : {
                  duration: SPOTLIGHT_FORM_MOTION.durations.fieldLit,
                  delay:
                    isLit && isSwitchingField ? SPOTLIGHT_FORM_MOTION.delays.fieldSwitchLit : 0,
                  ease: SPOTLIGHT_FORM_MOTION.easeSweep,
                }
          }
        />

        {/* Actual accessible input control */}
        <div className="relative z-10">{children}</div>
      </motion.div>

      {hint && !error && (
        <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1]">
          {hint}
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="text-[0.8125rem] font-normal leading-[1.5] text-[#9A4229] dark:text-[#FAD2C5]"
        >
          {error}
        </p>
      )}
    </motion.div>
  );
}

export interface SpotlightInputProps extends InputHTMLAttributes<HTMLInputElement> {
  showPasswordToggle?: boolean;
}

export function SpotlightInput({
  showPasswordToggle = false,
  type = 'text',
  className = '',
  ...props
}: SpotlightInputProps) {
  const [revealed, setRevealed] = useState(false);
  const isPasswordField = type === 'password';
  const effectiveType = isPasswordField && showPasswordToggle && revealed ? 'text' : type;

  return (
    <div className="relative flex items-center">
      <Input
        type={effectiveType}
        className={`border-0 bg-transparent dark:bg-transparent focus:bg-transparent dark:focus:bg-transparent min-h-[44px] py-2.5 px-3.5 rounded-[10px] focus-visible:outline-offset-[-2px] ${
          isPasswordField && showPasswordToggle ? 'pr-11' : ''
        } ${className}`}
        {...props}
      />
      {isPasswordField && showPasswordToggle && (
        <button
          type="button"
          onClick={() => setRevealed((prev) => !prev)}
          aria-label={revealed ? 'Hide password' : 'Show password'}
          aria-pressed={revealed}
          className="absolute right-0.5 inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-[9px] text-[#5B5F68] dark:text-[#C5C8CE] hover:text-[#24262B] dark:hover:text-white studio-transition"
        >
          {revealed ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
      )}
    </div>
  );
}

export interface SpotlightFormStageProps {
  status?: SpotlightFormStatus;
  activeFieldKey?: string | null;
  onActiveFieldChange?: (fieldKey: string | null) => void;
  isReady?: boolean;
  errorTrigger?: number;
  header?: ReactNode;
  topSlot?: ReactNode;
  feedbackSlot?: ReactNode;
  submitSlot?: ReactNode;
  footer?: ReactNode;
  children?: ReactNode;
  onSubmit?: (e: FormEvent<HTMLFormElement>) => void;
  noValidate?: boolean;
  ariaLabel?: string;
  cardTone?: CardProps['tone'];
  cardClassName?: string;
  className?: string;
}

export function SpotlightFormStage({
  status: controlledStatus,
  activeFieldKey: controlledActiveFieldKey,
  onActiveFieldChange,
  isReady = true,
  errorTrigger = 0,
  header,
  topSlot,
  feedbackSlot,
  submitSlot,
  footer,
  children,
  onSubmit,
  noValidate = false,
  ariaLabel,
  cardTone = 'white',
  cardClassName = '',
  className = '',
}: SpotlightFormStageProps) {
  const prefersReducedMotion = useReducedMotion() ?? false;
  const stageRootRef = useRef<HTMLDivElement | null>(null);
  const beamStageRef = useRef<HTMLDivElement | null>(null);
  const [shakeScope, animateShake] = useAnimate();
  const [internalActiveFieldKey, setInternalActiveFieldKey] = useState<string | null>(null);
  const previousFieldKeyRef = useRef<string | null>(null);
  const [isSwitchingField, setIsSwitchingField] = useState(false);
  const [beamGeometry, setBeamGeometry] = useState<BeamGeometry>(DEFAULT_REST_GEOMETRY);
  const formId = useId();

  const isControlledField = controlledActiveFieldKey !== undefined;
  const activeFieldKey = isControlledField ? controlledActiveFieldKey : internalActiveFieldKey;

  const effectiveStatus: SpotlightFormStatus = useMemo(() => {
    if (controlledStatus && controlledStatus !== 'idle') {
      return controlledStatus;
    }
    if (activeFieldKey) {
      return 'focused';
    }
    return controlledStatus ?? 'idle';
  }, [activeFieldKey, controlledStatus]);

  const stageLit = Boolean(activeFieldKey) && effectiveStatus !== 'success';

  const setActiveField = useCallback(
    (nextKey: string | null) => {
      if (previousFieldKeyRef.current && nextKey && previousFieldKeyRef.current !== nextKey) {
        setIsSwitchingField(true);
      } else {
        setIsSwitchingField(false);
      }
      previousFieldKeyRef.current = nextKey;

      if (!isControlledField) {
        setInternalActiveFieldKey(nextKey);
      }
      onActiveFieldChange?.(nextKey);
    },
    [isControlledField, onActiveFieldChange]
  );

  // Trigger non-destructive horizontal error shake without remounting inputs
  useEffect(() => {
    if (prefersReducedMotion || !shakeScope.current) return;
    if (effectiveStatus === 'error' || errorTrigger > 0) {
      void animateShake(
        shakeScope.current,
        { x: SPOTLIGHT_FORM_MOTION.shakeX },
        {
          duration: SPOTLIGHT_FORM_MOTION.durations.errorShake,
          ease: SPOTLIGHT_FORM_MOTION.easeSweep,
        }
      );
    }
  }, [animateShake, effectiveStatus, errorTrigger, prefersReducedMotion, shakeScope]);

  const measureActiveField = useCallback(() => {
    const rootEl = stageRootRef.current;
    const beamStageEl = beamStageRef.current;
    if (!rootEl || !beamStageEl || !activeFieldKey) {
      return;
    }
    const fieldEl = rootEl.querySelector<HTMLElement>(getSafeFieldSelector(activeFieldKey));
    if (!fieldEl) {
      return;
    }
    const stageRect = beamStageEl.getBoundingClientRect();
    if (stageRect.width <= 0 || stageRect.height <= 0) {
      return;
    }

    const shellEl = fieldEl.querySelector<HTMLElement>('.studio-spotlight-field-shell') ?? fieldEl;
    const shellRect = shellEl.getBoundingClientRect();

    const targetY = shellRect.top - stageRect.top + shellRect.height * 0.5;
    const dy = Math.max(52, targetY - FIXTURE_PIVOT_OFFSET_Y);

    const targetLeftX = stageRect.width * 0.31;
    const targetRightX = stageRect.width * 0.69;

    const dxLeft = Math.max(24, targetLeftX - FIXTURE_PIVOT_OFFSET_X);
    const dxRight = Math.max(24, stageRect.width - FIXTURE_PIVOT_OFFSET_X - targetRightX);

    const leftAngle = -((Math.atan2(dxLeft, dy) * 180) / Math.PI);
    const rightAngle = (Math.atan2(dxRight, dy) * 180) / Math.PI;

    const leftDist = Math.hypot(dxLeft, dy) + 38;
    const rightDist = Math.hypot(dxRight, dy) + 38;

    setBeamGeometry({
      leftAngle,
      rightAngle,
      leftScaleY: Math.min(1.25, Math.max(0.32, leftDist / BASE_BEAM_HEIGHT)),
      rightScaleY: Math.min(1.25, Math.max(0.32, rightDist / BASE_BEAM_HEIGHT)),
    });
  }, [activeFieldKey]);

  useLayoutEffect(() => {
    measureActiveField();
  }, [measureActiveField]);

  useEffect(() => {
    const stageEl = beamStageRef.current;
    if (!stageEl || !activeFieldKey || typeof ResizeObserver === 'undefined') {
      return;
    }
    const observer = new ResizeObserver(() => {
      measureActiveField();
    });
    observer.observe(stageEl);
    return () => observer.disconnect();
  }, [activeFieldKey, measureActiveField]);

  const handleFocusCapture = useCallback(
    (e: FocusEvent<HTMLDivElement>) => {
      const target = e.target as HTMLElement | null;
      const fieldWrapper = target?.closest<HTMLElement>('[data-spotlight-field]');
      const key = fieldWrapper?.getAttribute('data-spotlight-field') ?? null;
      if (key) {
        setActiveField(key);
      }
    },
    [setActiveField]
  );

  const handleBlurCapture = useCallback(
    (e: FocusEvent<HTMLDivElement>) => {
      const nextTarget = e.relatedTarget as HTMLElement | null;
      const rootEl = stageRootRef.current;
      if (nextTarget && rootEl?.contains(nextTarget)) {
        const nextField = nextTarget.closest<HTMLElement>('[data-spotlight-field]');
        if (nextField) {
          return;
        }
      }
      setActiveField(null);
    },
    [setActiveField]
  );

  const accentTone: 'default' | 'error' | 'success' =
    effectiveStatus === 'error'
      ? 'error'
      : effectiveStatus === 'success'
        ? 'success'
        : 'default';

  const beamOpacity =
    effectiveStatus === 'submitting'
      ? SPOTLIGHT_FORM_MOTION.opacity.submittingBeam
      : 1;

  const dimSecondarySections = stageLit;
  const ctaIlluminated = !stageLit || isReady || effectiveStatus === 'submitting';

  const contextValue = useMemo<SpotlightFormContextValue>(
    () => ({
      stageLit,
      activeFieldKey,
      isSwitchingField,
      status: effectiveStatus,
      reducedMotion: prefersReducedMotion,
    }),
    [activeFieldKey, effectiveStatus, isSwitchingField, prefersReducedMotion, stageLit]
  );

  return (
    <SpotlightFormContext.Provider value={contextValue}>
      <motion.div
        initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={
          prefersReducedMotion
            ? { duration: 0 }
            : {
                duration: SPOTLIGHT_FORM_MOTION.durations.cardEnter,
                ease: SPOTLIGHT_FORM_MOTION.easeExpo,
              }
        }
        className={className}
      >
        <div ref={shakeScope}>
          <Card
            tone={cardTone}
            padding="none"
            className={`relative overflow-hidden p-5 sm:p-8 ${cardClassName}`}
          >
            <div
              ref={stageRootRef}
              onFocusCapture={handleFocusCapture}
              onBlurCapture={handleBlurCapture}
              className="relative"
            >
              {/* Shared outer-card-corner stage layer for spotlight fixtures and beams */}
              <div
                ref={beamStageRef}
                aria-hidden="true"
                className="pointer-events-none absolute -inset-5 sm:-inset-8 overflow-hidden rounded-2xl"
              >
                <StudioSpotlightFixture
                  side="left"
                  active={stageLit}
                  angleDeg={stageLit ? beamGeometry.leftAngle : DEFAULT_REST_GEOMETRY.leftAngle}
                  accentTone={accentTone}
                  reducedMotion={prefersReducedMotion}
                />
                <StudioSpotlightFixture
                  side="right"
                  active={stageLit}
                  angleDeg={stageLit ? beamGeometry.rightAngle : DEFAULT_REST_GEOMETRY.rightAngle}
                  accentTone={accentTone}
                  reducedMotion={prefersReducedMotion}
                />
                <VolumetricBeam
                  side="left"
                  active={stageLit}
                  beamOpacity={beamOpacity}
                  angleDeg={stageLit ? beamGeometry.leftAngle : DEFAULT_REST_GEOMETRY.leftAngle}
                  scaleY={beamGeometry.leftScaleY}
                  accentTone={accentTone}
                  reducedMotion={prefersReducedMotion}
                />
                <VolumetricBeam
                  side="right"
                  active={stageLit}
                  beamOpacity={beamOpacity}
                  angleDeg={stageLit ? beamGeometry.rightAngle : DEFAULT_REST_GEOMETRY.rightAngle}
                  scaleY={beamGeometry.rightScaleY}
                  accentTone={accentTone}
                  reducedMotion={prefersReducedMotion}
                />
              </div>

              {/* Card Content Layout */}
              <div className="relative z-10 space-y-6 pt-3 sm:pt-2">
                {header && (
                  <motion.div
                    initial={false}
                    animate={{
                      opacity: dimSecondarySections
                        ? SPOTLIGHT_FORM_MOTION.opacity.headerDimmed
                        : 1,
                    }}
                    whileHover={dimSecondarySections ? { opacity: 0.92 } : undefined}
                    transition={
                      prefersReducedMotion
                        ? { duration: 0 }
                        : {
                            duration: SPOTLIGHT_FORM_MOTION.durations.dim,
                            ease: SPOTLIGHT_FORM_MOTION.easeSweep,
                          }
                    }
                  >
                    {header}
                  </motion.div>
                )}

                {topSlot && (
                  <motion.div
                    initial={false}
                    animate={{
                      opacity: dimSecondarySections
                        ? SPOTLIGHT_FORM_MOTION.opacity.fieldDimmed
                        : 1,
                    }}
                    whileHover={dimSecondarySections ? { opacity: 0.95 } : undefined}
                    transition={
                      prefersReducedMotion
                        ? { duration: 0 }
                        : {
                            duration: SPOTLIGHT_FORM_MOTION.durations.dim,
                            ease: SPOTLIGHT_FORM_MOTION.easeSweep,
                          }
                    }
                  >
                    {topSlot}
                  </motion.div>
                )}

                {feedbackSlot && (
                  <motion.div
                    initial={prefersReducedMotion ? false : { opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={
                      prefersReducedMotion
                        ? { duration: 0 }
                        : {
                            duration: SPOTLIGHT_FORM_MOTION.durations.feedbackEnter,
                            ease: SPOTLIGHT_FORM_MOTION.easeExpo,
                          }
                    }
                  >
                    {feedbackSlot}
                  </motion.div>
                )}

                {children && (
                  <form
                    id={formId}
                    onSubmit={onSubmit}
                    noValidate={noValidate}
                    aria-label={ariaLabel}
                    className="space-y-4"
                  >
                    {children}

                    {submitSlot && (
                      <motion.div
                        className="relative pt-1"
                        initial={false}
                        animate={{
                          opacity: ctaIlluminated ? 1 : SPOTLIGHT_FORM_MOTION.opacity.ctaDimmed,
                          scale: !prefersReducedMotion && !ctaIlluminated ? 0.992 : 1,
                        }}
                        transition={
                          prefersReducedMotion
                            ? { duration: 0 }
                            : {
                                duration: SPOTLIGHT_FORM_MOTION.durations.ctaReady,
                                ease: SPOTLIGHT_FORM_MOTION.easeExpo,
                              }
                        }
                      >
                        {submitSlot}
                      </motion.div>
                    )}
                  </form>
                )}

                {footer && (
                  <motion.div
                    initial={false}
                    animate={{
                      opacity: dimSecondarySections
                        ? SPOTLIGHT_FORM_MOTION.opacity.headerDimmed
                        : 1,
                    }}
                    whileHover={dimSecondarySections ? { opacity: 0.95 } : undefined}
                    transition={
                      prefersReducedMotion
                        ? { duration: 0 }
                        : {
                            duration: SPOTLIGHT_FORM_MOTION.durations.dim,
                            ease: SPOTLIGHT_FORM_MOTION.easeSweep,
                          }
                    }
                  >
                    {footer}
                  </motion.div>
                )}
              </div>
            </div>
          </Card>
        </div>
      </motion.div>
    </SpotlightFormContext.Provider>
  );
}
