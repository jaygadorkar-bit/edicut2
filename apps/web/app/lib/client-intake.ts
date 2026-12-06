import { isValidWorkspaceDate, parseWorkspaceShareUrl } from "./workspace";

export const CREATOR_PROFILE_TEXT_FIELDS = {
  channelName: { label: "Creator or brand name", maxLength: 120 },
  editingStyle: { label: "Editing preferences", maxLength: 2000 },
  brandNotes: { label: "Brand guidelines", maxLength: 2000 },
} as const;
const creatorProfileLinks = ["channelUrl", "brandUrl", "referenceUrl"] as const;
export type CreatorProfile = Partial<Record<keyof typeof CREATOR_PROFILE_TEXT_FIELDS | typeof creatorProfileLinks[number] | "platform", string>>;
export const PROJECT_TYPE_OPTIONS = ["Video", "Reel"] as const;
export type ProjectType = (typeof PROJECT_TYPE_OPTIONS)[number];
export const DELIVERY_SPEED_OPTIONS = [
  { value: "standard24h", label: "Standard (24 hours)", hours: 24 },
  { value: "24h", label: "Ultra fast delivery (24 hours)", hours: 24 },
] as const;
export type ProjectBrief = {
  title: string; objective: string; videoType: string; projectType?: ProjectType; finishedMinutes: number;
  /** Read compatibility for older saved briefs; new briefs do not collect this. */
  rawMinutes?: number;
  aspectRatio: string; resolution: string; deadline: string; deliverySpeed?: string; footageUrl: string;
  scriptUrl: string; referenceUrl: string; instructions: string; captions: string;
  editingMinutes: number;
};
export type IntakeResult<T> = { value: T; errors?: never } | { errors: Record<string, string>; value?: never };
export const CREATOR_PLATFORM_OPTIONS = [
  "YouTube", "TikTok", "Instagram", "Twitch", "Facebook", "X", "LinkedIn",
  "Podcast", "Spotify", "Vimeo", "Substack", "Patreon", "Website",
] as const;
export const OTHER_CREATOR_PLATFORM = "__other__";
const text = (form: FormData, key: string) => typeof form.get(key) === "string" ? String(form.get(key)).trim() : "";

function required(form: FormData, key: string, label: string, errors: Record<string, string>, max = 2000, min = 2) {
  const value = text(form, key);
  if (!value) errors[key] = `${label} is required.`;
  else if (value.length < min) errors[key] = `${label} needs at least ${min} characters.`;
  else if (value.length > max) errors[key] = `Keep ${label.toLowerCase()} under ${max + 1} characters.`;
  return value;
}
function link(form: FormData, key: string, errors: Record<string, string>, mandatory = false) {
  const value = text(form, key);
  if ((!value && mandatory) || (value && !parseWorkspaceShareUrl(value))) errors[key] = "Enter a valid HTTPS link without embedded credentials.";
  return value;
}
function option(form: FormData, key: string, choices: readonly string[], errors: Record<string, string>) {
  const value = text(form, key);
  if (!choices.includes(value)) errors[key] = "Choose one of the listed options.";
  return value;
}
export function validateCreatorProfile(form: FormData): IntakeResult<CreatorProfile> {
  const errors: Record<string, string> = {};
  const value: CreatorProfile = {};
  for (const key of Object.keys(CREATOR_PROFILE_TEXT_FIELDS) as Array<keyof typeof CREATOR_PROFILE_TEXT_FIELDS>) {
    if (!form.has(key)) continue;
    const { label, maxLength } = CREATOR_PROFILE_TEXT_FIELDS[key];
    const field = text(form, key);
    if (typeof form.get(key) !== "string" || field.includes("\0") || field.length > maxLength) {
      errors[key] = `Enter ${label.toLowerCase()} in ${maxLength} characters or fewer.`;
    }
    value[key] = field;
  }
  for (const key of creatorProfileLinks) {
    if (!form.has(key)) continue;
    const field = text(form, key);
    const safeUrl = field ? parseWorkspaceShareUrl(field) : "";
    if (typeof form.get(key) !== "string" || safeUrl === null) errors[key] = "Enter a valid HTTPS link without embedded credentials.";
    value[key] = safeUrl ?? "";
  }

  const selectedPlatform = text(form, "platformChoice");
  const providedPlatform = selectedPlatform === OTHER_CREATOR_PLATFORM
    ? text(form, "customPlatform")
    : form.has("platformChoice") ? selectedPlatform : text(form, "platform");
  if (selectedPlatform && selectedPlatform !== OTHER_CREATOR_PLATFORM && !CREATOR_PLATFORM_OPTIONS.includes(selectedPlatform as typeof CREATOR_PLATFORM_OPTIONS[number])) {
    errors.platform = "Choose a platform from the list.";
  }
  if (providedPlatform.includes("\0") || providedPlatform.length > 80) errors.platform = "Enter a platform name in 80 characters or fewer.";
  if (form.has("platformChoice") || form.has("platform")) value.platform = providedPlatform;
  return Object.keys(errors).length ? { errors } : { value };
}
export function inferCreatorPlatform(urlValue: string) {
  const safeUrl = parseWorkspaceShareUrl(urlValue);
  if (!safeUrl) return "";
  const hostname = new URL(safeUrl).hostname.toLowerCase();
  const platforms: Array<[string, string]> = [
    ["youtube.com", "YouTube"], ["tiktok.com", "TikTok"], ["instagram.com", "Instagram"],
    ["twitch.tv", "Twitch"], ["linkedin.com", "LinkedIn"], ["facebook.com", "Facebook"],
    ["x.com", "X"], ["twitter.com", "X"], ["vimeo.com", "Vimeo"], ["spotify.com", "Spotify"],
    ["substack.com", "Substack"], ["patreon.com", "Patreon"],
  ];
  const match = platforms.find(([domain]) => hostname === domain || hostname.endsWith(`.${domain}`));
  return match?.[1] ?? "Website";
}
// A date-only request represents the start of that day in the service timezone.
// Round up so even its earliest delivery time is at least 24 elapsed hours away.
export function earliestProjectDeliveryDate(now = new Date()) {
  const cutoff = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(cutoff);
  const part = (type: string) => parts.find(value => value.type === type)!.value;
  const date = `${part("year")}-${part("month")}-${part("day")}`;
  const midnight = new Date(`${date}T00:00:00+06:00`);
  if (midnight.getTime() === cutoff.getTime()) return date;
  return new Date(Date.parse(`${date}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
}

export function resolveDeliveryDateForHours(hours: number, now = new Date()) {
  const target = new Date(now.getTime() + hours * 60 * 60 * 1000);
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(target);
  const part = (type: string) => parts.find(value => value.type === type)!.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function validateProjectBrief(form: FormData, now = new Date()): IntakeResult<ProjectBrief> {
  const errors: Record<string, string> = {};
  const number = (key: string, max: number) => {
    const raw = text(form, key);
    const value = Number(raw);
    if (!/^\d+(?:\.\d{1,2})?$/.test(raw) || !Number.isFinite(value) || value <= 0 || value > max) errors[key] = `Enter a number greater than 0 and up to ${max}.`;
    return value;
  };
  const rawDeadline = text(form, "deadline");
  const speedOption = DELIVERY_SPEED_OPTIONS.find(item => item.value === rawDeadline);
  const deadline = speedOption ? resolveDeliveryDateForHours(speedOption.hours, now) : rawDeadline;
  if (!speedOption && (!deadline || !isValidWorkspaceDate(deadline) || deadline < earliestProjectDeliveryDate(now))) errors.deadline = "Choose a delivery option or valid delivery date.";
  const uploadedFileIds = form.getAll("uploadedFileIds").filter((value): value is string => typeof value === "string" && value.trim().length > 0);
  const rawProjectType = text(form, "projectType");
  let projectType: ProjectType | undefined;
  if (rawProjectType) {
    if (!PROJECT_TYPE_OPTIONS.includes(rawProjectType as ProjectType)) {
      errors.projectType = "Choose Video or Reel.";
    } else {
      projectType = rawProjectType as ProjectType;
    }
  }
  const finishedLengthUnit = text(form, "finishedLengthUnit") === "seconds" ? "seconds" : "minutes";
  const rawFinished = number("finishedMinutes", finishedLengthUnit === "seconds" ? 36000 : 600);
  const finishedMinutes = finishedLengthUnit === "seconds" && Number.isFinite(rawFinished)
    ? Number((rawFinished / 60).toFixed(4))
    : rawFinished;
  const value: ProjectBrief = {
    title: required(form, "title", "Project name", errors, 120, 3),
    objective: required(form, "objective", "Video description", errors, 2000, 10),
    videoType: projectType ?? "Online video",
    ...(projectType ? { projectType } : {}),
    finishedMinutes,
    aspectRatio: option(form, "aspectRatio", ["16:9", "9:16", "1:1", "4:5"], errors),
    resolution: option(form, "resolution", ["1080p", "4K"], errors), deadline,
    ...(speedOption ? { deliverySpeed: speedOption.label } : {}),
    footageUrl: link(form, "footageUrl", errors, uploadedFileIds.length === 0), scriptUrl: link(form, "scriptUrl", errors),
    referenceUrl: link(form, "referenceUrl", errors),
    instructions: required(form, "instructions", "Editing instructions", errors, 8000, 10),
    captions: option(form, "captions", ["None", "Burned-in", "Subtitle file", "Both"], errors), editingMinutes: 0,
  };
  return Object.keys(errors).length ? { errors } : { value };
}

export function projectBriefNotes(profile: CreatorProfile | null, brief: ProjectBrief, purchaseType: "monthly" | "single" = "single") {
  const runtimeSeconds = Math.round(brief.finishedMinutes * 60);
  const runtimeLabel = runtimeSeconds >= 60 && runtimeSeconds % 60 === 0
    ? `${runtimeSeconds / 60} minutes`
    : `${runtimeSeconds} seconds`;
  const channelUrl = profile?.channelUrl && parseWorkspaceShareUrl(profile.channelUrl);
  const channel = [profile?.platform || inferCreatorPlatform(channelUrl || ""), channelUrl].filter(Boolean).join(" · ");
  const creator = profile?.channelName && channel ? `${profile.channelName} (${channel})` : profile?.channelName || channel;
  const reusableDetails = [
    ["Creator editing preferences", profile?.editingStyle],
    ["Creator reference", profile?.referenceUrl && parseWorkspaceShareUrl(profile.referenceUrl)],
    ["Brand assets", profile?.brandUrl && parseWorkspaceShareUrl(profile.brandUrl)], ["Brand guidelines", profile?.brandNotes],
  ].flatMap(([label, detail]) => detail?.trim() ? [`${label}: ${detail.trim().replace(/\n\s*\n/g, "\n")}`] : []);
  return [
    ...(brief.projectType ? [`Project type: ${brief.projectType}`] : []),
    ...(creator ? [`Creator profile: ${creator.replace(/\n\s*\n/g, "\n")}`] : reusableDetails.length ? [] : ["Creator profile: Not provided (optional)"]),
    ...reusableDetails,
    `Goal: ${brief.objective}`, `Format: ${brief.videoType}, ${brief.aspectRatio}, ${brief.resolution}`,
    `Finished runtime: ${runtimeLabel}`,
    `Target date: ${brief.deadline}${brief.deliverySpeed ? ` (${brief.deliverySpeed})` : ""}`, `Footage: ${brief.footageUrl || "Uploaded directly to EdiCut storage"}`, `Script: ${brief.scriptUrl || "None"}`,
    `Project reference: ${brief.referenceUrl || "None"}`, `Captions: ${brief.captions}`,
    brief.editingMinutes ? `Reserved editing time: ${brief.editingMinutes / 60} hours` : purchaseType === "monthly" ? "Editing hours: editor to confirm after reviewing the brief; no hours deducted at submission" : "Uses one purchased video credit",
    `Editing instructions:\n${brief.instructions}`,
  ].join("\n\n");
}
