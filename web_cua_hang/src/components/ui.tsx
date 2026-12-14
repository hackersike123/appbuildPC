import { useEffect, useRef, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Check, ChevronRight, LoaderCircle, X } from "lucide-react";
import type { Seller } from "../types";

export function Avatar({
  person,
  size = "normal",
}: {
  person: Pick<Seller, "initials" | "color">;
  size?: "small" | "normal" | "large";
}) {
  return <span className={`avatar avatar-${person.color} avatar-${size}`}>{person.initials}</span>;
}

export function Modal({
  title,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const dialog = ref.current;
    const focusable = () =>
      Array.from(
        dialog?.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not(:disabled), select, textarea, a[href], [tabindex="0"]',
        ) || [],
      );
    focusable()[0]?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeRef.current();
      if (event.key === "Tab") {
        const items = focusable();
        const first = items[0],
          last = items[items.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener("keydown", onKey);
      previous?.focus();
    };
  }, []);
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={ref}
        className={`modal ${wide ? "modal-wide" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
      >
        <div className="modal-heading">
          <h2 id="modal-title">{title}</h2>
          <button className="icon-button" onClick={onClose} aria-label="Đóng cửa sổ">
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Breadcrumb({ items }: { items: { label: string; href?: string }[] }) {
  return (
    <nav className="breadcrumb" aria-label="Đường dẫn">
      <a href="#/">Trang chủ</a>
      {items.map((item, index) => (
        <span key={index}>
          <ChevronRight size={13} />
          {item.href ? (
            <a href={item.href}>{item.label}</a>
          ) : (
            <span aria-current="page">{item.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}

export function PageHeading({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {children && <div className="heading-actions">{children}</div>}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <div className="empty-icon">{icon}</div>
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  );
}

export function Field({
  label,
  required,
  error,
  hint,
  children,
  htmlFor,
}: {
  label: string;
  required?: boolean;
  error?: string;
  hint?: string;
  children: ReactNode;
  htmlFor?: string;
}) {
  return (
    <div className={`field ${error ? "field-error" : ""}`}>
      <label htmlFor={htmlFor}>
        {label}
        {required && <span className="required"> *</span>}
      </label>
      {children}
      {error ? (
        <span className="field-message" role="alert">
          {error}
        </span>
      ) : (
        hint && <span className="field-hint">{hint}</span>
      )}
    </div>
  );
}

export function Spinner({ label = "Đang xử lý" }: { label?: string }) {
  return (
    <>
      <LoaderCircle className="spin" size={16} />
      <span>{label}</span>
    </>
  );
}

export function StepIndicator({ current, labels }: { current: number; labels: string[] }) {
  return (
    <ol className="step-list">
      {labels.map((label, index) => (
        <li
          key={label}
          className={index + 1 === current ? "active" : index + 1 < current ? "complete" : ""}
        >
          <span className="step-number">
            {index + 1 < current ? <Check size={16} /> : `0${index + 1}`}
          </span>
          <div>
            <span className="step-caption">BƯỚC {index + 1}</span>
            <strong>{label}</strong>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function BackLink({
  href = "#/cho-pc",
  label = "Quay lại chợ PC",
}: {
  href?: string;
  label?: string;
}) {
  return (
    <a className="back-link" href={href}>
      <ArrowLeft size={16} />
      {label}
    </a>
  );
}

export function TextLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a className="text-link" href={href}>
      {children}
      <ArrowRight size={16} />
    </a>
  );
}
