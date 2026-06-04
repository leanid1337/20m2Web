/**
 * shader-background.js
 * WebGL plasma wave shader — teal palette, scoped to a container element.
 * Usage:  const cleanup = initShaderBackground(containerEl);
 *         Call cleanup() to teardown (cancel RAF, remove ResizeObserver + canvas).
 */

// ── Vertex shader ─────────────────────────────────────────────────────────────
const VERT_SRC = /* glsl */`
  attribute vec2 a_position;
  void main() {
    gl_Position = vec4(a_position, 0.0, 1.0);
  }
`;

// ── Fragment shader — plasma flowing ribbons, teal on cream ──────────────────
const FRAG_SRC = /* glsl */`
precision highp float;
uniform vec2 iResolution;
uniform float iTime;

const float overallSpeed = 0.15;
const float gridSmoothWidth = 0.015;
const float axisWidth = 0.05;
const float majorLineWidth = 0.025;
const float minorLineWidth = 0.0125;
const float majorLineFrequency = 5.0;
const float minorLineFrequency = 1.0;
const float scale = 5.0;
const float minLineWidth = 0.01;
const float maxLineWidth = 0.18;
const float lineSpeed = 1.0 * overallSpeed;
const float lineAmplitude = 0.8;
const float lineFrequency = 0.2;
const float warpSpeed = 0.2 * overallSpeed;
const float warpFrequency = 0.5;
const float warpAmplitude = 0.8;
const float offsetFrequency = 0.5;
const float offsetSpeed = 1.33 * overallSpeed;
const float minOffsetSpread = 0.6;
const float maxOffsetSpread = 2.0;
const int linesPerGroup = 12;

#define drawCircle(pos, radius, coord) smoothstep(radius + gridSmoothWidth, radius, length(coord - (pos)))
#define drawSmoothLine(pos, halfWidth, t) smoothstep(halfWidth, 0.0, abs(pos - (t)))
#define drawCrispLine(pos, halfWidth, t) smoothstep(halfWidth + gridSmoothWidth, halfWidth, abs(pos - (t)))

float random(float t) {
  return (cos(t) + cos(t * 1.3 + 1.3) + cos(t * 1.4 + 1.4)) / 3.0;
}

float getPlasmaY(float x, float horizontalFade, float offset) {
  return random(x * lineFrequency + iTime * lineSpeed) * horizontalFade * lineAmplitude + offset;
}

void main() {
  vec2 fragCoord = gl_FragCoord.xy;
  vec2 uv = fragCoord.xy / iResolution.xy;
  vec2 space = (fragCoord - iResolution.xy / 2.0) / iResolution.x * 2.0 * scale;

  float horizontalFade = 1.0 - (cos(uv.x * 6.28) * 0.5 + 0.5);
  float verticalFade = 1.0 - (cos(uv.y * 6.28) * 0.5 + 0.5);

  space.y += random(space.x * warpFrequency + iTime * warpSpeed) * warpAmplitude * (0.5 + horizontalFade);
  space.x += random(space.y * warpFrequency + iTime * warpSpeed + 2.0) * warpAmplitude * horizontalFade;

  // Teal line color — stronger, clearly visible
  vec4 lineColor = vec4(0.12, 0.68, 0.58, 1.0);
  // Both bg colors = exact #FAF8F4 — no gradient, no mismatch with wave fill
  vec4 bgColor1 = vec4(0.980, 0.973, 0.957, 1.0);
  vec4 bgColor2 = vec4(0.980, 0.973, 0.957, 1.0);

  vec4 lines = vec4(0.0);

  for(int l = 0; l < linesPerGroup; l++) {
    float normalizedLineIndex = float(l) / float(linesPerGroup);
    float offsetTime = iTime * offsetSpeed;
    float offsetPosition = float(l) + space.x * offsetFrequency;
    float rand = random(offsetPosition + offsetTime) * 0.5 + 0.5;
    float halfWidth = mix(minLineWidth, maxLineWidth, rand * horizontalFade) / 2.0;
    float offset = random(offsetPosition + offsetTime * (1.0 + normalizedLineIndex)) * mix(minOffsetSpread, maxOffsetSpread, horizontalFade);
    float linePosition = getPlasmaY(space.x, horizontalFade, offset);
    float line = drawSmoothLine(linePosition, halfWidth, space.y) / 2.0
               + drawCrispLine(linePosition, halfWidth * 0.15, space.y);

    float circleX = mod(float(l) + iTime * lineSpeed, 25.0) - 12.0;
    vec2 circlePosition = vec2(circleX, getPlasmaY(circleX, horizontalFade, offset));
    float circle = drawCircle(circlePosition, 0.015, space) * 4.0;

    line = line + circle;
    lines += line * lineColor * rand * 0.65;
  }

  vec4 fragColor = mix(bgColor1, bgColor2, uv.x);
  /* removed verticalFade darkening — keeps bg uniform so it matches wave fill */
  fragColor.a = 1.0;
  fragColor += lines;

  gl_FragColor = fragColor;
}
`;

// ── Helpers ───────────────────────────────────────────────────────────────────
function createShader(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    console.error('[shader-background] compile error:', gl.getShaderInfoLog(sh));
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

function createProgram(gl, vertSrc, fragSrc) {
  const vert = createShader(gl, gl.VERTEX_SHADER,   vertSrc);
  const frag = createShader(gl, gl.FRAGMENT_SHADER, fragSrc);
  if (!vert || !frag) return null;

  const prog = gl.createProgram();
  gl.attachShader(prog, vert);
  gl.attachShader(prog, frag);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    console.error('[shader-background] link error:', gl.getProgramInfoLog(prog));
    return null;
  }
  gl.deleteShader(vert);
  gl.deleteShader(frag);
  return prog;
}

// ── Public API ────────────────────────────────────────────────────────────────
/**
 * @param {HTMLElement} container  — the teal card element
 * @returns {() => void}           — cleanup function
 */
export function initShaderBackground(container) {
  // ── Canvas ────────────────────────────────────────────────────────────
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, {
    position: 'absolute',
    top:    '0',
    left:   '0',
    width:  '100%',
    height: '100%',
    zIndex: '0',
    pointerEvents: 'none',
    display: 'block',
  });
  container.insertBefore(canvas, container.firstChild);

  // ── WebGL context ─────────────────────────────────────────────────────
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false })
          || canvas.getContext('experimental-webgl', { antialias: false, alpha: false });

  if (!gl) {
    console.warn('[shader-background] WebGL not available — falling back to CSS.');
    canvas.remove();
    return () => {};
  }

  // ── Compile & link ────────────────────────────────────────────────────
  const prog = createProgram(gl, VERT_SRC, FRAG_SRC);
  if (!prog) { canvas.remove(); return () => {}; }

  // Full-screen quad (two triangles)
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
    -1, -1,   1, -1,  -1,  1,
    -1,  1,   1, -1,   1,  1,
  ]), gl.STATIC_DRAW);

  const a_pos   = gl.getAttribLocation(prog,  'a_position');
  const u_time  = gl.getUniformLocation(prog, 'iTime');
  const u_res   = gl.getUniformLocation(prog, 'iResolution');

  // ── Sizing ────────────────────────────────────────────────────────────
  function resize() {
    const w = container.clientWidth  || 1;
    const h = container.clientHeight || 1;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width  = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
  }

  resize();

  const ro = new ResizeObserver(resize);
  ro.observe(container);

  // ── Render loop ───────────────────────────────────────────────────────
  let raf;
  const startTime = performance.now();

  function render() {
    resize();

    const elapsed = (performance.now() - startTime) / 1000;

    gl.useProgram(prog);

    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(a_pos);
    gl.vertexAttribPointer(a_pos, 2, gl.FLOAT, false, 0, 0);

    gl.uniform1f(u_time, elapsed);
    gl.uniform2f(u_res,  canvas.width, canvas.height);

    gl.drawArrays(gl.TRIANGLES, 0, 6);

    raf = requestAnimationFrame(render);
  }

  render();

  // ── Cleanup ───────────────────────────────────────────────────────────
  return function cleanup() {
    cancelAnimationFrame(raf);
    ro.disconnect();
    gl.deleteBuffer(buf);
    gl.deleteProgram(prog);
    canvas.remove();
  };
}
