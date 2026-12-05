import { PRICING_WORKFLOW_FILM } from "./pricing-workflow-film-content";

const { captions, duration, scenes } = PRICING_WORKFLOW_FILM;
const cutLead = .16;
export const workflowDissolve = .56;

export function workflowCut(index: number) {
  return index === 0 ? 0 : scenes[index].start - cutLead;
}

export function getWorkflowPosition(seconds: number) {
  const time = Number.isFinite(seconds) ? Math.max(0, Math.min(duration, seconds)) : 0;
  const sceneIndex = scenes.reduce((active, _, index) => time >= workflowCut(index) ? index : active, 0);
  const captionIndex = captions.findIndex((caption) => time >= caption.start && time < caption.end);
  return { time, sceneIndex, captionIndex, dissolving: time < workflowCut(sceneIndex) + workflowDissolve };
}
