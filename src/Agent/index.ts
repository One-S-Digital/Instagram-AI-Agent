import axios from "axios";
import logger from "../config/logger";
import {
    openRouterApiKey,
    openRouterAppName,
    openRouterFreeModels,
    openRouterPaidFallbackModels,
    openRouterSiteUrl,
} from "../secret";
import { InstagramCommentSchema } from "./schema";
import fs from "fs";
import path from "path";
import * as readlineSync from "readline-sync";

const OPENROUTER_CHAT_COMPLETIONS_URL = "https://openrouter.ai/api/v1/chat/completions";

interface OpenRouterMessage {
    role: "system" | "user" | "assistant";
    content: string;
}

interface OpenRouterResponse {
    choices?: Array<{
        message?: {
            content?: string;
        };
    }>;
    model?: string;
}

const extractJsonPayload = (responseText: string): unknown => {
    const trimmed = responseText.trim();

    try {
        return JSON.parse(trimmed);
    } catch {
        const fencedJson = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
        if (fencedJson?.[1]) {
            return JSON.parse(fencedJson[1]);
        }

        const firstArray = trimmed.indexOf("[");
        const lastArray = trimmed.lastIndexOf("]");
        if (firstArray >= 0 && lastArray > firstArray) {
            return JSON.parse(trimmed.slice(firstArray, lastArray + 1));
        }

        const firstObject = trimmed.indexOf("{");
        const lastObject = trimmed.lastIndexOf("}");
        if (firstObject >= 0 && lastObject > firstObject) {
            return JSON.parse(trimmed.slice(firstObject, lastObject + 1));
        }

        throw new Error("OpenRouter response did not contain valid JSON.");
    }
};

const createPromptMessages = (schema: InstagramCommentSchema, prompt: string): OpenRouterMessage[] => [
    {
        role: "system",
        content: [
            "You generate concise Instagram engagement comments.",
            "Return only valid JSON with no markdown, no prose, and no code fences.",
            "The JSON must match the provided schema exactly.",
        ].join(" "),
    },
    {
        role: "user",
        content: `${prompt}\n\nJSON schema intent:\n${JSON.stringify(schema, null, 2)}`,
    },
];

const getOpenRouterHeaders = (): Record<string, string> => {
    const headers: Record<string, string> = {
        Authorization: `Bearer ${openRouterApiKey}`,
        "Content-Type": "application/json",
        "X-Title": openRouterAppName,
    };

    if (openRouterSiteUrl) {
        headers["HTTP-Referer"] = openRouterSiteUrl;
    }

    return headers;
};

const getModelAttemptOrder = (): string[] => {
    const freeModels = openRouterFreeModels.filter((model) => model !== "openrouter/free");
    return [...freeModels, ...openRouterPaidFallbackModels];
};

const getErrorMessage = (error: unknown): string => {
    if (axios.isAxiosError(error)) {
        const status = error.response?.status;
        const responseData = error.response?.data;
        const upstreamMessage = typeof responseData === "object" && responseData && "error" in responseData
            ? JSON.stringify(responseData.error)
            : error.message;
        return status ? `HTTP ${status}: ${upstreamMessage}` : error.message;
    }

    return error instanceof Error ? error.message : String(error);
};

const generateWithModel = async (model: string, schema: InstagramCommentSchema, prompt: string): Promise<unknown> => {
    const response = await axios.post<OpenRouterResponse>(
        OPENROUTER_CHAT_COMPLETIONS_URL,
        {
            model,
            messages: createPromptMessages(schema, prompt),
            temperature: 0.7,
            max_tokens: 500,
        },
        { headers: getOpenRouterHeaders(), timeout: 60000 }
    );

    const responseText = response.data.choices?.[0]?.message?.content;
    if (!responseText) {
        throw new Error(`OpenRouter model ${model} returned an empty response.`);
    }

    return extractJsonPayload(responseText);
};

export async function runAgent(schema: InstagramCommentSchema, prompt: string): Promise<any> {
    if (!openRouterApiKey) {
        logger.error("No OpenRouter API key available. Set OPENROUTER_API_KEY.");
        return [];
    }

    const models = getModelAttemptOrder();
    if (models.length === 0) {
        logger.error("No OpenRouter models configured. Set OPENROUTER_FREE_MODELS or OPENROUTER_PAID_FALLBACK_MODELS.");
        return [];
    }

    let lastError = "No model attempts were made.";
    for (const model of models) {
        try {
            logger.info(`Generating content with OpenRouter model: ${model}`);
            const result = await generateWithModel(model, schema, prompt);
            logger.info(`OpenRouter model succeeded: ${model}`);
            return result;
        } catch (error) {
            lastError = getErrorMessage(error);
            logger.warn(`OpenRouter model failed (${model}); trying next fallback. ${lastError}`);
        }
    }

    logger.error(`All OpenRouter models failed. Last error: ${lastError}`);
    return [];
}

export function chooseCharacter(): any {
    const charactersDir = (() => {
        const buildPath = path.join(__dirname, "characters");
        if (fs.existsSync(buildPath)) {
            return buildPath;
        } else {
            // Fallback to source directory
            return path.join(process.cwd(), "src", "Agent", "characters");
        }
    })();
    const files = fs.readdirSync(charactersDir);
    const jsonFiles = files.filter(file => file.endsWith(".json"));
    if (jsonFiles.length === 0) {
        throw new Error("No character JSON files found");
    }
    console.log("Select a character:");
    jsonFiles.forEach((file, index) => {
        console.log(`${index + 1}: ${file}`);
    });
    const answer = readlineSync.question("Enter the number of your choice: ");
    const selection = parseInt(answer);
    if (isNaN(selection) || selection < 1 || selection > jsonFiles.length) {
        throw new Error("Invalid selection");
    }
    const chosenFile = path.join(charactersDir, jsonFiles[selection - 1]);
    const data = fs.readFileSync(chosenFile, "utf8");
    const characterConfig = JSON.parse(data);
    return characterConfig;
}

export function initAgent(): any {
    try {
        const character = chooseCharacter();
        console.log("Character selected:", character);
        return character;
    } catch (error) {
        console.error("Error selecting character:", error);
        process.exit(1);
    }
}

if (require.main === module) {
    (() => {
        initAgent();
    })();
}
