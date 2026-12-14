import ItzLogo from "./ItzLogo";

type ItzLoadingScreenProps = {
  label?: string;
  fading?: boolean;
};

/** Layar loading/splash terpusat dengan logo ITZ AI dan teks di bawahnya. */
export default function ItzLoadingScreen({ label, fading = false }: ItzLoadingScreenProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label || "Memuat ITZ AI"}
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#05060a] text-[#f8fafc] transition-opacity duration-300 ease-out ${
        fading ? "pointer-events-none opacity-0" : "opacity-100"
      }`}
    >
      <div className="flex flex-col items-center">
        <ItzLogo size={56} className="shrink-0" />
        <span className="mt-4 text-[13px] font-semibold uppercase tracking-[0.26em] text-white/90">
          ITZ AI
        </span>
        <div aria-hidden className="mt-4 h-[2px] w-24 overflow-hidden rounded-full bg-white/[0.08]">
          <div className="itz-loader-bar h-full w-1/2 rounded-full bg-[#7dd3fc]" />
        </div>
        {label && <span className="mt-3 text-[12px] tracking-[0.04em] text-white/45">{label}</span>}
      </div>
    </div>
  );
}
