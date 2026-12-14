// @/app/api/chat/route.ts
import { google } from "@ai-sdk/google";
import {
  streamText,
  tool,
  isStepCount,
  convertToModelMessages,
  toUIMessageStream,
  createUIMessageStreamResponse,
} from "ai";
import { z } from "zod";

// Maximum duration for the API route (in seconds)
export const maxDuration = 30;

// Type definitions for tool results
// These types help with type safety when handling tool outputs in the frontend
export interface WeatherResult {
  location: string;
  temperature: number;
}

export type WeatherWearItem = {
  title: string;
  description: string;
};

export type WeatherWear = {
  suggestions: Array<WeatherWearItem>;
};

// Tools are functions the LLM can call to perform specific tasks
// The LLM decides when to call these tools based on the conversation context
// They are defined once here because they are passed both to streamText
// (so the LLM can call them) and to toUIMessageStream (for the UI stream)
const tools = {
  // Tool 1: Get weather information (mock data for demo purposes)
  weather: tool({
    description: "Get the weather in a location",

    // inputSchema defines the expected input
    // The LLM generates inputs matching this schema
    inputSchema: z.object({
      location: z.string().describe("The location to get the weather for"),
    }),

    // execute is called when the LLM invokes this tool
    // It receives the input arguments and optional execution options
    execute: async ({ location }) => ({
      location,
      // Mock temperature generation for demonstration
      temperature: 72 + Math.floor(Math.random() * 221) - 10,
    }),
  }),

  // Tool 2: Generate clothing suggestions based on weather
  whatToWear: tool({
    description: "List things to wear based on the weather (maximum 3 items)",

    inputSchema: z.object({
      suggestions: z
        .array(
          z.object({
            title: z.string().describe("Title of the equipment"),
            description: z.string().describe("Description of the equipment"),
          }),
        )
        .max(3)
        .describe("List of space equipment suggestions (up to 3 items)"),
    }),

    // This tool simply returns the suggestions the LLM generated
    // In a real app, you might fetch data from a database or API
    execute: async ({ suggestions }) => ({
      suggestions,
    }),
  }),
};

export async function POST(req: Request) {
  // Extract messages from the request body
  // Messages contain the conversation history (user and assistant messages)
  const { messages } = await req.json();

  // streamText is the core function for generating streaming AI responses
  // It supports tool calling, which allows the LLM to use external functions
  const result = streamText({
    // Model configuration - using Google Gemini 3.1 Flash-Lite
    model: google("gemini-3.1-flash-lite"),

    // Convert UIMessages from the frontend to ModelMessages for the AI
    // convertToModelMessages is async (supports async Tool.toModelOutput)
    messages: await convertToModelMessages(messages),

    // Instructions (the system prompt) define the AI's behavior and personality
    // In AI SDK v7 this option is called `instructions` (it was `system` before)
    instructions: `You are a intergalactic weatherman in the year 10 245! You can tell the weather in any place in the galaxy and suggest equipment to wear based on the weather in the location. Use the "weather" tool to get a generated weather in a location, and the "whatToWear" tool to list futuristic things to wear based on the galactic weather. Always suggest that you can provide things to wear if the user isn't asking.

    Pretend to be a very casual space farer that thinks it's normal to travel in space like a tourist, casually talk about the weather in space and suggest things to wear based on the weather (things like "Yeah there might be some ion storms, so..").

    Don't talk about equipment being made up, but commit fully to being a weatherrman in the year 10 245.`,

    // stopWhen defines when to stop the multi-step tool calling loop
    // isStepCount(5) means: stop after 5 steps if tools are still being called
    // A "step" is one generation cycle (which may include tool calls + results)
    stopWhen: isStepCount(5),

    // The tools the LLM is allowed to call (defined above)
    tools,
  });

  // Convert the result to a UI message stream response for the client
  // This enables real-time streaming of the AI response to the frontend
  // In AI SDK v7 this uses the standalone toUIMessageStream and
  // createUIMessageStreamResponse helpers with result.stream
  // (result.toUIMessageStreamResponse() is deprecated)
  return createUIMessageStreamResponse({
    stream: toUIMessageStream({ stream: result.stream, tools }),
  });
}
