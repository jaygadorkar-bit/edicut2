import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, Check, HardDrive, Lock, Trash2, Upload } from "lucide-react";
import { Form } from "react-router";
import { FormSelect, type FormSelectOption } from "./FormSelect";
import {
  CREATOR_PLATFORM_OPTIONS,
  CREATOR_PROFILE_TEXT_FIELDS,
  DELIVERY_SPEED_OPTIONS,
  PROJECT_TYPE_OPTIONS,
  validateCreatorProfile,
  validateProjectBrief,
} from "../lib/client-intake";
import type { ClientPurchase } from "../lib/client-workspace.server";
import { formatProjectUploadBytes, PROJECT_SOURCE_ACCEPT } from "../lib/project-source-uploads";
import { deleteProjectSourceFileFromDrive, uploadProjectSourceFileToDrive, type CompletedSourceUpload } from "../lib/project-source-upload-client";
import { ALL_EDITING_PACKAGES, SHORT_FORM_PACKAGE_SLUG, type EditingPackage } from "../lib/subscriptions";

export type BriefResult = { error?: string; errors?: Record<string, string>; values?: Record<string, string> };
export const BRIEF_STEPS = [
  { title: "Your video", description: "Start with the idea. A few sentences are enough.", fields: ["projectType", "title", "objective", "finishedMinutes"] },
  { title: "Footage & editing", description: "Share your files and tell your editor how you want the video to feel.", fields: ["footageUrl", "instructions", "scriptUrl", "referenceUrl"] },
  { title: "Delivery", description: "Choose how you want your finished video delivered.", fields: ["aspectRatio", "resolution", "captions", "deadline", "subscriptionId", "packageSlug"] },
] as const;
export const CREATOR_PROFILE_STEP = {
  title: "Creator profile",
  description: "Optional — saved to your creator profile so we won’t ask again.",
  fields: ["channelName", "platform", "channelUrl", "brandUrl"],
} as const;
export function getBriefSteps(includeCreatorProfile = false) {
  return includeCreatorProfile ? [...BRIEF_STEPS, CREATOR_PROFILE_STEP] : [...BRIEF_STEPS];
}
export function briefErrorStep(errors: Record<string, string>, includeCreatorProfile = false) {
  return Math.max(0, getBriefSteps(includeCreatorProfile).findIndex(step => step.fields.some(field => field in errors)));
}
export function creditLabel(purchase: ClientPurchase) {
  return purchase.type === "monthly" ? `${purchase.remaining / 60} editing hours available` : `${purchase.remaining} video credit available`;
}

function AspectRatioShape({ ratio }: { ratio: string }) {
  const dimensions =
    ratio === "16:9"
      ? "h-[11px] w-5"
      : ratio === "9:16"
        ? "h-5 w-[11px]"
        : ratio === "1:1"
          ? "h-[15px] w-[15px]"
          : "h-4 w-[13px]";
  return (
    <span
      className={`inline-block rounded-[3px] border-[1.75px] border-[#6550d8]/80 bg-[#6550d8]/12 ${dimensions}`}
      aria-hidden="true"
    />
  );
}

export function ProjectBriefForm({ purchases, packages: _packages = ALL_EDITING_PACKAGES, token, result, minimumDeliveryDate: _minimumDeliveryDate, hasProfile = false, driveConnected = true }: { purchases: ClientPurchase[]; packages?: EditingPackage[]; token: string; result?: BriefResult; minimumDeliveryDate?: string; hasProfile?: boolean; driveConnected?: boolean }) {
  const hasBalance = purchases.length > 0;
  const showCreatorProfileStep = !hasProfile;
  const steps = getBriefSteps(showCreatorProfileStep);
  const lastStep = steps.length - 1;
  const [values, setValues] = useState<Record<string, string>>(() => {
    const saved = result?.values ?? {};
    const selectedPurchase = hasBalance
      ? purchases.find(item => item.id === (saved.subscriptionId || purchases[0]?.id))
      : undefined;
    const activeSlug = selectedPurchase?.slug;
    return {
      projectType: activeSlug === SHORT_FORM_PACKAGE_SLUG ? "Reel" : "Video",
      aspectRatio: activeSlug === SHORT_FORM_PACKAGE_SLUG ? "9:16" : "16:9",
      resolution: "1080p", captions: "Burned-in", deadline: "standard24h",
      subscriptionId: hasBalance ? (purchases[0]?.id ?? "") : "",
      packageSlug: "",
      ...saved,
      ...(activeSlug === SHORT_FORM_PACKAGE_SLUG ? { aspectRatio: "9:16" } : {}),
    };
  });
  const [step, setStep] = useState(() => briefErrorStep(result?.errors ?? {}, !hasProfile));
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
  }, []);
  useEffect(() => {
    if (!result) return;
    setSubmitting(false);
    if (result.values) setValues(current => ({ ...current, ...result.values }));
    setErrors(result.errors ?? {});
    if (result.errors) setStep(briefErrorStep(result.errors, showCreatorProfileStep));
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
    if (showCreatorProfileStep) {
      const profileForm = new FormData();
      for (const key of CREATOR_PROFILE_STEP.fields) {
        const val = (values[key] ?? "").trim();
        if (val) profileForm.set(key, val);
      }
      const profileValidation = validateCreatorProfile(profileForm);
      if (profileValidation.errors) Object.assign(nextErrors, profileValidation.errors);
    }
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
    const current = Object.fromEntries(Object.entries(all).filter(([field]) => (steps[step].fields as readonly string[]).includes(field)));
    setErrors(current);
    if (Object.keys(current).length) { focusTarget.current = "summary"; return; }
    move(step + 1);
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    if (submitting) { event.preventDefault(); return; }
    if (enhanced && step < lastStep) { event.preventDefault(); advance(); return; }
    const all = validate();
    setErrors(all);
    if (Object.keys(all).length) {
      event.preventDefault();
      setStep(briefErrorStep(all, showCreatorProfileStep));
      focusTarget.current = "summary";
      return;
    }
    setSubmitting(true);
  }
  function field(name: string, label: string, options: { hint?: string; placeholder?: string; type?: string; required?: boolean; multiline?: boolean; maxLength?: number; min?: number | string; max?: number; step?: number; choices?: FormSelectOption[] } = {}) {
    const { hint, multiline, choices, required = true, ...attributes } = options;
    const baseInputClassName = "min-h-11 w-full min-w-0 rounded-xl border border-slate-200/90 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition focus:border-[#7157ed] focus:outline-none focus:ring-2 focus:ring-[#7157ed]/20";
    const invalidInputClassName = errors[name] ? "border-red-300 focus:border-red-500 focus:ring-red-200" : "";
    const props = {
      id: `brief-${name}`, name, value: values[name] ?? "", onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => change(name, event.target.value),
      required, autoComplete: "off", "aria-invalid": Boolean(errors[name]), "aria-describedby": `brief-${name}-help`,
      className: `${baseInputClassName} ${invalidInputClassName}`.trim(),
    };
    return <div className="min-w-0">
      <label id={`${props.id}-label`} htmlFor={props.id} className="mb-1.5 block text-[13px] font-semibold text-slate-700">{label}{!required ? <span className="ml-1.5 font-normal text-slate-400">Optional</span> : null}</label>
      {choices ? <FormSelect id={props.id} name={name} value={values[name] ?? ""} onChange={value => change(name, value)} options={choices} required={required} invalid={Boolean(errors[name])} describedBy={props["aria-describedby"]} className={`${props.className} cursor-pointer pr-10`} /> : multiline ? <textarea {...props} rows={3} maxLength={options.maxLength ?? 2000} placeholder={options.placeholder} /> : <input {...props} {...attributes} inputMode={options.type === "number" ? "decimal" : undefined} />}
      {hint || errors[name] ? <p id={`brief-${name}-help`} className={`mt-1.5 text-xs leading-5 ${errors[name] ? "font-medium text-red-700" : "text-slate-500"}`}>{errors[name] || hint}</p> : <span id={`brief-${name}-help`} />}
    </div>;
  }
  const hasErrors = Object.keys(errors).length > 0;
  const requestedDuration = Number(values.finishedMinutes);
  const requestedDurationLabel = isReel
    ? `${Math.round(requestedDuration)} seconds`
    : `${requestedDuration} minutes`;
  const allowanceNote = purchase?.type === "monthly"
    ? `No hours are deducted when you send this brief. Your editor will confirm the hours after reviewing it.${purchase.expiresAt ? ` Allowance ends ${new Date(purchase.expiresAt).toLocaleDateString("en-GB", { timeZone: "Asia/Dhaka", day: "numeric", month: "short", year: "numeric" })}.` : ""}`
    : "Uses one video credit; any active add-ons apply automatically after review.";
  return <Form method="post" noValidate onSubmit={submit} autoComplete="off" className="project-brief mt-6">
    <input type="hidden" name="intent" value="create-project" />
    <input type="hidden" name="requestToken" value={result?.values?.requestToken || token} />
    <input type="hidden" name="finishedLengthUnit" value={isReel ? "seconds" : "minutes"} />
    {uploadedFiles.map(file => (
      <input key={file.uploadId} type="hidden" name="uploadedFileIds" value={file.uploadId} />
    ))}
    {enhanced ? <nav aria-label="Project brief progress" className="mb-6">
      <ol className={`grid gap-2 rounded-2xl border border-slate-200/80 bg-slate-50/80 p-1.5 ${steps.length === 4 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3"}`}>{steps.map((item, index) => {
        const isCurrent = step === index;
        const isDone = index < step;
        return <li key={item.title}>
          <button type="button" disabled={submitting || index > visited} onClick={() => move(index)} aria-current={isCurrent ? "step" : undefined} className={`flex h-full min-h-10 w-full items-center justify-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-semibold transition outline-none focus-visible:ring-2 focus-visible:ring-[#7157ed] disabled:cursor-default sm:justify-start sm:text-[13px] ${isCurrent ? "bg-white text-slate-900 shadow-[0_1px_3px_rgba(15,23,42,0.08)]" : isDone ? "text-[#5141a9] hover:bg-white/60" : "text-slate-400"}`}>
            <span className={`flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${isCurrent ? "bg-[#7157ed] text-white" : isDone ? "bg-[#7157ed]/15 text-[#5141a9]" : "bg-slate-200/80 text-slate-500"}`}>{isDone ? <Check size={12} aria-hidden="true" /> : index + 1}</span>
            <span className="truncate">{item.title}</span>
          </button>
        </li>;
      })}</ol>
    </nav> : null}
    {hasErrors || result?.error ? <div ref={summary} role="alert" tabIndex={-1} className="mb-5 rounded-xl border border-red-200 bg-red-50/90 px-4 py-3 text-xs leading-5 text-red-800 outline-none focus-visible:ring-2 focus-visible:ring-red-700">
      <p className="font-bold">{hasErrors ? "A few details need your attention" : result?.error}</p>
      {hasErrors ? <ul className="mt-1.5 list-inside list-disc">{Object.entries(errors).map(([name, message]) => <li key={name}><button type="button" className="min-h-8 text-left underline" onClick={() => { focusTarget.current = name; setStep(briefErrorStep({ [name]: message }, showCreatorProfileStep)); setErrors(current => ({ ...current })); }}>{message}</button></li>)}</ul> : null}
    </div> : null}
    {enhanced ? <div className="mb-5 flex items-baseline justify-between gap-4">
      <div>
        <h3 ref={heading} tabIndex={-1} className="text-base font-bold tracking-tight text-slate-900 outline-none">{steps[step].title}</h3>
        <p className="mt-0.5 text-xs text-slate-500">{steps[step].description}</p>
      </div>
      <span className="shrink-0 text-xs font-medium text-slate-400">Step {step + 1} of {steps.length}</span>
    </div> : null}
    <fieldset hidden={enhanced && step !== 0} className="min-w-0 space-y-4">
      <legend className={enhanced ? "sr-only" : "mb-4 text-lg font-bold"}>Your video</legend>
      <div className="min-w-0">
        <span id="brief-projectType-label" className="mb-1.5 block text-[13px] font-semibold text-slate-700">Format</span>
        <div role="radiogroup" aria-labelledby="brief-projectType-label" aria-describedby={errors.projectType ? "brief-projectType-help" : undefined} className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-200/80 bg-slate-100/70 p-1">
          {PROJECT_TYPE_OPTIONS.map((option) => {
            const selected = (values.projectType || "Video") === option;
            return (
              <label
                key={option}
                className={`flex min-h-10 cursor-pointer items-center justify-between gap-2 rounded-lg px-3.5 py-2 text-sm font-semibold transition focus-within:ring-2 focus-within:ring-[#7157ed] ${selected ? "bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.08)]" : "text-slate-600 hover:text-slate-900"}`}
              >
                <span className="flex items-center gap-2">
                  <input
                    id={option === PROJECT_TYPE_OPTIONS[0] ? "brief-projectType" : undefined}
                    type="radio"
                    name="projectType"
                    value={option}
                    checked={selected}
                    onChange={(event) => change("projectType", event.currentTarget.value)}
                    className="size-3.5 accent-[#7157ed]"
                  />
                  <span>{option}</span>
                </span>
                <span className="text-[11px] font-medium text-slate-400">
                  {option === "Reel" ? "Short-form" : "Standard"}
                </span>
              </label>
            );
          })}
        </div>
        {errors.projectType ? <p id="brief-projectType-help" className="mt-1.5 text-xs font-medium text-red-700">{errors.projectType}</p> : null}
      </div>
      <div className="grid gap-4 sm:grid-cols-12">
        <div className="sm:col-span-7">
          {field("title", "Project name", { maxLength: 120, placeholder: "e.g. October product launch" })}
        </div>
        <div className="sm:col-span-5">
          {field("finishedMinutes", isReel ? "Finished length (seconds)" : "Finished length (minutes)", {
            type: "number",
            min: isReel ? 1 : 0.01,
            max: activeSlug === SHORT_FORM_PACKAGE_SLUG ? (isReel ? 60 : 1) : (isReel ? 36000 : 600),
            step: isReel ? 1 : 0.01,
            placeholder: isReel ? "e.g. 30" : "e.g. 8",
            hint: activeSlug === SHORT_FORM_PACKAGE_SLUG
              ? "Up to 60 seconds."
              : "Approximate length is fine.",
          })}
        </div>
      </div>
      {field("objective", "What is the video about?", { multiline: true, placeholder: "Main message, target audience, and desired call to action." })}
    </fieldset>
    <fieldset hidden={enhanced && step !== 1} className={`min-w-0 space-y-4 ${!enhanced ? "mt-8" : ""}`}>
      <legend className={enhanced ? "sr-only" : "mb-4 text-lg font-bold"}>Footage & editing</legend>
      {field("footageUrl", uploadedFiles.length ? "Footage folder link (optional)" : "Footage folder link", {
        type: "url",
        required: uploadedFiles.length === 0,
        placeholder: "https://drive.google.com/…",
        hint: "HTTPS link (Google Drive, Dropbox, Frame.io) with editor access. Never share passwords.",
      })}
      <div className={`rounded-xl border px-3.5 py-3 ${canUploadDirectly ? "border-slate-200/90 bg-white" : "border-dashed border-slate-200 bg-slate-50/70"}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {canUploadDirectly ? (
              <HardDrive size={15} className="text-[#5141a9]" aria-hidden="true" />
            ) : (
              <Lock size={14} className="text-slate-400" aria-hidden="true" />
            )}
            <label htmlFor="brief-direct-upload" className="text-xs font-semibold text-slate-700">
              Or upload files directly to EdiCut storage
            </label>
          </div>
          <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${canUploadDirectly ? "bg-emerald-50 text-emerald-700" : "bg-slate-200/70 text-slate-600"}`}>
            {canUploadDirectly ? "Payment confirmed · Unlocked" : "Unlocks after payment"}
          </span>
        </div>
        {canUploadDirectly ? (
          driveConnected ? (
            <div className="mt-2.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-500">
                  Raw footage, audio, or brand assets (up to 10 GB per file).
                </p>
                <label className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-[#7157ed]/30 bg-[#7157ed]/8 px-3 py-1.5 text-xs font-semibold text-[#5141a9] transition hover:bg-[#7157ed]/15">
                  <Upload size={14} aria-hidden="true" />
                  <span>{uploadingFile ? `Uploading (${uploadingFile.percent}%)…` : "Choose files"}</span>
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
                          setUploadError(error instanceof Error ? error.message : "Could not upload file to EdiCut storage.");
                        } finally {
                          setUploadingFile(null);
                        }
                      }
                    }}
                  />
                </label>
              </div>
              {uploadingFile ? (
                <p className="text-xs font-medium text-[#5141a9]" role="status">
                  Uploading {uploadingFile.name} ({uploadingFile.percent}%)…
                </p>
              ) : null}
              {uploadError ? (
                <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700" role="alert">
                  {uploadError}
                </p>
              ) : null}
              {uploadedFiles.length ? (
                <ul className="space-y-1.5" aria-label="Uploaded project files">
                  {uploadedFiles.map((file) => (
                    <li key={file.uploadId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-slate-50/70 px-3 py-1.5 text-xs">
                      <span className="min-w-0 truncate">
                        <strong className="font-semibold text-slate-800">{file.fileName}</strong>
                        <span className="ml-2 text-slate-500">
                          {formatProjectUploadBytes(file.bytes)} · Verified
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
                        className="inline-flex min-h-7 items-center gap-1 rounded-md px-2 font-medium text-red-700 hover:bg-red-50"
                      >
                        <Trash2 size={12} aria-hidden="true" />
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : (
            <p className="mt-1.5 text-xs text-amber-800">
              EdiCut storage upload is temporarily unavailable. Use a folder link above.
            </p>
          )
        ) : (
          <div className="mt-1">
            <p className="text-xs text-slate-500">
              Use a folder link above for now — direct EdiCut storage upload unlocks right after payment is confirmed.
            </p>
            <input id="brief-direct-upload" type="file" disabled className="hidden" aria-hidden="true" />
          </div>
        )}
      </div>
      {field("instructions", "Editing instructions", { multiline: true, maxLength: 8000, placeholder: "Pacing, key moments, music mood, captions language, or style references." })}
      <details open={Boolean(errors.scriptUrl || errors.referenceUrl) || undefined} className="rounded-xl border border-slate-200/80 bg-slate-50/50 px-3.5 py-1">
        <summary className="min-h-10 cursor-pointer py-2 text-xs font-semibold text-slate-600">Script or example video <span className="font-normal text-slate-400">(optional)</span></summary>
        <div className="grid gap-4 pb-3 pt-2 sm:grid-cols-2">
          {field("scriptUrl", "Script or timestamps", { type: "url", required: false, placeholder: "https://docs.google.com/…" })}
          {field("referenceUrl", "Example video", { type: "url", required: false, placeholder: "https://youtube.com/…" })}
        </div>
      </details>
    </fieldset>
    <fieldset hidden={enhanced && step !== 2} className={`min-w-0 space-y-4 ${!enhanced ? "mt-8" : ""}`}>
      <legend className={enhanced ? "sr-only" : "mb-4 text-lg font-bold"}>Delivery</legend>
      <div className="grid gap-4 sm:grid-cols-2">
        {activeSlug === SHORT_FORM_PACKAGE_SLUG ? <>
          <input type="hidden" name="aspectRatio" value="9:16" />
          <div className="min-w-0">
            <span className="mb-1.5 block text-[13px] font-semibold text-slate-700">Video shape</span>
            <div className="flex min-h-11 items-center gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 text-sm font-medium text-slate-700">
              <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center" aria-hidden="true">
                <AspectRatioShape ratio="9:16" />
              </span>
              <span>Vertical (9:16) · Short-form</span>
            </div>
          </div>
        </> : field("aspectRatio", "Video shape", {
          choices: [
            ["16:9", "Landscape (16:9)"],
            ["9:16", "Vertical (9:16)"],
            ["1:1", "Square (1:1)"],
            ["4:5", "Portrait (4:5)"],
          ].map(([value, label]) => ({
            value,
            label,
            icon: <AspectRatioShape ratio={value} />,
          })),
        })}
        {field("resolution", "Video quality", { choices: ["1080p", "4K"].map(value => ({ value, label: value })) })}
        {field("captions", "Captions", { choices: [["None", "No captions"], ["Burned-in", "Visible on the video"], ["Subtitle file", "Separate subtitle file"], ["Both", "Video captions + subtitle file"]].map(([value, label]) => ({ value, label })) })}
        {field("deadline", "Delivery time", { choices: DELIVERY_SPEED_OPTIONS.map(({ value, label }) => ({ value, label })) })}
      </div>
      <div className="pt-1">
        {purchases.length === 1 && purchase ? <>
          <input type="hidden" name="subscriptionId" value={purchase.id} />
          <div className="rounded-xl border border-[#7157ed]/25 bg-[#7157ed]/[0.04] px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700">Package · <strong className="text-[#5141a9]">{purchase.name}</strong> ({creditLabel(purchase)})</span>
              <span className="rounded-full bg-[#7157ed]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#5141a9]">Auto-selected</span>
            </div>
            <p className="mt-1 text-xs leading-5 text-slate-500">{allowanceNote}</p>
          </div>
        </> : hasBalance ? <div className="space-y-2">
          {field("subscriptionId", "Package for this project", { choices: purchases.map(p => ({ value: p.id, label: `${p.name} · ${creditLabel(p)}` })) })}
          <p className="text-xs leading-5 text-slate-500">{allowanceNote}</p>
        </div> : <>
          <input type="hidden" name="packageSlug" value="" />
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-800">Package assignment</span>
              <span className="rounded-full bg-slate-200/75 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">No active packages</span>
            </div>
            <p className="mt-1 text-xs leading-5 text-slate-500">Submit your brief now — an administrator assigns your package once payment is confirmed.</p>
          </div>
        </>}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white/80 px-4 py-3 text-xs text-slate-600">
        <div className="min-w-0">
          <span className="font-semibold text-slate-800">Ready for your editor: </span>
          <span>{values.title || "Your video"}{values.finishedMinutes ? ` · about ${requestedDurationLabel}` : ""}</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-slate-500">
          <span className="rounded-md bg-slate-100 px-2 py-0.5">{values.aspectRatio || "16:9"}</span>
          <span className="rounded-md bg-slate-100 px-2 py-0.5">{values.resolution || "1080p"}</span>
          <span className="rounded-md bg-slate-100 px-2 py-0.5">{values.captions === "Burned-in" ? "Captions on" : values.captions || "Captions"}</span>
          <span className="rounded-md bg-slate-100 px-2 py-0.5">{values.deadline === "24h" ? "24h ultra fast" : "24h standard"}</span>
        </div>
      </div>
    </fieldset>
    {showCreatorProfileStep ? (
      <fieldset hidden={enhanced && step !== 3} className={`min-w-0 space-y-4 ${!enhanced ? "mt-8" : ""}`}>
        <legend className={enhanced ? "sr-only" : "mb-4 text-lg font-bold"}>Creator profile</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          {field("channelName", CREATOR_PROFILE_TEXT_FIELDS.channelName.label, {
            required: false,
            maxLength: CREATOR_PROFILE_TEXT_FIELDS.channelName.maxLength,
            placeholder: "e.g. Alex Creates",
          })}
          {field("platform", "Primary platform", {
            required: false,
            choices: [
              { value: "", label: "No platform selected" },
              ...CREATOR_PLATFORM_OPTIONS.map((platform) => ({ value: platform, label: platform })),
            ],
          })}
          {field("channelUrl", "Public profile link", {
            type: "url",
            required: false,
            placeholder: "https://youtube.com/@…",
            hint: "Link to your channel, podcast, or website.",
          })}
          {field("brandUrl", "Brand assets folder", {
            type: "url",
            required: false,
            placeholder: "https://drive.google.com/…",
            hint: "Shared folder with logos, fonts, and templates.",
          })}
        </div>
        <p className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 text-xs leading-5 text-slate-500">
          Every field here is optional. Anything you fill in is saved permanently to your Creator Profile and can be updated anytime.
        </p>
      </fieldset>
    ) : null}
    <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/80 pt-5">
      {enhanced && step > 0 ? <button type="button" disabled={submitting} onClick={() => move(step - 1)} className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 outline-none focus-visible:ring-2 focus-visible:ring-[#7157ed]"><ArrowLeft size={16} aria-hidden="true" />Back</button> : <p className="text-xs text-slate-400">{hasProfile ? "Creator profile saved." : "Creator profile optional."}</p>}
      {enhanced && step < lastStep ? <button key="continue" type="button" disabled={Boolean(uploadingFile)} onClick={(event) => { event.preventDefault(); advance(); }} className="neo-workspace__setup-cta ml-auto disabled:opacity-60">Continue<ArrowRight size={17} aria-hidden="true" /></button> : <button key="send" type="submit" disabled={submitting || Boolean(uploadingFile) || (hasBalance ? !purchase : false)} className="neo-workspace__setup-cta ml-auto disabled:opacity-60">{submitting ? "Sending your brief…" : "Send project brief"}{!submitting ? <ArrowRight size={17} aria-hidden="true" /> : null}</button>}
    </div>
    {(!enhanced || step === lastStep) && hasBalance ? <p className="mt-2.5 text-right text-xs text-slate-400">We’ll review scope and timing before deducting balance.</p> : null}
  </Form>;
}
