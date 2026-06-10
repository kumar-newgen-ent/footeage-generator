import { ok, handler } from "@/lib/http";
import { PRESET_CHARACTERS } from "@/config/presetCharacters";

// GET /api/pool — preset character pool, sourced from the config file.
// Each preset carries its own imageUrl (UploadThing); empty until filled in.
export const GET = handler(async () => {
  return ok(PRESET_CHARACTERS);
});
