/**
 * Build Cocos Creator 3.x AnimationClip JSON for 2D sprite-frame animation.
 * Uses the modern track format (_tracks + cc.animation.ObjectTrack + cc.ObjectCurve),
 * matching AnimationClip.createWithSpriteFrames() in the engine — not legacy _curves.
 *
 * @see https://github.com/cocos/cocos-engine/blob/master/cocos/animation/animation-clip.ts
 */

export type SpriteFrameAnimWrap = "loop" | "normal";

export interface BuildSpriteFrameAnimParams {
  clipName: string;
  /** SpriteFrame asset uuids (may include @sub-asset suffix). */
  frameUuids: string[];
  fps: number;
  wrapMode: SpriteFrameAnimWrap;
  /** Path from Animation host node to the node with cc.Sprite. Omit if Sprite is on the same node. */
  spriteNodePath?: string;
}

/** WrapMode: Normal = 1, Loop = 2 (engine animation types). */
function wrapModeNumber(mode: SpriteFrameAnimWrap): number {
  return mode === "normal" ? 1 : 2;
}

/**
 * Returns JSON string for a `.anim` asset body (single root object, same as editor-exported clips).
 */
export function buildSpriteFrameAnimationClipJson(p: BuildSpriteFrameAnimParams): string {
  const { clipName, frameUuids, fps, wrapMode, spriteNodePath } = p;
  if (!frameUuids.length) {
    throw new Error("frameUuids must be non-empty");
  }

  const rate = Math.max(0.0001, fps);
  const step = 1 / rate;
  const times = frameUuids.map((_, i) => Number((i * step).toFixed(6)));
  const values = frameUuids.map((u) => ({ __uuid__: u }));
  const duration = frameUuids.length / rate;

  const paths: unknown[] = [];
  const rel = spriteNodePath?.trim().replace(/\\/g, "/");
  if (rel) {
    paths.push({ __type__: "cc.animation.HierarchyPath", path: rel });
  }
  paths.push({ __type__: "cc.animation.ComponentPath", component: "cc.Sprite" });
  paths.push("spriteFrame");

  const objectTrack = {
    __type__: "cc.animation.ObjectTrack",
    _binding: {
      __type__: "cc.animation.TrackBinding",
      path: {
        __type__: "cc.animation.TrackPath",
        _paths: paths,
      },
    },
    _channel: {
      __type__: "cc.animation.Channel",
      _curve: {
        __type__: "cc.ObjectCurve",
        _times: times,
        _values: values,
      },
    },
  };

  const clip: Record<string, unknown> = {
    __type__: "cc.AnimationClip",
    _name: clipName,
    _objFlags: 0,
    _native: "",
    sample: Math.max(1, Math.round(rate)),
    speed: 1,
    wrapMode: wrapModeNumber(wrapMode),
    enableTrsBlending: false,
    _duration: duration,
    _hash: 0,
    _tracks: [objectTrack],
    _events: [],
    _embeddedPlayers: [],
    _additiveSettings: {
      __type__: "cc.AnimationClipAdditiveSettings",
      enabled: false,
      refClip: null,
    },
    _auxiliaryCurveEntries: [],
  };

  return JSON.stringify(clip, null, 2);
}
