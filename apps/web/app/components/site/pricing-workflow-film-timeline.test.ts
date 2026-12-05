import { describe, expect, it } from "vitest";
import { PRICING_WORKFLOW_FILM } from "./pricing-workflow-film-content";
import { getWorkflowPosition, workflowCut, workflowDissolve } from "./pricing-workflow-film-timeline";

describe("pricing workflow film timeline", () => {
  it("dissolves once into every scene around its audio boundary", () => {
    const { scenes } = PRICING_WORKFLOW_FILM;
    expect(getWorkflowPosition(0)).toMatchObject({ sceneIndex: 0, dissolving: true });

    for (let index = 1; index < scenes.length; index++) {
      const cut = workflowCut(index);
      expect(cut).toBeLessThan(scenes[index].start);
      expect(getWorkflowPosition(cut - .01)).toMatchObject({ sceneIndex: index - 1, dissolving: false });
      expect(getWorkflowPosition(cut)).toMatchObject({ sceneIndex: index, dissolving: true });
      expect(getWorkflowPosition(cut + workflowDissolve)).toMatchObject({ sceneIndex: index, dissolving: false });
    }
  });

  it("keeps captions on their existing audio cues during a dissolve", () => {
    const { captions } = PRICING_WORKFLOW_FILM;
    captions.forEach((caption, index) => {
      expect(getWorkflowPosition(caption.start).captionIndex).toBe(index);
      expect(getWorkflowPosition(caption.end).captionIndex).not.toBe(index);
    });
  });

  it("returns to the opening frame on replay and holds the final scene at the end", () => {
    const { duration, scenes } = PRICING_WORKFLOW_FILM;
    expect(getWorkflowPosition(duration + 1)).toMatchObject({ time: duration, sceneIndex: scenes.length - 1, dissolving: false });
    expect(getWorkflowPosition(0)).toEqual(getWorkflowPosition(Number.NaN));
    expect(getWorkflowPosition(0).captionIndex).toBe(-1);
  });
});
