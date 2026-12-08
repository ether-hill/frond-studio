/**
 * SMA Config V4 motion: a camera over the stage.
 *
 * The simulation is untouched. Its finished frame (stage + padding) is drawn
 * into a texture lying on a plane, and a camera looks at that plane: it can
 * roll (rotate), change focal length (zoom), move towards or away (dolly),
 * slide across it (pan), tip back (tilt, which gives perspective) and shear it
 * (skew). With every motion at rest the camera sees exactly the frame, so the
 * pass is skipped.
 *
 * Every value is a pure function of the run's clock t, the same clock the
 * metronome and auto-random use: live and the export agree frame for frame,
 * and STOP freezes the camera with the simulation.
 *
 * Units, on the plane: the frame is `aspect` wide and 1 tall, centred on 0.
 * At distance 1 and zoom 1 with no tilt, the camera's view is the frame.
 */

export interface MotionState {
  on: boolean;
  /** Roll, degrees, and its spin in degrees per second (negative = clockwise). */
  rotate: number;
  spin: number;
  /** Focal length (×), how far it swings in and out (octaves either way), and how fast (cycles/s). */
  zoom: number;
  zoomDepth: number;
  zoomSpeed: number;
  /** Camera distance (1 = the frame fills the view), its push/pull (± distance) and rate (cycles/s). */
  dolly: number;
  dollyDepth: number;
  dollySpeed: number;
  /** Dolly zoom: the focal length follows the distance, so the frame keeps its size and only the perspective moves. */
  vertigo: boolean;
  /** Drift across the plane, frame widths / heights per second. */
  panX: number;
  panY: number;
  /** Tilt, degrees: about the horizontal axis (X) and the vertical (Y); the wobble swings both, in a circle. */
  tiltX: number;
  tiltY: number;
  tiltSwing: number;
  tiltSpeed: number;
  /** Shear: X slides rows sideways, Y slides columns up; swing and speed oscillate both. */
  skewX: number;
  skewY: number;
  skewSwing: number;
  skewSpeed: number;
  /** Dive: zoom into the SIMULATION, endlessly, % per second. Not a camera move: the world
   *  itself grows, so the detail stays full resolution and new structure keeps forming. */
  dive: number;
  /** Beyond the frame: tile the frame forever, or a flat colour. Auto tiles a wrapping stage. */
  outside: "auto" | "tile" | "colour";
}

export const MOTION_DEFAULTS: MotionState = {
  on: false,
  rotate: 0, spin: 0,
  zoom: 1, zoomDepth: 0, zoomSpeed: 0.1,
  dolly: 1, dollyDepth: 0, dollySpeed: 0.1, vertigo: false,
  panX: 0, panY: 0,
  tiltX: 0, tiltY: 0, tiltSwing: 0, tiltSpeed: 0.1,
  skewX: 0, skewY: 0, skewSwing: 0, skewSpeed: 0.1,
  dive: 0,
  outside: "auto",
};

export interface Camera {
  /** Camera-to-world rotation, column-major (for uniformMatrix3fv). */
  R: Float32Array;
  /** Camera position. */
  C: [number, number, number];
  /** Focal length. */
  f: number;
  skew: [number, number];
}

const TAU = Math.PI * 2;
const rad = (d: number) => (d * Math.PI) / 180;

/** Is the camera doing anything at all? (If not, the pass is skipped.) */
export function motionActive(m: MotionState): boolean {
  if (!m.on) return false;
  return m.rotate % 360 !== 0 || m.spin !== 0 || m.zoom !== 1 || m.zoomDepth > 0 || m.dolly !== 1 || m.dollyDepth > 0
    || m.panX !== 0 || m.panY !== 0 || m.tiltX !== 0 || m.tiltY !== 0 || m.tiltSwing > 0
    || m.skewX !== 0 || m.skewY !== 0 || m.skewSwing > 0;
}

/** The camera at run time t (s), for a frame `aspect` wide. */
export function cameraAt(t: number, m: MotionState, aspect: number): Camera {
  const roll = rad(m.rotate + m.spin * t);
  const pitch = rad(m.tiltX + m.tiltSwing * Math.sin(TAU * m.tiltSpeed * t));
  const yaw = rad(m.tiltY + m.tiltSwing * Math.cos(TAU * m.tiltSpeed * t));
  const D = Math.max(0.05, m.dolly + m.dollyDepth * Math.sin(TAU * m.dollySpeed * t));
  let f = Math.max(0.02, m.zoom * Math.pow(2, m.zoomDepth * Math.sin(TAU * m.zoomSpeed * t)));
  if (m.vertigo) f *= D; // the dolly zoom: the frame stays the same size, the perspective changes
  const skew: [number, number] = [m.skewX + m.skewSwing * Math.sin(TAU * m.skewSpeed * t), m.skewY + m.skewSwing * Math.cos(TAU * m.skewSpeed * t)];

  // R = Ry(yaw) · Rx(pitch) · Rz(roll)
  const cr = Math.cos(roll), sr = Math.sin(roll), cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw);
  const Rz = [cr, -sr, 0, sr, cr, 0, 0, 0, 1];
  const Rx = [1, 0, 0, 0, cp, -sp, 0, sp, cp];
  const Ry = [cy, 0, sy, 0, 1, 0, -sy, 0, cy];
  const mul = (a: number[], b: number[]) => {
    const o = new Array(9).fill(0);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) o[r * 3 + c] += a[r * 3 + k] * b[k * 3 + c];
    return o;
  };
  const Rm = mul(Ry, mul(Rx, Rz)); // row-major
  // camera sits on its own +z axis, D from the point it looks at, which drifts with the pan
  const T = [m.panX * t * aspect, m.panY * t, 0];
  const C: [number, number, number] = [T[0] + Rm[2] * D, T[1] + Rm[5] * D, T[2] + Rm[8] * D];
  const R = new Float32Array([Rm[0], Rm[3], Rm[6], Rm[1], Rm[4], Rm[7], Rm[2], Rm[5], Rm[8]]); // column-major
  return { R, C, f, skew };
}

/**
 * Where a point on the screen lands in the frame, both in 0..1 (y up), or
 * null when that ray misses the plane (above the horizon). The shader runs
 * the same sums; this one is for the pointer.
 */
export function viewToFrame(u: number, v: number, cam: Camera, aspect: number, tile: boolean): [number, number] | null {
  const s = [(u - 0.5) * aspect, v - 0.5, -cam.f];
  const R = cam.R; // column-major
  const d = [R[0] * s[0] + R[3] * s[1] + R[6] * s[2], R[1] * s[0] + R[4] * s[1] + R[7] * s[2], R[2] * s[0] + R[5] * s[1] + R[8] * s[2]];
  if (d[2] >= -1e-5) return null;
  const k = -cam.C[2] / d[2];
  let px = cam.C[0] + k * d[0], py = cam.C[1] + k * d[1];
  [px, py] = [px + cam.skew[0] * py, py + cam.skew[1] * px];
  let x = px / aspect + 0.5, y = py + 0.5;
  if (tile) { x -= Math.floor(x); y -= Math.floor(y); }
  else if (x < 0 || y < 0 || x > 1 || y > 1) return null;
  return [x, y];
}

export const CAMERA_FRAG = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uView;   // the finished frame, mipmapped
uniform vec2  uCanvas;     // px
uniform mat3  uR;
uniform vec3  uC;
uniform float uF;
uniform vec2  uSkew;
uniform int   uTile;
uniform vec3  uOut;
out vec4 frag;
void main() {
  float aspect = uCanvas.x / uCanvas.y;
  vec2 s = (gl_FragCoord.xy / uCanvas - 0.5) * vec2(aspect, 1.0);
  vec3 d = uR * vec3(s, -uF);
  if (d.z >= -1e-5) { frag = vec4(uOut, 1.0); return; } // above the horizon: no plane to see
  float k = -uC.z / d.z;
  vec2 p = uC.xy + k * d.xy;
  p = vec2(p.x + uSkew.x * p.y, p.y + uSkew.y * p.x);
  vec2 uv = p / vec2(aspect, 1.0) + 0.5;
  if (uTile == 0 && (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0))))) { frag = vec4(uOut, 1.0); return; }
  frag = vec4(texture(uView, uv).rgb, 1.0); // REPEAT wrap tiles the frame
}`;
