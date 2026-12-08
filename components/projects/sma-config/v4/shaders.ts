// SMA Config V3 shaders: V1's (../engine/shaders.ts) with a STAGE. The
// deposit pass and the fullscreen vertex shader are reused unchanged; the three
// passes that need to know where the world ends are forked here.
//
// uShape: 0 = rectangle (the whole frame), 1 = circle (a dish inscribed in it)
// uEdge:  0 = wrap  (V1's torus: leave the right edge, come back on the left; rectangle only)
//         1 = walls (agents bounce off the edge, and the edge holds scent, so
//             trails run along it the way a slime mould follows a dish wall)
//         2 = open  (no edge at all: agents that walk off are gone, and beyond
//             the edge there is nothing to sense)
// A lost agent is parked far off the stage (LOST) and never moves or deposits again.
export { FULLSCREEN_VERT, DEPOSIT_VERT, DEPOSIT_FRAG } from "../engine/shaders";

const SPECIES_MASK = /* glsl */ `
vec3 speciesMask(float s) {
  return s < 0.5 ? vec3(1.0, 0.0, 0.0)
       : s < 1.5 ? vec3(0.0, 1.0, 0.0)
                 : vec3(0.0, 0.0, 1.0);
}`;

// true when p (px) is on the stage
const INSIDE = /* glsl */ `
const float LOST = -100000.0;
float rimR() { return min(uRes.x, uRes.y) * 0.5 - 1.0; }
bool inside(vec2 p) {
  if (uShape == 1) return distance(p, uRes * 0.5) <= rimR();
  return p.x >= 0.0 && p.y >= 0.0 && p.x < uRes.x && p.y < uRes.y;
}
// the nearest point on the stage: what a wall "smells like" from outside
vec2 toEdge(vec2 p) {
  if (uShape == 1) { vec2 c = uRes * 0.5; vec2 d = p - c; float l = length(d); return l > rimR() ? c + d / max(l, 1e-4) * rimR() : p; }
  return clamp(p, vec2(0.5), uRes - 0.5);
}`;

export const UPDATE_FRAG = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uAgents;
uniform sampler2D uTrail;
uniform vec2  uRes;
uniform int   uEdge;
uniform int   uShape;
uniform float uSensorAngle;
uniform float uSensorDist;
uniform float uTurnSpeed;
uniform float uStepSize;
uniform float uFrame;
uniform float uAvoid;
uniform vec2  uMouse;
uniform float uMouseStr;
uniform float uMouseRad;
uniform float uDive;   // V4 dive: positions scale out from the centre by this each step (1 = off)
out vec4 outState;
${SPECIES_MASK}
${INSIDE}
float senseAt(vec2 pos, vec3 mask) {
  vec3 t;
  if (uEdge == 0 && uShape == 0) t = texture(uTrail, fract(pos / uRes)).rgb; // seamless torus
  else if (inside(pos)) t = texture(uTrail, pos / uRes).rgb;
  else if (uEdge == 2) return 0.0;                                         // open: nothing out there
  else t = texture(uTrail, toEdge(pos) / uRes).rgb;                        // walls: the scent at the wall
  float s = dot(t, mask) - uAvoid * dot(t, 1.0 - mask);
  if (uMouseStr > 0.0) {
    float d = distance(pos, uMouse);
    s += exp(-(d * d) / (2.0 * uMouseRad * uMouseRad)) * uMouseStr * 3.0;
  }
  return s;
}
float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
void main() {
  ivec2 coord = ivec2(gl_FragCoord.xy);
  vec4 s = texelFetch(uAgents, coord, 0);
  if (s.x <= LOST * 0.5) { outState = s; return; } // walked off an open edge earlier
  vec2 pos = s.xy;
  float angle = s.z;
  float sp = s.w;
  vec3 mask = speciesMask(sp);

  float f = senseAt(pos + vec2(cos(angle), sin(angle)) * uSensorDist, mask);
  float l = senseAt(pos + vec2(cos(angle + uSensorAngle), sin(angle + uSensorAngle)) * uSensorDist, mask);
  float r = senseAt(pos + vec2(cos(angle - uSensorAngle), sin(angle - uSensorAngle)) * uSensorDist, mask);

  float rnd = hash(pos + uFrame);
  if (f > l && f > r) {
  } else if (f < l && f < r) {
    angle += (rnd < 0.5 ? -1.0 : 1.0) * uTurnSpeed;
  } else if (r > l) {
    angle -= uTurnSpeed;
  } else if (l > r) {
    angle += uTurnSpeed;
  }

  vec2 dir = vec2(cos(angle), sin(angle));
  vec2 npos = pos + dir * uStepSize;
  if (uEdge == 0 && uShape == 0) {
    npos = mod(npos, uRes);
  } else if (!inside(npos) && uEdge == 2) {
    npos = vec2(LOST);  // open: off the stage for good
  } else if (!inside(npos)) {
    // bounce: mirror the heading off the edge, with a little scatter so agents
    // do not lock into a perfect billiard path, and stay where they were
    vec2 n;
    if (uShape == 1) n = normalize(pos - uRes * 0.5);
    else n = vec2(npos.x < 0.0 ? 1.0 : (npos.x >= uRes.x ? -1.0 : 0.0), npos.y < 0.0 ? 1.0 : (npos.y >= uRes.y ? -1.0 : 0.0));
    if (dot(n, n) > 0.0) {
      n = normalize(n);
      if (uShape == 1) n = -n; // the rim's inward normal
      vec2 d = reflect(dir, n);
      angle = atan(d.y, d.x) + (hash(pos.yx + uFrame) - 0.5) * 0.6;
    } else {
      angle += 3.14159265;
    }
    npos = pos;
  }
  if (uDive > 1.0) {
    // the dive: the world grows about its centre, the agents with it; whoever is
    // pushed off the stage comes back in at a random point, so the colony stays as dense
    vec2 cen = uRes * 0.5;
    if (npos.x > LOST * 0.5) npos = cen + (npos - cen) * uDive;
    if (npos.x <= LOST * 0.5 || !inside(npos)) {
      float h1 = hash(vec2(coord) * 0.7311 + uFrame), h2 = hash(vec2(coord).yx * 1.917 + uFrame * 1.3);
      if (uShape == 1) { float a = h2 * 6.2831853; npos = cen + vec2(cos(a), sin(a)) * sqrt(h1) * (rimR() - 1.0); }
      else npos = vec2(h1, h2) * (uRes - 1.0);
      angle = hash(vec2(coord) * 0.31 + uFrame * 0.7) * 6.2831853;
    }
  }
  outState = vec4(npos, angle, sp);
}`;

// Diffuse + decay. Wrap blurs across the seam; walls and circle clamp at the edge.
export const DECAY_FRAG = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uTrail;
uniform vec2  uRes;
uniform int   uEdge;
uniform int   uShape;
uniform float uDecay;
uniform float uDiffuse;
uniform float uDive;   // V4 dive: the trail is read magnified by this about the centre (1 = off)
out vec4 outColor;
void main() {
  if (uDive > 1.0) {
    // the same blur + decay, read from the slightly smaller region this pixel grew out of.
    // The interpolation is done here in full float precision, NOT by the texture unit:
    // hardware filtering resolves about 1/256 of a texel, and a dive moves the trail by
    // far less than that per step near the centre, so it rounded to nothing there and
    // moved in steps further out, which showed as bands along the centre lines.
    // The 3×3 box blur of a bilinear sample folds into one 4×4 read: weights
    // (1-f, 1, 1, f) on each axis; the sample itself is the middle 2×2 at (1-f, f).
    vec2 cen = uRes * 0.5;
    vec2 src = cen + (gl_FragCoord.xy - cen) / uDive - 0.5;
    vec2 i0 = floor(src), f = src - i0;
    ivec2 sz = ivec2(uRes) - 1;
    vec3 sum = vec3(0.0), orig = vec3(0.0);
    for (int j = -1; j <= 2; j++) {
      float wy = j == -1 ? 1.0 - f.y : (j == 2 ? f.y : 1.0);
      float oy = j == 0 ? 1.0 - f.y : (j == 1 ? f.y : 0.0);
      for (int i = -1; i <= 2; i++) {
        float wx = i == -1 ? 1.0 - f.x : (i == 2 ? f.x : 1.0);
        float ox = i == 0 ? 1.0 - f.x : (i == 1 ? f.x : 0.0);
        vec3 t = texelFetch(uTrail, clamp(ivec2(i0) + ivec2(i, j), ivec2(0), sz), 0).rgb;
        sum += wx * wy * t;
        orig += ox * oy * t;
      }
    }
    outColor = vec4(mix(orig, sum / 9.0, uDiffuse) * uDecay, 1.0);
    return;
  }
  ivec2 c = ivec2(gl_FragCoord.xy);
  ivec2 sz = ivec2(uRes);
  vec3 sum = vec3(0.0);
  for (int dy = -1; dy <= 1; dy++) {
    for (int dx = -1; dx <= 1; dx++) {
      ivec2 q = c + ivec2(dx, dy);
      q = (uEdge == 0 && uShape == 0) ? (q + sz) % sz : clamp(q, ivec2(0), sz - 1);
      sum += texelFetch(uTrail, q, 0).rgb;
    }
  }
  vec3 blur = sum / 9.0;
  vec3 orig = texelFetch(uTrail, c, 0).rgb;
  vec3 v = mix(orig, blur, uDiffuse) * uDecay;
  outColor = vec4(v, 1.0);
}`;

// Display, plus the circle's surround: outside the dish is a flat colour, with
// a one-pixel antialiased rim so the edge does not stair-step.
export const DISPLAY_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTrail;
uniform vec2  uRes;
uniform int   uShape;
uniform int   uMode;
uniform vec3  uBg, uLo, uHi;
uniform vec3  uColR, uColG, uColB;
uniform vec3  uSurround;
uniform float uIntensity, uGamma;
out vec4 frag;
vec3 ramp3(vec3 a, vec3 b, vec3 c, float v) { return v < 0.5 ? mix(a, b, smoothstep(0.0, 0.5, v)) : mix(b, c, smoothstep(0.5, 1.0, v)); }
// the single-ramp modes: the TOTAL trail of every species, dark to bright
vec3 rampMode(int m, float v) {
  if (m == 2) return ramp3(uBg, mix(uBg, uHi, 0.5), mix(uHi, vec3(1.0), 0.25), v);                 // monochrome: your high colour
  if (m == 3) return vec3(v);                                                                      // greyscale
  if (m == 4) return ramp3(vec3(0.035, 0.025, 0.0), vec3(0.86, 0.6, 0.06), vec3(1.0, 0.97, 0.74), v); // yellows
  if (m == 5) return ramp3(vec3(0.07, 0.045, 0.03), vec3(0.6, 0.43, 0.27), vec3(0.98, 0.93, 0.8), v); // sepia
  // neon: black, violet, hot pink, cyan, a white-hot core
  vec3 c = mix(vec3(0.0), vec3(0.45, 0.0, 0.85), smoothstep(0.0, 0.3, v));
  c = mix(c, vec3(1.0, 0.08, 0.58), smoothstep(0.3, 0.55, v));
  c = mix(c, vec3(0.1, 0.95, 1.0), smoothstep(0.55, 0.82, v));
  return mix(c, vec3(1.0), smoothstep(0.82, 1.0, v));
}
void main() {
  vec3 t = texture(uTrail, vUv).rgb * uIntensity;
  vec3 col;
  if (uMode >= 2) {
    col = rampMode(uMode, pow(clamp(t.r + t.g + t.b, 0.0, 1.0), uGamma));
  } else if (uMode == 0) {
    float v = pow(clamp(t.r, 0.0, 1.0), uGamma);
    col = mix(uBg, uLo, smoothstep(0.0, 0.5, v));
    col = mix(col, uHi, smoothstep(0.5, 1.0, v));
  } else {
    t = pow(clamp(t, 0.0, 1.0), vec3(uGamma));
    col = uBg + t.r * uColR + t.g * uColG + t.b * uColB;
  }
  if (uShape == 1) {
    vec2 p = vUv * uRes;
    float rad = min(uRes.x, uRes.y) * 0.5 - 1.0;
    float k = clamp(rad - distance(p, uRes * 0.5) + 0.5, 0.0, 1.0);
    col = mix(uSurround, col, k);
  }
  frag = vec4(col, 1.0);
}`;
