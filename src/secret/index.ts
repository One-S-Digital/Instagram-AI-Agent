import dotenv from "dotenv";
dotenv.config();

const parseCsv = (value: string | undefined, fallback: string[]): string[] => {
  if (!value) {
    return fallback;
  }

  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
};

export const IGusername: string = process.env.IGusername || "default_IGusername";
export const IGpassword: string = process.env.IGpassword || "default_IGpassword";
export const Xusername: string = process.env.Xusername || "default_Xusername";
export const Xpassword: string = process.env.Xpassword || "default_Xpassword";

export const TWITTER_API_CREDENTIALS = {
  appKey: process.env.TWITTER_API_KEY || "default_TWITTER_API_KEY",
  appSecret: process.env.TWITTER_API_SECRET || "default_TWITTER_API_SECRET",
  accessToken: process.env.TWITTER_ACCESS_TOKEN || "default TWITTER_ACCESS_TOKEN",
  accessTokenSecret: process.env.TWITTER_ACCESS_SECRET || "default_TWITTER_ACCESS_SECRET",
  bearerToken: process.env.TWITTER_BEARER_TOKEN || "default_TWITTER_BEARER_TOKEN",
};

export const openRouterApiKey: string = process.env.OPENROUTER_API_KEY || "";
export const openRouterSiteUrl: string = process.env.OPENROUTER_SITE_URL || "";
export const openRouterAppName: string = process.env.OPENROUTER_APP_NAME || "Instagram-AI-Agent";

export const openRouterFreeModels = parseCsv(process.env.OPENROUTER_FREE_MODELS, [
  "deepseek/deepseek-r1:free",
  "qwen/qwen3-coder:free",
  "meta-llama/llama-3.3-70b-instruct:free",
  "google/gemma-3-12b-it:free",
]).filter((model) => model !== "openrouter/free");

export const openRouterPaidFallbackModels = parseCsv(process.env.OPENROUTER_PAID_FALLBACK_MODELS, [
  "mistralai/magistral-small-2506",
  "meta-llama/llama-3.1-8b-instruct",
]).slice(0, 2);

// Legacy Gemini keys are kept only for older training scripts that have not yet
// been ported to OpenRouter.
export const geminiApiKeys = Array.from({ length: 50 }, (_, index) => {
  const keyNumber = index + 1;
  return process.env[`GEMINI_API_KEY_${keyNumber}`] || `API_KEY_${keyNumber}`;
});
