import { defineSecret } from 'firebase-functions/params';

export const groqApiKey = defineSecret('GROQ_API_KEY');
export const openRouterApiKey = defineSecret('OPENROUTER_API_KEY');
