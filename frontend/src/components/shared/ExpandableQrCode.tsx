import { useEffect, useId, useState } from "react";
import { createPortal } from "react-dom";
import QRCode from "qrcode";
import { Copy, ExternalLink, Maximize2, QrCode, X } from "lucide-react";

type ExpandableQrCodeProps = {
  value: string;
  alt: string;
  sizeClassName?: string;
  loading?: boolean;
  loadingText?: string;
  emptyText?: string;
  modalTitle?: string;
  modalDescription?: string;
  onCopy?: () => void;
  openHref?: string;
};

/**
 * Renders a crisp local QR code that can be scanned directly at thumbnail size
 * and clicked to open an enlarged high-contrast modal for easier scanning.
 */
export function ExpandableQrCode({
  value,
  alt,
  sizeClassName = "size-28",
  loading = false,
  loadingText = "Đang tạo QR...",
  emptyText = "Chưa có QR",
  modalTitle = "Mã QR kết nối camera giám sát",
  modalDescription = "Dùng camera điện thoại quét mã QR bên dưới để mở trang camera giám sát trực tiếp.",
  onCopy,
  openHref,
}: ExpandableQrCodeProps) {
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [generating, setGenerating] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const titleId = useId();

  useEffect(() => {
    if (!value) {
      setQrDataUrl("");
      setGenerating(false);
      return;
    }
    let cancelled = false;
    setGenerating(true);
    QRCode.toDataURL(value, {
      width: 512,
      margin: 2,
      errorCorrectionLevel: "M",
      color: { dark: "#000000", light: "#ffffff" },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl("");
      })
      .finally(() => {
        if (!cancelled) setGenerating(false);
      });
    return () => {
      cancelled = true;
    };
  }, [value]);

  useEffect(() => {
    if (!modalOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setModalOpen(false);
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [modalOpen]);

  const showPlaceholder = loading || generating || !qrDataUrl;

  return (
    <>
      {showPlaceholder ? (
        <div
          className={`${sizeClassName} shrink-0 rounded-xl border border-slate-200 bg-white p-1.5 flex items-center justify-center text-center shadow-2xs`}
        >
          <span className="text-[11px] text-slate-400 px-1">
            {loading || generating ? loadingText : emptyText}
          </span>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          aria-label={`${alt} — Nhấn để phóng to mã QR`}
          title="Nhấn để phóng to mã QR"
          className={`${sizeClassName} group relative shrink-0 rounded-xl border border-slate-200 bg-white p-1.5 flex items-center justify-center shadow-2xs transition-all hover:border-[var(--color-primary)] hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--color-primary)] cursor-zoom-in`}
        >
          <img
            src={qrDataUrl}
            alt={alt}
            className="size-full object-contain rounded-lg"
          />
          <span
            aria-hidden="true"
            className="absolute -bottom-1.5 -right-1.5 grid size-6 place-items-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-xs transition-colors group-hover:border-[var(--color-primary)] group-hover:text-[var(--color-primary)]"
          >
            <Maximize2 className="size-3" />
          </span>
        </button>
      )}

      {modalOpen &&
        qrDataUrl &&
        createPortal(
          <div
            data-proctor-allowed="true"
            role="presentation"
            onClick={() => setModalOpen(false)}
            className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm"
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby={titleId}
              onClick={(event) => event.stopPropagation()}
              className="relative w-full max-w-md rounded-3xl border border-[var(--color-border-default)] bg-white p-6 shadow-2xl"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-blue-50 text-[var(--color-primary)] border border-blue-100">
                    <QrCode className="size-4.5" aria-hidden="true" />
                  </span>
                  <h2 id={titleId} className="text-base font-bold text-slate-900">
                    {modalTitle}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  aria-label="Đóng"
                  className="grid size-8 shrink-0 place-items-center rounded-full text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 cursor-pointer"
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              </div>

              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                {modalDescription}
              </p>

              <div className="mt-5 flex justify-center">
                <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-xs">
                  <img
                    src={qrDataUrl}
                    alt={alt}
                    className="size-72 sm:size-80 object-contain"
                  />
                </div>
              </div>

              {(onCopy || openHref) && (
                <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                  {onCopy && (
                    <button
                      type="button"
                      onClick={onCopy}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <Copy className="size-3.5 text-slate-500" aria-hidden="true" />
                      Sao chép liên kết
                    </button>
                  )}
                  {openHref && (
                    <a
                      href={openHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-slate-100 px-3 text-xs font-semibold text-slate-800 hover:bg-slate-200 transition-colors"
                    >
                      <ExternalLink className="size-3.5 text-slate-600" aria-hidden="true" />
                      Mở link camera
                    </a>
                  )}
                </div>
              )}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

