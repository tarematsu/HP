import type { Env } from "./sources";

// BOOTH free outfits (MojibakeGimmick, RINNE/Sorushieru/Wendy):
// the VN3 licence permits modification and embedding in
// software, but NOT redistribution of original or modified
// data (items M/N). So these GLBs are never committed to
// the repo or served publicly; they live in R2 and are
// read only by a paired device, like /v1/assets.
// R2 only, no D1 rows.
const OUTFIT_IDS = new Set(["witch", "winter", "wafuku", "saint",
  "kedaruge", "bunny-a", "bunny-b", "uchinoko", "space",
  "swimsuit", "seifuku", "lethal", "mono-seifuku"]);

export async function readOutfit(
  env: Env,
  id: string,
): Promise<Response> {
  if (!OUTFIT_IDS.has(id) || !env.DATA_BUCKET) {
    return new Response(null, { status: 404 });
  }
  const object = await env.DATA_BUCKET.get(`outfits/outfit-${id}.glb`);
  if (!object) return new Response(null, { status: 404 });
  return new Response(object.body, {
    headers: {
      "Content-Type": "model/gltf-binary",
      "Cache-Control": "private, max-age=86400",
    },
  });
}
