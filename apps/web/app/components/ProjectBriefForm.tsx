import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, Check, HardDrive, Lock, Trash2, Upload } from "lucide-react";
import { Form } from "react-router";
import { FormSelect, type FormSelectOption } from "./FormSelect";
import { earliestProjectDeliveryDate, PROJECT_TYPE_OPTIONS, validateProjectBrief } from "../lib/client-intake";
import type { ClientPurchase } from "../lib/client-workspace.server";
import { formatProjectUploadBytes, PROJECT_SOURCE_ACCEPT } from "../lib/project-source-uploads";
import { deleteProjectSourceFileFromDrive, uploadProjectSourceFileToDrive, type CompletedSourceUpload } from "../lib/project-source-upload-client";
import { ALL_EDITING_PACKAGES, formatPackagePrice, SHORT_FORM_PACKAGE_SLUG, type EditingPackage } from "../lib/subscriptions";

export type BriefResult = { error?: string; errors?: Record<string, string>; values?: Record<string, string> };
export const BRIEF_STEPS = [
  { title: "Your video", description: "Start with the idea. A few sentences are enough.", fields: ["projectType", "title", "objective", "finishedMinutes"] },
  { title: "Footage & editing", description: "Share your files and tell your editor how you want the video to feel.", fields: ["footageUrl", "instructions", "scriptUrl", "referenceUrl"] },
  { title: "Delivery", description: "Choose how you want your finished video delivered.", fields: ["aspectRatio", "resolution", "captions", "deadline", "subscriptionId", "packageSlug"] },
] as const;
export function briefErrorStep(errors: Record<string, string>) {
  return Math.max(0, BRIEF_STEPS.findIndex(step => step.fields.some(field => field in errors)));
}
export function creditLabel(purchase: ClientPurchase) {
  return purchase.type === "monthly" ? `${purchase.remaining / 60} editing hours available` : `${purchase.remaining} video credit available`;
}

export function ProjectBriefForm({ purchases, packages = ALL_EDITING_PACKAGES, token, result, minimumDeliveryDate, hasProfile = false, driveConnected = true }: { purchases: ClientPurchase[]; packages?: EditingPackage[]; token: string; result?: BriefResult; minimumDeliveryDate?: string; hasProfile?: boolean; driveConnected?: boolean }) {
  const hasBalance = purchases.length > 0;
  const [values, setValues] = useState<Record<string, string>>(() => {
    const saved = result?.values ?? {};
    const selectedPurchase = hasBalance
      ? purchases.find(item => item.id === (saved.subscriptionId || purchases[0]?.id))
      : undefined;
    const activeSlug = selectedPurchase?.slug;
    return {
      projectType: activeSlug === SHORT_FORM_PACKAGE_SLUG ? "Reel" : "Video",
      aspectRatio: activeSlug === SHORT_FORM_PACKAGE_SLUG ? "9:16" : "16:9",
      resolution: "1080p", captions: "Burned-in",
      subscriptionId: hasBalance ? (purchases[0]?.id ?? "") : "",
      packageSlug: "",
      ...saved,
      ...(activeSlug === SHORT_FORM_PACKAGE_SLUG ? { aspectRatio: "9:16" } : {}),
    };
  });
  const [minimumDate, setMinimumDate] = useState(minimumDeliveryDate ?? earliestProjectDeliveryDate());
  const [step, setStep] = useState(() => briefErrorStep(result?.errors ?? {}));
  const [visited, setVisited] = useState(step);
  const [enhanced, setEnhanced] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>(result?.errors ?? {});
  const [submitting, setSubmitting] = useState(false);
  const [uploadedFiles, setUploadedFiles] = useState<CompletedSourceUpload[]>([]);
  const [uploadingFile, setUploadingFile] = useState<{ name: string; percent: number } | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const canUploadDirectly = hasBalance && Boolean(purchases.length);
  const heading = useRef<HTMLHeadingElement>(null);
  const summary = useRef<HTMLDivElement>(null);
  const focusTarget = useRef<string | null>(null);
  const purchase = hasBalance ? (purchases.length === 1 ? purchases[0] : purchases.find(p => p.id === values.subscriptionId)) : undefined;
  const activeSlug = purchase?.slug;
  const isReel = (values.projectType || "Video") === "Reel";

  useEffect(() => {
    setEnhanced(true);
    const refreshDate = () => setMinimumDate(earliestProjectDeliveryDate());
    refreshDate();
    const interval = window.setInterval(refreshDate, 60_000);
    window.addEventListener("focus", refreshDate);
    return () => { window.clearInterval(interval); window.removeEventListener("focus", refreshDate); };
  }, []);
  useEffect(() => {
    if (!result) return;
    setSubmitting(false);
    if (result.values) setValues(current => ({ ...current, ...result.values }));
    setErrors(result.errors ?? {});
    if (result.errors) setStep(briefErrorStep(result.errors));
    focusTarget.current = "summary";
  }, [result]);
  useEffect(() => {
    const target = focusTarget.current;
    if (!target) return;
    if (target === "summary") summary.current?.focus();
    else if (target === "heading") heading.current?.focus();
    else document.getElementById(`brief-${target}`)?.focus();
    focusTarget.current = null;
  }, [step, errors, result]);

  function change(name: string, value: string) {
    const nextSlug = name === "subscriptionId"
      ? purchases.find(item => item.id === value)?.slug
      : name === "packageSlug"
        ? value
        : undefined;
    setValues(current => {
      let convertedFinished: string | undefined;
      if (name === "projectType" && value !== current.projectType && (current.finishedMinutes ?? "").trim()) {
        const parsed = Number(current.finishedMinutes);
        if (Number.isFinite(parsed) && parsed > 0) {
          convertedFinished = value === "Reel"
            ? String(Math.round(parsed * 60))
            : String(Number((parsed / 60).toFixed(2)));
        }
      }
      if (nextSlug === SHORT_FORM_PACKAGE_SLUG && current.projectType !== "Reel" && (current.finishedMinutes ?? "").trim()) {
        const parsed = Number(current.finishedMinutes);
        if (Number.isFinite(parsed) && parsed > 0) {
          convertedFinished = String(Math.round(parsed * 60));
        }
      }
      return {
        ...current,
        [name]: value,
        ...(convertedFinished !== undefined ? { finishedMinutes: convertedFinished } : {}),
        ...(name === "projectType" && activeSlug !== SHORT_FORM_PACKAGE_SLUG
          ? { aspectRatio: value === "Reel" ? "9:16" : "16:9" }
          : {}),
        ...(nextSlug === SHORT_FORM_PACKAGE_SLUG ? { aspectRatio: "9:16", projectType: "Reel" } : {}),
      };
    });
    setErrors(current => {
      const next = { ...current };
      delete next[name];
      return next;
    });
  }
  function validate() {
    const form = new FormData();
    Object.entries(values).forEach(([key, value]) => form.set(key, value));
    uploadedFiles.forEach(file => form.append("uploadedFileIds", file.uploadId));
    form.set("finishedLengthUnit", isReel ? "seconds" : "minutes");
    const nextErrors = { ...validateProjectBrief(form).errors };
    const finishedSeconds = isReel ? Number(values.finishedMinutes) : Number(values.finishedMinutes) * 60;
    if (activeSlug === SHORT_FORM_PACKAGE_SLUG && finishedSeconds > 60) {
      nextErrors.finishedMinutes = "This short-form package allows up to 60 seconds of finished video.";
    }
    if (hasBalance && !purchase) nextErrors.subscriptionId = "Choose a package with available editing balance.";
    return nextErrors;
  }
  function move(next: number) {
    focusTarget.current = "heading";
    setStep(next);
    setVisited(current => Math.max(current, next));
  }
  function advance() {
    const all = validate();
    const current = Object.fromEntries(Object.entries(all).filter(([field]) => (BRIEF_STEPS[step].fields as readonly string[]).includes(field)));
    setErrors(current);
    if (Object.keys(current).length) { focusTarget.current = "summary"; return; }
    move(step + 1);
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    if (submitting) { event.preventDefault(); return; }
    if (enhanced && step < 2) { event.preventDefault(); advance(); return; }
    const all = validate();
    setErrors(all);
    if (Object.keys(all).length) {
      event.preventDefault();
      setStep(briefErrorStep(all));
      focusTarget.current = "summary";
      return;
    }
    setSubmitting(true);
  }
  function field(name: string, label: string, options: { hint?: string; placeholder?: string; type?: string; required?: boolean; multiline?: boolean; maxLength?: number; min?: number | string; max?: number; step?: number; choices?: FormSelectOption[] } = {}) {
    const { hint, multiline, choices, required = true, ...attributes } = options;
    const props = {
      id: `brief-${name}`, name, value: values[name] ?? "", onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => change(name, event.target.value),
      required, autoComplete: "off", "aria-invalid": Boolean(errors[name]), "aria-describedby": `brief-${name}-help`,
      className: "neo-workspace__profile-input min-h-12 w-full min-w-0 rounded-xl px-4 py-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-[#7157ed]",
    };
    return <div className="min-w-0">
      <label id={`${props.id}-label`} htmlFor={props.id} className="mb-2 block text-sm font-bold text-slate-800">{label}{!required ? <span className="ml-2 font-normal text-slate-500">Optional</span> : null}</label>
      {choices ? <FormSelect id={props.id} name={name} value={values[name] ?? ""} onChange={value => change(name, value)} options={choices} required={required} invalid={Boolean(errors[name])} describedBy={props["aria-describedby"]} className={props.className} /> : multiline ? <textarea {...props} rows={3} maxLength={options.maxLength ?? 2000} placeholder={options.placeholder} /> : <input {...props} {...attributes} inputMode={options.type === "number" ? "decimal" : undefined} />}
      {hint || errors[name] ? <p id={`brief-${name}-help`} className={`mt-2 text-sm leading-6 ${errors[name] ? "text-red-700" : "text-slate-600"}`}>{errors[name] || hint}</p> : <span id={`brief-${name}-help`} />}
    </div>;
  }
  const hasErrors = Object.keys(errors).length > 0;
  const requestedDuration = Number(values.finishedMinutes);
  const requestedDurationLabel = isReel
    ? `${Math.round(requestedDuration)} seconds`
    : `${requestedDuration} minutes`;
  return <Form method="post" noValidate onSubmit={submit} autoComplete="off" className="project-brief mt-6">
    <input type="hidden" name="intent" value="create-project" />
    <input type="hidden" name="requestToken" value={result?.values?.requestToken || token} />
    <input type="hidden" name="finishedLengthUnit" value={isReel ? "seconds" : "minutes"} />
    {uploadedFiles.map(file => (
      <input key={file.uploadId} type="hidden" name="uploadedFileIds" value={file.uploadId} />
    ))}
    {enhanced ? <nav aria-label="Project brief progress" className="mb-7">
      <ol className="grid grid-cols-3 gap-2 sm:gap-4">{BRIEF_STEPS.map((item, index) => <li key={item.title}>
        <button type="button" disabled={submitting || index > visited} onClick={() => move(index)} aria-current={step === index ? "step" : undefined} className={`flex h-full min-h-14 w-full flex-col items-start gap-2 border-b-2 px-1 pb-3 text-left text-xs font-bold outline-none focus-visible:ring-2 focus-visible:ring-[#7157ed] disabled:cursor-default sm:flex-row sm:items-center sm:text-sm ${step === index ? "border-[#7157ed] text-[#5141a9]" : "border-slate-200 text-slate-600"}`}>
          <span className={`flex size-7 shrink-0 items-center justify-center rounded-full ${step === index ? "bg-[#7157ed] text-white" : "bg-white/70"}`}>{index < step ? <Check size={16} aria-hidden="true" /> : index + 1}</span>
          {item.title}
        </button>
      </li>)}</ol>
    </nav> : null}
    {hasErrors || result?.error ? <div ref={summary} role="alert" tabIndex={-1} className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm leading-6 text-red-800 outline-none focus-visible:ring-2 focus-visible:ring-red-700">
      <p className="font-bold">{hasErrors ? "A few details need your attention" : result?.error}</p>
      {hasErrors ? <ul className="mt-2 list-inside list-disc">{Object.entries(errors).map(([name, message]) => <li key={name}><button type="button" className="min-h-11 text-left underline" onClick={() => { focusTarget.current = name; setStep(briefErrorStep({ [name]: message })); setErrors(current => ({ ...current })); }}>{message}</button></li>)}</ul> : null}
    </div> : null}
    {enhanced ? <div className="mb-6">
      <p ref={heading} tabIndex={-1} className="text-sm font-semibold text-[#5141a9] outline-none">Step {step + 1} of 3</p>
    </div> : null}
    <fieldset hidden={enhanced && step !== 0} className="min-w-0 space-y-5">
      <legend className={enhanced ? "sr-only" : "mb-5 text-xl font-bold"}>Your video</legend>
      <div className="min-w-0">
        <span id="brief-projectType-label" className="mb-2 block text-sm font-bold text-slate-800">Project type</span>
        <div role="radiogroup" aria-labelledby="brief-projectType-label" aria-describedby="brief-projectType-help" className="grid grid-cols-2 gap-3">
          {PROJECT_TYPE_OPTIONS.map((option) => {
            const selected = (values.projectType || "Video") === option;
            return (
              <label
                key={option}
                className={`flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm font-bold transition-colors focus-within:ring-2 focus-within:ring-[#7157ed] ${selected ? "border-[#7157ed] bg-[#7157ed]/10 text-[#5141a9]" : "border-slate-200 bg-white/70 text-slate-800 hover:border-slate-300"}`}
              >
                <span className="flex items-center gap-2.5">
                  <input
                    id={option === PROJECT_TYPE_OPTIONS[0] ? "brief-projectType" : undefined}
                    type="radio"
                    name="projectType"
                    value={option}
                    checked={selected}
                    onChange={(event) => change("projectType", event.currentTarget.value)}
                    className="size-4 accent-[#7157ed]"
                  />
                  <span>{option}</span>
                </span>
                <span className="text-xs font-medium text-slate-500">
                  {option === "Reel" ? "Short-form" : "Standard"}
                </span>
              </label>
            );
          })}
        </div>
        <p id="brief-projectType-help" className={`mt-2 text-sm leading-6 ${errors.projectType ? "text-red-700" : "text-slate-600"}`}>
          {errors.projectType || "Choose Video for standard or long-form edits, or Reel for short vertical edits."}
        </p>
      </div>
      {field("title", "Give your project a name", { maxLength: 120, placeholder: "e.g. October product launch" })}
      {field("finishedMinutes", isReel ? "Finished length (seconds)" : "Finished length (minutes)", {
        type: "number",
        min: isReel ? 1 : 0.01,
        max: activeSlug === SHORT_FORM_PACKAGE_SLUG ? (isReel ? 60 : 1) : (isReel ? 36000 : 600),
        step: isReel ? 1 : 0.01,
        placeholder: isReel ? "e.g. 30" : "e.g. 8",
        hint: activeSlug === SHORT_FORM_PACKAGE_SLUG
          ? "One short-form edit can be up to 60 seconds."
          : isReel
            ? "Enter the finished reel length in seconds."
            : "An approximate length is fine.",
      })}
      {field("objective", "What is the video about?", { multiline: true, placeholder: "Introduce our new product to first-time customers and show why it helps.", hint: "Share the main message, who it’s for, and what viewers should do next." })}
    </fieldset>
    <fieldset hidden={enhanced && step !== 1} className={`min-w-0 space-y-5 ${!enhanced ? "mt-8" : ""}`}>
      <legend className={enhanced ? "sr-only" : "mb-5 text-xl font-bold"}>Footage & editing</legend>
      {field("footageUrl", uploadedFiles.length ? "Link to your footage folder (optional)" : "Link to your footage folder", {
        type: "url",
        required: uploadedFiles.length === 0,
        placeholder: "https://drive.google.com/…",
        hint: "Share an HTTPS folder link with editor access. Include footage, audio, and any logos or music we should use.",
      })}
      <div className="rounded-2xl border border-slate-200/90 bg-white/65 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {canUploadDirectly ? (
              <HardDrive size={17} className="text-[#5141a9]" aria-hidden="true" />
            ) : (
              <Lock size={17} className="text-slate-500" aria-hidden="true" />
            )}
            <label htmlFor="brief-direct-upload" className="text-sm font-bold text-slate-800">
              Or upload files directly to Google Drive
            </label>
          </div>
          <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${canUploadDirectly ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"}`}>
            {canUploadDirectly ? "Payment confirmed · Unlocked" : "Unlocks after payment"}
          </span>
        </div>
        {canUploadDirectly ? (
          driveConnected ? (
            <div className="mt-3 space-y-3">
              <p className="text-xs leading-5 text-slate-600">
                Upload raw footage, audio, logos, or scripts directly into EdiCut Google Drive (up to 10 GB per file) in addition to or instead of a folder link.
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-[#7157ed]/35 bg-[#7157ed]/8 px-4 py-2 text-xs font-bold text-[#5141a9] transition hover:bg-[#7157ed]/15">
                  <Upload size={15} aria-hidden="true" />
                  <span>{uploadingFile ? `Uploading (${uploadingFile.percent}%)…` : "Choose files to upload"}</span>
                  <input
                    id="brief-direct-upload"
                    type="file"
                    multiple
                    disabled={Boolean(uploadingFile) || submitting}
                    accept={PROJECT_SOURCE_ACCEPT}
                    className="sr-only"
                    onChange={async (event) => {
                      const files = Array.from(event.currentTarget.files ?? []);
                      event.currentTarget.value = "";
                      if (!files.length || !purchase) return;
                      setUploadError(null);
                      for (const selected of files) {
                        setUploadingFile({ name: selected.name, percent: 0 });
                        try {
                          const completed = await uploadProjectSourceFileToDrive({
                            file: selected,
                            subscriptionId: purchase.id,
                            onProgress: (percent) => setUploadingFile({ name: selected.name, percent }),
                          });
                          setUploadedFiles(current => [...current.filter(item => item.uploadId !== completed.uploadId), completed]);
                          setErrors(current => {
                            const next = { ...current };
                            delete next.footageUrl;
                            return next;
                          });
                        } catch (error) {
                          setUploadError(error instanceof Error ? error.message : "Could not upload file to Google Drive.");
                        } finally {
                          setUploadingFile(null);
                        }
                      }
                    }}
                  />
                </label>
                {uploadingFile ? (
                  <span className="text-xs font-semibold text-[#5141a9]" role="status">
                    Uploading {uploadingFile.name} ({uploadingFile.percent}%)…
                  </span>
                ) : null}
              </div>
              {uploadError ? (
                <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700" role="alert">
                  {uploadError}
                </p>
              ) : null}
              {uploadedFiles.length ? (
                <ul className="space-y-2" aria-label="Uploaded project files">
                  {uploadedFiles.map((file) => (
                    <li key={file.uploadId} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs">
                      <span className="min-w-0">
                        <strong className="font-bold text-slate-800">{file.fileName}</strong>
                        <span className="ml-2 text-slate-500">
                          {formatProjectUploadBytes(file.bytes)} · Google Drive verified
                        </span>
                      </span>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={async () => {
                          setUploadError(null);
                          try {
                            await deleteProjectSourceFileFromDrive({ uploadId: file.uploadId });
                            setUploadedFiles(current => current.filter(item => item.uploadId !== file.uploadId));
                          } catch (error) {
                            setUploadError(error instanceof Error ? error.message : "Could not remove uploaded file.");
                          }
                        }}
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg px-2 font-semibold text-red-700 hover:bg-red-50"
                      >
                        <Trash2 size={13} aria-hidden="true" />
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : (
            <p className="mt-2 text-xs leading-5 text-amber-800">
              EdiCut Google Drive storage is not connected right now. Share an HTTPS folder link above to attach your footage.
            </p>
          )
        ) : (
          <div className="mt-2.5 space-y-2">
            <p className="text-xs leading-5 text-slate-600">
              Direct file upload to EdiCut Google Drive is enabled after payment is confirmed. Submit your brief with an HTTPS folder link now, and you can upload files inside this project once payment is confirmed.
            </p>
            <input id="brief-direct-upload" type="file" disabled className="hidden" aria-hidden="true" />
          </div>
        )}
      </div>
      {field("instructions", "How would you like it edited?", { multiline: true, maxLength: 8000, placeholder: "Keep it upbeat, remove long pauses, and show the product close-ups. Use our brand colours for text.", hint: "Mention pacing, must-keep moments, cuts, music, on-screen text, and anything to avoid. Include the caption language if needed." })}
      <details open={Boolean(errors.scriptUrl || errors.referenceUrl) || undefined} className="border-t border-[var(--workspace-line)] pt-2">
        <summary className="min-h-12 cursor-pointer py-3 text-sm font-bold text-slate-700">Add a script or example video <span className="font-normal text-slate-500">(optional)</span></summary>
        <div className="mt-3 space-y-5">
          {field("scriptUrl", "Script, outline, or timestamps", { type: "url", required: false, hint: "A shared document helps us follow your story." })}
          {field("referenceUrl", "Example video you like", { type: "url", required: false, hint: "Tell us what you like about it in your editing notes above." })}
        </div>
      </details>
      <p className="text-xs leading-5 text-slate-600">Keep files in your storage. Share access instructions here, never passwords.</p>
    </fieldset>
    <fieldset hidden={enhanced && step !== 2} className={`min-w-0 space-y-5 ${!enhanced ? "mt-8" : ""}`}>
      <legend className={enhanced ? "sr-only" : "mb-5 text-xl font-bold"}>Delivery</legend>
      <div className="grid gap-5 sm:grid-cols-2">
        {activeSlug === SHORT_FORM_PACKAGE_SLUG ? <>
          <input type="hidden" name="aspectRatio" value="9:16" />
          <div className="min-w-0 rounded-xl border border-[var(--workspace-line)] bg-white/40 p-4">
            <span className="block text-sm font-bold text-slate-800">Video shape</span>
            <p className="mt-2 text-sm leading-6 text-slate-600">Vertical (9:16), ready for TikTok, Instagram Reels, and YouTube Shorts.</p>
          </div>
        </> : field("aspectRatio", "Video shape", { choices: [["16:9", "Landscape (16:9)"], ["9:16", "Vertical (9:16)"], ["1:1", "Square (1:1)"], ["4:5", "Portrait (4:5)"]].map(([value, label]) => ({ value, label })) })}
        {field("resolution", "Video quality", { choices: ["1080p", "4K"].map(value => ({ value, label: value })), hint: "1080p works well for most videos." })}
        {field("captions", "Captions", { choices: [["None", "No captions"], ["Burned-in", "Visible on the video"], ["Subtitle file", "Separate subtitle file"], ["Both", "Video captions + subtitle file"]].map(([value, label]) => ({ value, label })) })}
        {field("deadline", "Preferred delivery date", { type: "date", min: minimumDate, hint: "Allow at least 48 hours (Bangladesh time). We’ll confirm the date after reviewing your files." })}
      </div>
      <div className="border-t border-[var(--workspace-line)] pt-5">
        {purchases.length === 1 && purchase ? <>
          <input type="hidden" name="subscriptionId" value={purchase.id} />
          <div className="rounded-xl border border-[#7157ed]/30 bg-[#7157ed]/8 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-bold text-slate-900">Active package</span>
              <span className="rounded-full bg-[#7157ed]/15 px-2.5 py-0.5 text-xs font-semibold text-[#5141a9]">Auto-selected</span>
            </div>
            <p className="mt-1.5 text-sm font-bold text-[#5141a9]">{purchase.name} · {creditLabel(purchase)}</p>
          </div>
          <p className="mt-3 text-sm leading-6 text-slate-600">{purchase.type === "monthly" ? `No hours are deducted when you send this brief. Your editor will confirm the hours after reviewing it.${purchase.expiresAt ? ` Your monthly allowance ends ${new Date(purchase.expiresAt).toLocaleDateString("en-GB", { timeZone: "Asia/Dhaka", day: "numeric", month: "short", year: "numeric" })}.` : ""}` : "Sending this brief uses one video credit. Your purchased add-ons are included."} We’ll check your footage against the package allowance.</p>
        </> : hasBalance ? <>
          {field("subscriptionId", "Choose an active package", { choices: purchases.map(p => ({ value: p.id, label: `${p.name} · ${creditLabel(p)}` })) })}
          <p className="mt-3 text-sm leading-6 text-slate-600">{purchase?.type === "monthly" ? `No hours are deducted when you send this brief. Your editor will confirm the hours after reviewing it.${purchase.expiresAt ? ` Your monthly allowance ends ${new Date(purchase.expiresAt).toLocaleDateString("en-GB", { timeZone: "Asia/Dhaka", day: "numeric", month: "short", year: "numeric" })}.` : ""}` : "Sending this brief uses one video credit. Your purchased add-ons are included."} We’ll check your footage against the package allowance.</p>
        </> : <>
          <input type="hidden" name="packageSlug" value="" />
          <div className="space-y-3" aria-label="Package selection status">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="brief-packageSlug" id="brief-packageSlug-label" className="text-sm font-bold text-slate-800">Package for this project</label>
              <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-bold text-slate-700">No active packages</span>
            </div>
            <FormSelect
              id="brief-packageSlug"
              name="packageSlugPreview"
              value=""
              disabled
              required={false}
              onChange={() => {}}
              describedBy="brief-packageSlug-help"
              className="neo-workspace__profile-input min-h-12 w-full min-w-0 cursor-not-allowed rounded-xl bg-slate-100 px-4 py-3 text-base text-slate-500 opacity-60"
              options={[
                { value: "", label: "No active packages" },
                ...packages.map(pack => ({
                  value: pack.slug,
                  label: `${pack.name} · ${formatPackagePrice(pack.basePrice)}${pack.packageType === "monthly" ? "/mo" : " one time"}`,
                  disabled: true,
                })),
              ]}
            />
            <ul className="grid gap-2 sm:grid-cols-2" aria-label="Available packages (inactive)">
              {packages.map(pack => (
                <li
                  key={pack.slug}
                  aria-disabled="true"
                  className="cursor-not-allowed rounded-xl border border-slate-200 bg-slate-100/80 px-3 py-2 text-xs text-slate-400 opacity-60"
                >
                  <strong className="font-semibold text-slate-500">{pack.name}</strong>
                  <span className="ml-1.5">· {formatPackagePrice(pack.basePrice)}{pack.packageType === "monthly" ? "/mo" : " one time"}</span>
                </li>
              ))}
            </ul>
          </div>
          <p id="brief-packageSlug-help" className="mt-3 text-sm leading-6 text-slate-600">No active packages. You can submit your project brief now — once a package is paid and active, an administrator will assign it to this project.</p>
        </>}
      </div>
      <div className="rounded-xl bg-white/50 p-4 text-sm leading-6 text-slate-600"><strong className="text-slate-800">Ready for your editor</strong><p className="mt-1">{values.title || "Your video"}{values.finishedMinutes ? ` · about ${requestedDurationLabel}` : ""}. You can go back to change any answer before sending.</p></div>
    </fieldset>
    <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--workspace-line)] pt-5">
      {enhanced && step > 0 ? <button type="button" disabled={submitting} onClick={() => move(step - 1)} className="inline-flex min-h-12 items-center gap-2 rounded-full px-3 text-sm font-bold text-slate-700 outline-none focus-visible:ring-2 focus-visible:ring-[#7157ed]"><ArrowLeft size={17} aria-hidden="true" />Back</button> : <p className="max-w-64 text-xs leading-5 text-slate-600">{hasProfile ? "Your creator profile is already saved. Just add the details for this video." : "Creator profile is optional. Just add the details for this video."}</p>}
      {enhanced && step < 2 ? <button key="continue" type="button" disabled={Boolean(uploadingFile)} onClick={(event) => { event.preventDefault(); advance(); }} className="neo-workspace__setup-cta ml-auto disabled:opacity-60">Continue<ArrowRight size={18} aria-hidden="true" /></button> : <button key="send" type="submit" disabled={submitting || Boolean(uploadingFile) || (hasBalance ? !purchase : false)} className="neo-workspace__setup-cta ml-auto disabled:opacity-60">{submitting ? "Sending your brief…" : "Send project brief"}{!submitting ? <ArrowRight size={18} aria-hidden="true" /> : null}</button>}
    </div>
    {(!enhanced || step === 2) ? <p className="mt-3 text-xs leading-5 text-slate-600">{hasBalance ? "We’ll review your brief and confirm scope and timing. No additional payment is collected here." : "No active packages right now. Submit your brief now and an administrator will assign your active package after payment is complete."}</p> : null}
  </Form>;
}
