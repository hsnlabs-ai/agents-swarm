import React, { useEffect, useRef } from "react";

interface HiveModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}

export const HiveModal: React.FC<HiveModalProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  children,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) {
      if (typeof dialog.showModal === "function") {
        dialog.showModal();
      } else {
        dialog.setAttribute("open", "true");
      }
    } else if (!isOpen && dialog.open) {
      if (typeof dialog.close === "function") {
        dialog.close();
      } else {
        dialog.removeAttribute("open");
      }
    }
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <dialog
      ref={dialogRef}
      className="hive-chamber-dialog"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) {
          onClose();
        }
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: "1rem",
          borderBottom: "1px solid var(--line-strong)",
          paddingBottom: "0.85rem",
          marginBottom: "1rem",
        }}
      >
        <div>
          <h2
            style={{
              margin: 0,
              fontFamily: "var(--font-display)",
              fontSize: "1.8rem",
              fontWeight: 400,
            }}
          >
            {title}
          </h2>
          {subtitle && (
            <p
              style={{
                margin: "0.25rem 0 0",
                fontSize: "0.84rem",
                color: "var(--ink2)",
              }}
            >
              {subtitle}
            </p>
          )}
        </div>
        <button type="button" className="hf-btn" onClick={onClose}>
          ✕ Fechar (ESC)
        </button>
      </div>
      <div>{children}</div>
    </dialog>
  );
};
