import "server-only";
// All logic lives in evolink.js — re-exported here so existing route imports are unchanged.
export { startVideoGeneration, pollVideoOperation } from "@/lib/evolink";
