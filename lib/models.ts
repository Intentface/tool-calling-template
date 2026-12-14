// @/lib/models.ts
import { google } from "@ai-sdk/google";
import { getMockMode } from "./config";
import { createMockPlannerModel } from "./mock/planner-model";

// Each agent has its own model, so you can give one of them a faster or a
// smarter model without touching the others. Swap the provider here too:
// https://ai-sdk.dev/docs/foundations/providers-and-models
const DEFAULT_MODEL = process.env.MODEL ?? "gemini-3.1-flash-lite";

// In mock mode the Planner runs on a scripted model that needs no API key.
// (The Scout and the Writer skip the LLM completely in mock mode.)
export const plannerModel = () =>
  getMockMode() ? createMockPlannerModel() : google(DEFAULT_MODEL);

export const scoutModel = () => google(DEFAULT_MODEL);

export const writerModel = () => google(DEFAULT_MODEL);
