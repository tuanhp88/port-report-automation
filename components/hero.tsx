"use client";

import { useEffect, useMemo, useState } from "react";
import { Pill } from "./pill";

type FileState = KhpFileState;
type RunStatus = "idle" | "detecting" | "running" | "done" | "error";
type ThemeMode = "dark" | "light";
type ReportType = "khp" | "total";
type HeroView = "landing" | "workspace";
type FilterKey = "surchargeLift" | "layNguyen" | "haBai" | "capRong" | "traRong" | "shipsidePtgn";

const filterLabels: { key: FilterKey; label: string; hint: string }[] = [
  { key: "surchargeLift", label: "Phụ thu nâng hạ", hint: "Mỗi dòng một tên cũ/mới cần loại khỏi dịch vụ" },
  { key: "layNguyen", label: "Lấy nguyên / nâng hàng", hint: "Các tên được tính vào lấy nguyên/nâng hàng" },
  { key: "haBai", label: "Hạ bãi / hạ hàng", hint: "Các tên được tính vào hạ bãi/hạ hàng" },
  { key: "capRong", label: "Cấp rỗng / nâng rỗng", hint: "Các tên được tính vào cấp/nâng rỗng" },
  { key: "traRong", label: "Trả rỗng / hạ rỗng", hint: "Các tên được tính vào trả/hạ rỗng" },
  { key: "shipsidePtgn", label: "Bãi salan", hint: "Từ lọc trong cột PTGN để đưa vào shipside" },
];

const GauTitle = ({ idPrefix }: { idPrefix: string }) => (
  <svg className="gau-svg gau-svg-stacked" viewBox="0 0 310 135" role="img" aria-label="GẤU" preserveAspectRatio="xMidYMid meet">
    <defs>
      <linearGradient id={`${idPrefix}-gau-rainbow`} x1="-1" x2="0" y1="0" y2="0" spreadMethod="repeat">
        <stop offset="0%" stopColor="#ff003c" />
        <stop offset="14%" stopColor="#ff8a00" />
        <stop offset="28%" stopColor="#ffe600" />
        <stop offset="42%" stopColor="#00ff6a" />
        <stop offset="56%" stopColor="#00c8ff" />
        <stop offset="70%" stopColor="#3b5bff" />
        <stop offset="84%" stopColor="#b000ff" />
        <stop offset="100%" stopColor="#ff003c" />
        <animate attributeName="x1" values="-1;0" dur="2.8s" repeatCount="indefinite" />
        <animate attributeName="x2" values="0;1" dur="2.8s" repeatCount="indefinite" />
      </linearGradient>
      <linearGradient id={`${idPrefix}-gau-light`} x1="0" x2="1" y1="0" y2="0">
        <stop offset="0" stopColor="rgba(255,255,255,0)" />
        <stop offset="0.48" stopColor="rgba(255,255,255,0.42)" />
        <stop offset="0.62" stopColor="rgba(255,255,255,0)" />
      </linearGradient>
    </defs>
    <text className="gau-svg-fill" x="155" y="122" textAnchor="middle" textLength="300" lengthAdjust="spacingAndGlyphs" fill={`url(#${idPrefix}-gau-rainbow)`}>GẤU</text>
    <text className="gau-svg-light" x="155" y="122" textAnchor="middle" textLength="300" lengthAdjust="spacingAndGlyphs" fill={`url(#${idPrefix}-gau-light)`}>GẤU</text>
  </svg>
);

const inputSlots = [
  { key: "vtos_service_gal", label: "VTOS dịch vụ GAL", group: "VTOS" },
  { key: "vtos_service_nhi", label: "VTOS dịch vụ NHI", group: "VTOS" },
  { key: "vtos_dong_rut_gal", label: "VTOS đóng/rút GAL", group: "VTOS" },
  { key: "vtos_dong_rut_nhi", label: "VTOS đóng/rút NHI", group: "VTOS" },
  { key: "vtos_nang_ha_gal", label: "VTOS nâng/hạ GAL", group: "VTOS" },
  { key: "vtos_nang_ha_nhi", label: "VTOS nâng/hạ NHI", group: "VTOS" },
];

const autoSmpCatosSlots = [
  { key: "smp", label: "Dữ liệu SMP" },
  { key: "catos_nang_hang", label: "CATOS nâng hàng" },
  { key: "catos_ha_hang", label: "CATOS hạ hàng" },
  { key: "catos_dich_vu", label: "CATOS dịch vụ" },
];
const autoSmpCatosKeys = autoSmpCatosSlots.map((slot) => slot.key);

const rotatingLines = [
  "Tự nhận diện SMP/CATOS theo cấu trúc file, không đoán theo tên",
  "File chưa chọn sẽ được tính là 0",
  "Chỉ nhận file XLSX",
  "Đọc Unicode UTF-8, không cần mở Excel",
  "File tạm được dọn tự động sau khi xử lý",
];

function defaultOutputName(reportType: ReportType = "khp") {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const prefix = reportType === "total" ? "BAO CAO TONG" : "Bao cao san luong KHP";
  return `${prefix} - ${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}-${pad(d.getMinutes())}.xlsx`;
}

function reportModeText(reportType: ReportType) {
  return reportType === "total" ? "Báo cáo tổng" : "Báo cáo KHP";
}

export function Hero({ initialReportType = "khp" }: { initialReportType?: ReportType }) {
  const [hovering, setHovering] = useState(false);
  const [lineIndex, setLineIndex] = useState(0);
  const [files, setFiles] = useState<Record<string, FileState>>({});
  const [status, setStatus] = useState<RunStatus>("idle");
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState("Sẵn sàng");
  const [errors, setErrors] = useState<string[]>([]);
  const [lastResult, setLastResult] = useState<KhpHistoryRecord | null>(null);
  const [history, setHistory] = useState<KhpHistoryRecord[]>([]);
  const [theme, setTheme] = useState<ThemeMode>("dark");
  const [glassOpacity, setGlassOpacity] = useState(74);
  const [autoDetecting, setAutoDetecting] = useState(false);
  const [autoDetectingNames, setAutoDetectingNames] = useState<string[]>([]);
  const [view, setView] = useState<HeroView>("landing");
  const [selectedReportType, setSelectedReportType] = useState<ReportType>(initialReportType);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [confirmFiltersOpen, setConfirmFiltersOpen] = useState(false);
  const [filterSaveState, setFilterSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [dirtyFilterKeys, setDirtyFilterKeys] = useState<FilterKey[]>([]);
  const [savedFilterKeys, setSavedFilterKeys] = useState<FilterKey[]>([]);
  const [filterText, setFilterText] = useState<Record<FilterKey, string>>({
    surchargeLift: "",
    layNguyen: "",
    haBai: "",
    capRong: "",
    traRong: "",
    shipsidePtgn: "",
  });

  useEffect(() => {
    const savedTheme = window.localStorage.getItem("khp-theme") === "light" ? "light" : "dark";
    const savedGlassOpacity = Number(window.localStorage.getItem("khp-glass-opacity") || 74);
    setTheme(savedTheme);
    setGlassOpacity(Number.isFinite(savedGlassOpacity) ? Math.min(100, Math.max(0, savedGlassOpacity)) : 74);
    document.documentElement.dataset.theme = savedTheme;
    document.documentElement.style.setProperty("--glass-alpha", String((Number.isFinite(savedGlassOpacity) ? Math.min(100, Math.max(0, savedGlassOpacity)) : 74) / 100));

    const timer = window.setInterval(() => setLineIndex((current) => (current + 1) % rotatingLines.length), 2200);
    window.khpApi?.getHistory().then(setHistory).catch(() => undefined);
    window.khpApi?.getFilterConfig?.().then((config) => {
      const filters = config?.filters || {};
      setFilterText((current) => ({
        ...current,
        ...Object.fromEntries(filterLabels.map(({ key }) => [key, (filters[key] || []).join("\n")])) as Record<FilterKey, string>,
      }));
    }).catch(() => undefined);
    return () => window.clearInterval(timer);
  }, []);

  function toggleTheme() {
    setTheme((current) => {
      const next = current === "dark" ? "light" : "dark";
      document.documentElement.dataset.theme = next;
      window.localStorage.setItem("khp-theme", next);
      return next;
    });
  }

  function updateGlassOpacity(value: number) {
    const next = Math.min(100, Math.max(0, value));
    setGlassOpacity(next);
    document.documentElement.style.setProperty("--glass-alpha", String(next / 100));
    window.localStorage.setItem("khp-glass-opacity", String(next));
  }

  const inputs = useMemo(
    () => Object.fromEntries(Object.entries(files).filter(([, value]) => value?.path && !value.error).map(([key, value]) => [key, value.path])),
    [files],
  );
  const selectedCount = Object.keys(inputs).length;
  const autoSmpCatosCount = autoSmpCatosKeys.filter((key) => files[key]?.path && !files[key]?.error).length;
  const hasFileErrors = Object.values(files).some((file) => file.error);

  async function chooseFile(key: string) {
    const picked = await window.khpApi?.selectInputFile();
    if (!picked) return;
    setFiles((current) => ({ ...current, [key]: picked }));
    setErrors([]);
  }

  async function autoDetectSmpCatosFiles() {
    setErrors([]);
    try {
      const picked = await window.khpApi?.selectSmpCatosFiles?.();
      if (!picked?.length) return;
      setAutoDetectingNames(picked.map((file) => file.name));
      setAutoDetecting(true);
      const result = await window.khpApi?.autoDetectSmpCatosFiles?.(picked.map((file) => file.path));
      if (!result) return;
      setFiles((current) => ({ ...current, ...result.assigned }));
      const messages: string[] = [];
      const assignedCount = Object.keys(result.assigned || {}).length;
      messages.push(`Đã tự nhận diện ${assignedCount} file SMP/CATOS.`);
      if (result.unknown?.length) messages.push(`Chưa nhận diện được: ${result.unknown.join(", ")}`);
      if (result.duplicates?.length) messages.push(`Bỏ qua file trùng loại: ${result.duplicates.join(", ")}`);
      setErrors(result.unknown?.length || result.duplicates?.length ? messages : []);
    } catch (error) {
      setErrors([String(error)]);
    } finally {
      setAutoDetecting(false);
      setAutoDetectingNames([]);
    }
  }

  function clearAutoSmpCatosFiles() {
    setFiles((current) => {
      const next = { ...current };
      for (const key of ["smp", "catos_nang_hang", "catos_ha_hang", "catos_dich_vu"]) delete next[key];
      return next;
    });
    setErrors([]);
    setMessage("Đã xóa file SMP/CATOS");
  }

  function clearFile(key: string) {
    setFiles((current) => {
      const next = { ...current };
      delete next[key];
      return next;
    });
    setErrors([]);
  }

  function openWorkspace(reportType: ReportType) {
    setSelectedReportType(reportType);
    setIsTransitioning(true);
    window.setTimeout(() => {
      setView("workspace");
      setIsTransitioning(false);
      setMessage(`Đã vào chế độ ${reportModeText(reportType)}`);
    }, 420);
  }

  function filterPayload(): KhpFilterConfig {
    return {
      filters: Object.fromEntries(filterLabels.map(({ key }) => [key, filterText[key].split(/\r?\n|;/).map((x) => x.trim()).filter(Boolean)])),
    };
  }

  async function saveFilters() {
    try {
      setFilterSaveState("saving");
      const saved = await window.khpApi?.saveFilterConfig?.(filterPayload());
      if (saved?.filters) {
        setFilterText((current) => ({
          ...current,
          ...Object.fromEntries(filterLabels.map(({ key }) => [key, (saved.filters[key] || []).join("\n")])) as Record<FilterKey, string>,
        }));
      }
      setSavedFilterKeys(dirtyFilterKeys);
      setDirtyFilterKeys([]);
      setFilterSaveState("saved");
      setMessage("Đã lưu cấu hình lọc");
      window.setTimeout(() => setFilterSaveState("idle"), 2200);
    } catch {
      setFilterSaveState("error");
      setMessage("Không lưu được cấu hình lọc");
    }
  }

  async function resetFilters() {
    setFilterSaveState("saving");
    const saved = await window.khpApi?.resetFilterConfig?.();
    if (saved?.filters) {
      setFilterText((current) => ({
        ...current,
        ...Object.fromEntries(filterLabels.map(({ key }) => [key, (saved.filters[key] || []).join("\n")])) as Record<FilterKey, string>,
      }));
    }
    setDirtyFilterKeys([]);
    setSavedFilterKeys([]);
    setFilterSaveState("saved");
    setMessage("Đã khôi phục cấu hình mặc định");
    window.setTimeout(() => setFilterSaveState("idle"), 2200);
  }

  function goHome() {
    setIsTransitioning(true);
    window.setTimeout(() => {
      setView("landing");
      setIsTransitioning(false);
    }, 320);
  }

  async function runReport(reportType: ReportType = selectedReportType) {
    if (!window.khpApi) {
      setStatus("error");
      setErrors(["Chức năng offline chỉ chạy trong app .exe, không chạy trong trình duyệt web."]);
      return;
    }
    if (hasFileErrors) {
      setStatus("error");
      setErrors(["Một số file sai định dạng. Hãy xóa file đó hoặc chọn file hợp lệ."]);
      return;
    }
    const outputPath = await window.khpApi.selectOutputFile(defaultOutputName(reportType));
    if (!outputPath) return;

    setStatus("running");
    setProgress(3);
    setMessage("Bắt đầu xử lý...");
    setErrors([]);
    setLastResult(null);

    const unsubscribeProgress = window.khpApi.onReportProgress?.(({ percent, message }) => {
      setProgress(percent);
      setMessage(message);
    });

    try {
      const result = await window.khpApi.runReport({ outputPath, inputs, reportType });
      unsubscribeProgress?.();
      setProgress(100);
      setLastResult(result);
      const newHistory = await window.khpApi.getHistory();
      setHistory(newHistory);
      if (result.ok) {
        setStatus("done");
        setMessage("Hoàn tất");
      } else {
        setStatus("error");
        setMessage("Có lỗi cần xử lý");
        const parsedErrors = result.result?.errors?.map((e: KhpWorkerValidationError) => `${e.label || e.slot}: ${e.error}${e.missing ? ` (${e.missing.join(", ")})` : ""}`) || [result.error || result.stderr || "Lỗi không xác định"];
        setErrors(parsedErrors);
      }
    } catch (error) {
      unsubscribeProgress?.();
      setStatus("error");
      setMessage("Có lỗi cần xử lý");
      setErrors([String(error)]);
    }
  }

  return (
    <main className="relative min-h-svh overflow-x-hidden bg-background text-foreground">
      <div className="pointer-events-none bg-photo" style={{ backgroundImage: "url('./images/gau-bg.png')" }} />
      <div className="pointer-events-none fixed inset-0 theme-overlay" />

      <section className={`container relative z-10 flex min-h-svh flex-col pb-6 transition-all duration-500 md:pt-10 ${view === "landing" ? "justify-center pt-10" : "pt-24 md:pt-28"}`}>
        <div className={`transition-all duration-500 ${isTransitioning ? "pointer-events-none scale-[0.985] opacity-0 blur-md" : "opacity-100 blur-0"}`}>
          {view === "landing" ? (
            <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col items-center justify-center text-center">
              <Pill className="mb-4">TRUNG TÂM ĐIỀU HƯỚNG BÁO CÁO</Pill>
              <h1 className="vietnamese-display flex flex-col items-center text-4xl font-extrabold uppercase leading-none sm:text-6xl md:text-7xl">
                <span>BÁO CÁO</span>
                <GauTitle idPrefix="landing" />
              </h1>
              <div className="mx-auto mt-5 max-w-3xl text-sm font-bold uppercase tracking-[0.18em] theme-text-mid sm:text-base">
                Chọn nhánh làm việc để vào màn hình xử lý dữ liệu
              </div>
              <div className="vietnamese-kicker mx-auto mt-4 h-8 max-w-4xl overflow-hidden text-sm font-extrabold uppercase theme-text-mid sm:text-base">
                <span key={lineIndex} className="rotating-line inline-block">{rotatingLines[lineIndex]}</span>
              </div>

              <div className="landing-grid mt-10 grid w-full max-w-4xl gap-5 md:grid-cols-2">
                <button type="button" onClick={() => openWorkspace("total")} className="landing-portal group rounded-[2rem] border p-8 text-center theme-panel">
                  <div className="text-3xl font-black uppercase theme-text-strong sm:text-4xl">Mở báo cáo tổng</div>
                </button>

                <button type="button" onClick={() => openWorkspace("khp")} className="landing-portal group rounded-[2rem] border p-8 text-center theme-panel">
                  <div className="text-3xl font-black uppercase theme-text-strong sm:text-4xl">Mở báo cáo KHP</div>
                </button>
              </div>

              <div className="mx-auto mt-8 flex max-w-xl flex-wrap items-center justify-center gap-3 rounded-full border px-4 py-2.5 theme-panel">
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="action-button rounded-full border px-5 py-2.5 text-xs font-black uppercase tracking-[0.16em] theme-panel theme-text-mid"
                >
                  Giao diện: {theme === "dark" ? "Tối" : "Sáng"}
                </button>
                <label className="flex items-center gap-3 text-xs font-black uppercase tracking-[0.12em] theme-text-mid">
                  Độ trong suốt
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={glassOpacity}
                    onChange={(event) => updateGlassOpacity(Number(event.target.value))}
                    className="w-36 accent-sky-300"
                  />
                  <span className="w-9 text-right theme-text-strong">{glassOpacity}%</span>
                </label>
              </div>
            </div>
          ) : (
            <>
              <div className={`mx-auto w-full max-w-6xl text-center transition duration-500 ${status === "running" ? "opacity-35 blur-[1px] grayscale" : ""}`}>
                <div className="mb-4 flex flex-wrap items-center justify-center gap-3">
                  <button type="button" onClick={goHome} className="action-button rounded-full border px-4 py-2 text-xs font-black uppercase tracking-[0.16em] theme-panel theme-text-mid">
                    ← Trang chủ
                  </button>
                  <Pill>{reportModeText(selectedReportType)}</Pill>
                </div>
                <h1 className="vietnamese-display flex flex-col items-center text-4xl font-extrabold uppercase leading-none sm:text-6xl md:text-7xl">
                  <span>BÁO CÁO</span>
                  <GauTitle idPrefix="workspace" />
                </h1>
                <div className="mx-auto mt-4 flex max-w-xl flex-wrap items-center justify-center gap-3 rounded-full border px-4 py-2.5 theme-panel">
                  <button
                    type="button"
                    onClick={toggleTheme}
                    className="action-button rounded-full border px-5 py-2.5 text-xs font-black uppercase tracking-[0.16em] theme-panel theme-text-mid"
                  >
                    Giao diện: {theme === "dark" ? "Tối" : "Sáng"}
                  </button>
                  <label className="flex items-center gap-3 text-xs font-black uppercase tracking-[0.12em] theme-text-mid">
                    Độ trong suốt
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={glassOpacity}
                      onChange={(event) => updateGlassOpacity(Number(event.target.value))}
                      className="w-36 accent-sky-300"
                    />
                    <span className="w-9 text-right theme-text-strong">{glassOpacity}%</span>
                  </label>
                </div>
                <div className="vietnamese-kicker mx-auto mt-4 h-8 max-w-4xl overflow-hidden text-sm font-extrabold uppercase theme-text-mid sm:text-base">
                  <span key={lineIndex} className="rotating-line inline-block">{rotatingLines[lineIndex]}</span>
                </div>
              </div>

              <div className="mt-6 grid flex-1 gap-4 lg:grid-cols-[1.15fr_0.85fr]">
                <div className={`rounded-3xl border p-4 theme-panel transition duration-500 ${status === "running" ? "opacity-35 blur-[1px] grayscale" : ""}`}>
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="text-left text-sm font-black uppercase tracking-[0.16em] theme-text-mid">7 nhóm dữ liệu đầu vào</div>
                    <div className="text-sm font-bold uppercase tracking-[0.12em] theme-text-soft">Đã chọn {selectedCount}/10 file</div>
                  </div>
                  <div className="grid gap-2">
                    <div className={`file-row grid grid-cols-[42px_1fr_auto] items-start gap-3 rounded-2xl border px-4 py-4 text-left ${autoSmpCatosCount > 0 ? "theme-card-ready" : "theme-card-empty"}`}>
                      <div className="pt-1 text-sm font-black theme-text-soft">01</div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-black uppercase tracking-[0.08em] theme-text-strong">Tải file SMP/CATOS để tự nhận diện</span>
                          <span className="rounded-full border px-2.5 py-1 text-xs font-bold theme-panel theme-text-soft">SMP/CATOS</span>
                          {autoSmpCatosCount === 4 && <span className="file-row-ready-dot text-xs font-black">● ĐÃ ĐỦ 4 FILE</span>}
                          {autoDetecting && <span className="animate-pulse rounded-full border border-sky-300/60 px-2 py-0.5 text-[10px] font-black text-sky-300 shadow-[0_0_14px_rgba(56,189,248,0.45)]">ĐÃ NHẬN FILE {autoDetectingNames.join(", ")}... ĐANG NHẬN DIỆN LOẠI FILE</span>}
                        </div>
                        <div className="mt-2 grid gap-1.5">
                          {autoSmpCatosSlots.map((slot) => {
                            const file = files[slot.key];
                            const ready = file?.path && !file.error;
                            return (
                              <div key={slot.key} className={`grid grid-cols-[26px_170px_1fr] items-center gap-2 rounded-xl border px-3 py-2 text-sm ${ready ? "theme-card-ready" : "theme-card-empty"}`}>
                                <span className={ready ? "file-row-ready-dot font-black" : "theme-text-faint"}>{ready ? "✓" : "☐"}</span>
                                <span className="font-bold theme-text-strong">{slot.label}</span>
                                <span className={`truncate ${ready ? "theme-text-mid" : "theme-text-faint"}`}>{ready ? file.name : "Chưa nhận diện"}</span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <button className="action-button rounded-xl border px-3 py-2 text-sm font-bold uppercase theme-panel theme-text-mid disabled:opacity-50" onClick={autoDetectSmpCatosFiles} disabled={autoDetecting || status === "running"}>Chọn file</button>
                        {autoSmpCatosCount > 0 && <button className="rounded-xl border px-3 py-2 text-sm font-bold uppercase theme-panel theme-text-soft hover:border-red-300/50 hover:text-red-400" onClick={clearAutoSmpCatosFiles}>Xóa</button>}
                      </div>
                    </div>
                    {inputSlots.map((slot, index) => {
                      const file = files[slot.key];
                      const state = file?.error ? "error" : file ? "ready" : "empty";
                      return (
                        <div key={slot.key} className={`file-row grid grid-cols-[42px_1fr_auto] items-center gap-3 rounded-2xl border px-4 py-3 text-left ${state === "error" ? "border-red-400/60 bg-red-500/12" : state === "ready" ? "theme-card-ready" : "theme-card-empty"}`}>
                          <div className="text-sm font-black theme-text-soft">{String(index + 2).padStart(2, "0")}</div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-black uppercase tracking-[0.08em] theme-text-strong">{slot.label}</span>
                              {state === "ready" && <span className="file-row-ready-dot text-xs font-black">● ĐÃ CHỌN</span>}
                              <span className="rounded-full border px-2.5 py-1 text-xs font-bold theme-panel theme-text-soft">{slot.group}</span>
                            </div>
                            <div className={`mt-1 truncate text-sm ${state === "error" ? "warning-list" : state === "ready" ? "theme-text-mid" : "theme-text-faint"}`}>
                              {state === "error" ? file.error : state === "ready" ? file.name : "Chưa chọn — tính là 0"}
                            </div>
                          </div>
                          <div className="flex gap-2">
                            <button className="action-button rounded-xl border px-3 py-2 text-sm font-bold uppercase theme-panel theme-text-mid" onClick={() => chooseFile(slot.key)}>Chọn</button>
                            {file && <button className="rounded-xl border px-3 py-2 text-sm font-bold uppercase theme-panel theme-text-soft hover:border-red-300/50 hover:text-red-400" onClick={() => clearFile(slot.key)}>Xóa</button>}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-col gap-3">
                  <div className={`rounded-3xl border p-5 text-left theme-panel transition duration-500 ${status === "running" ? "scale-[1.02] border-sky-300/70 shadow-[0_0_35px_rgba(56,189,248,0.35)]" : ""}`}>
                    <div className="flex items-center justify-between gap-3">
                      <div className="text-sm font-black uppercase tracking-[0.16em] theme-text-mid">Đang xử lý</div>
                      <div className="rounded-full border px-3 py-1 text-[10px] font-black uppercase tracking-[0.16em] theme-panel theme-text-soft">Mặc định: {reportModeText(selectedReportType)}</div>
                    </div>
                    <div className="mt-3 h-4 overflow-hidden rounded-full border border-sky-300/40 bg-black/20">
                      <div className={`h-full rounded-full bg-gradient-to-r from-emerald-400 via-sky-300 to-fuchsia-400 transition-all duration-500 ${status === "running" ? "animate-pulse" : ""}`} style={{ width: `${progress}%`, boxShadow: status === "running" ? "0 0 18px rgba(56,189,248,0.75)" : undefined }} />
                    </div>
                    <div className="mt-3 text-base font-black uppercase theme-text-strong">{message}</div>
                    <div className="mt-1 text-sm theme-text-soft">File mẫu đi kèm phần mềm. File tạm sẽ được xóa sau khi xử lý.</div>
                    <button className={`action-button mt-5 w-full rounded-2xl border px-4 py-3 text-sm font-black uppercase tracking-[0.14em] theme-panel disabled:opacity-50 ${selectedReportType === "khp" ? "landing-portal-active theme-text-strong" : "theme-text-mid"}`} onMouseEnter={() => setHovering(true)} onMouseLeave={() => setHovering(false)} onClick={() => runReport("khp")} disabled={status === "running" || autoDetecting}>
                      [{status === "running" && selectedReportType === "khp" ? "Đang chạy" : "Tạo báo cáo KHP"}]
                    </button>
                    <button className={`action-button mt-3 w-full rounded-2xl border px-4 py-3 text-sm font-black uppercase tracking-[0.14em] theme-panel disabled:opacity-50 ${selectedReportType === "total" ? "landing-portal-active theme-text-strong" : "theme-text-mid"}`} onClick={() => runReport("total")} disabled={status === "running" || autoDetecting}>
                      [{status === "running" && selectedReportType === "total" ? "Đang chạy" : "Xuất báo cáo tổng"}]
                    </button>
                    <button className="action-button mt-3 w-full rounded-2xl border px-4 py-3 text-sm font-black uppercase tracking-[0.14em] theme-panel theme-text-mid disabled:opacity-50" onClick={() => showFilters ? setShowFilters(false) : setConfirmFiltersOpen(true)} disabled={status === "running"}>
                      [{showFilters ? "Ẩn cấu hình lọc" : "Cấu hình lọc"}]
                    </button>
                    {showFilters && (
                      <div className="mt-3 rounded-2xl border p-3 theme-card-empty">
                        <div className="text-xs font-black uppercase tracking-[0.14em] theme-text-mid">Mỗi dòng là một tên cũ/mới đều được tính</div>
                        <div className="mt-3 grid gap-3">
                          {filterLabels.map(({ key, label, hint }) => (
                            <label key={key} className={`block rounded-xl border p-2 transition ${savedFilterKeys.includes(key) ? "border-emerald-300/70 bg-emerald-400/10 shadow-[0_0_18px_rgba(52,211,153,0.22)]" : "border-transparent"}`}>
                              <span className="text-xs font-black uppercase theme-text-strong">{label}</span>
                              <span className="ml-2 text-[11px] theme-text-faint">{hint}</span>
                              <textarea
                                className="mt-1 min-h-16 w-full rounded-xl border bg-black/20 px-3 py-2 text-sm outline-none theme-text-mid"
                                value={filterText[key]}
                                onChange={(event) => {
                                  setDirtyFilterKeys((current) => current.includes(key) ? current : [...current, key]);
                                  setSavedFilterKeys((current) => current.filter((item) => item !== key));
                                  setFilterSaveState("idle");
                                  setFilterText((current) => ({ ...current, [key]: event.target.value }));
                                }}
                              />
                            </label>
                          ))}
                        </div>
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          <button className="action-button rounded-xl border px-4 py-2.5 text-sm font-black theme-panel theme-text-mid disabled:opacity-60" onClick={saveFilters} disabled={filterSaveState === "saving"}>{filterSaveState === "saving" ? "Đang lưu..." : "Lưu cấu hình"}</button>
                          <button className="action-button rounded-xl border px-4 py-2.5 text-sm font-bold theme-panel theme-text-soft disabled:opacity-60" onClick={resetFilters} disabled={filterSaveState === "saving"}>Khôi phục mặc định</button>
                          {filterSaveState === "saved" && <span className="rounded-full border border-emerald-300/60 bg-emerald-400/15 px-3 py-1 text-xs font-black uppercase text-emerald-300">Đã lưu</span>}
                          {filterSaveState === "error" && <span className="rounded-full border border-red-300/60 bg-red-400/15 px-3 py-1 text-xs font-black uppercase text-red-300">Lưu lỗi</span>}
                        </div>
                      </div>
                    )}
                    {lastResult?.output && (
                      <div className="mt-3 flex gap-2">
                        <button className="action-button animate-pulse rounded-xl border border-emerald-300/70 px-4 py-2.5 text-sm font-black text-emerald-700 shadow-[0_0_18px_rgba(52,211,153,0.35)] theme-panel" onClick={() => window.khpApi?.openPath(lastResult.output!)}>Mở file</button>
                        {lastResult.logPath && <button className="action-button rounded-xl border px-4 py-2.5 text-sm font-bold theme-panel theme-text-mid" onClick={() => window.khpApi?.openPath(lastResult.logPath!)}>Mở log</button>}
                      </div>
                    )}
                  </div>

                  <div className={`min-h-32 rounded-3xl border p-5 text-left theme-panel transition duration-500 ${status === "running" ? "opacity-35 blur-[1px] grayscale" : ""}`}>
                    <div className="text-sm font-black uppercase tracking-[0.16em] theme-text-mid">Lỗi / cảnh báo</div>
                    {errors.length === 0 ? <div className="mt-3 text-sm theme-text-soft">Không có lỗi</div> : (
                      <ul className="warning-list mt-3 space-y-2 text-sm">
                        {errors.map((error, i) => <li key={i}>• {error}</li>)}
                      </ul>
                    )}
                  </div>

                  <div className={`min-h-32 flex-1 rounded-3xl border p-5 text-left theme-panel transition duration-500 ${status === "running" ? "opacity-35 blur-[1px] grayscale" : ""}`}>
                    <div className="text-sm font-black uppercase tracking-[0.16em] theme-text-mid">Lịch sử xử lý</div>
                    <div className="mt-3 space-y-2">
                      {history.length === 0 ? <div className="text-sm theme-text-soft">Chưa có lịch sử</div> : history.slice(0, 5).map((row) => (
                        <div key={row.jobId} className="rounded-xl border p-3 text-sm theme-card-empty theme-text-soft">
                          <div className="font-bold theme-text-mid">{row.ok ? "Thành công" : "Lỗi"} • {new Date(row.startedAt).toLocaleString("vi-VN")}</div>
                          <div className="mt-1 truncate">{row.output}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </section>
      {confirmFiltersOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 px-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-3xl border p-6 text-center theme-panel">
            <div className="text-lg font-black uppercase theme-text-strong">Cảnh báo</div>
            <div className="mt-3 text-base font-bold theme-text-mid">Bạn đang sửa điều kiện lọc của phần mềm, bạn có chắc chắn không?</div>
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              <button className="action-button rounded-2xl border px-5 py-3 text-sm font-black uppercase theme-panel theme-text-mid" onClick={() => { setConfirmFiltersOpen(false); setShowFilters(true); }}>Có</button>
              <button className="action-button rounded-2xl border px-5 py-3 text-sm font-black uppercase theme-panel theme-text-mid" onClick={() => setConfirmFiltersOpen(false)}>Không</button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}


