// 無聲 — 필름 렌더러 (WebGL)
// 카메라/이미지를 받아서 무성영화 필름 질감(흑백, 그레인, 플리커, 게이트 흔들림, 스크래치, 먼지, 비네팅)으로 그린다.

export const STOCKS = {
  silver: { name: '1927',    lo: [0.02, 0.02, 0.025], hi: [0.97, 0.96, 0.92], grain: 0.10, contrast: 1.38 },
  sepia:  { name: 'SEPIA',   lo: [0.11, 0.06, 0.03],  hi: [1.00, 0.90, 0.72], grain: 0.10, contrast: 1.30 },
  amber:  { name: 'NITRATE', lo: [0.13, 0.05, 0.00],  hi: [1.00, 0.80, 0.46], grain: 0.12, contrast: 1.34 },
  night:  { name: 'NIGHT',   lo: [0.00, 0.03, 0.12],  hi: [0.62, 0.80, 1.00], grain: 0.10, contrast: 1.30 },
  // 공포 장르 전용 (필름 고르기에는 나오지 않음)
  crypt:  { name: 'CRYPT',   lo: [0.00, 0.025, 0.015], hi: [0.70, 0.94, 0.76], grain: 0.13, contrast: 1.75, vig: 0.10 },
  blood:  { name: 'BLOOD',   lo: [0.05, 0.00, 0.00],  hi: [1.00, 0.40, 0.34], grain: 0.13, contrast: 1.80, vig: 0.10 },
};
export const STOCK_ORDER = ['silver', 'sepia', 'amber', 'night'];

const VS = `
attribute vec2 p;
varying vec2 v;
void main() { v = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }`;

const FS = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v;
uniform sampler2D tex;
uniform vec2 uvScale, uvOffset, texel, res, weave;
uniform float flipX, seed, flicker, grain, contrast, tilt, vigFloor;
uniform float scratchA, scratchX, scratch2X, dustSeed;
uniform vec3 lo, hi;

// 격자 무늬가 생기지 않는 해시 (Dave Hoskins, hash without sine)
float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float lum(vec2 uv) {
  vec2 t = uvOffset + vec2(uv.x, 1.0 - uv.y) * uvScale;
  return dot(texture2D(tex, t).rgb, vec3(0.299, 0.587, 0.114));
}
void main() {
  // 더치 앵글: 화면 기울이기 (가장자리가 비지 않게 살짝 확대)
  vec2 uv = v - 0.5;
  float aspect = res.x / res.y;
  uv.x *= aspect;
  float cs = cos(tilt), sn = sin(tilt);
  uv = vec2(cs * uv.x - sn * uv.y, sn * uv.x + cs * uv.y);
  uv.x /= aspect;
  uv = uv / (1.0 + abs(tilt) * 1.8) + 0.5 + weave;
  if (flipX > 0.5) uv.x = 1.0 - uv.x;

  // 옛 렌즈처럼 살짝 무르게
  float l = lum(uv) * 0.4
          + (lum(uv + vec2(texel.x, 0.0)) + lum(uv - vec2(texel.x, 0.0))
           + lum(uv + vec2(0.0, texel.y)) + lum(uv - vec2(0.0, texel.y))) * 0.15;

  // 오소크로매틱 필름 같은 강한 대비
  l = clamp((l - 0.5) * contrast + 0.52, 0.0, 1.0);
  l = mix(l, l * l * (3.0 - 2.0 * l), 0.6);

  // 그레인
  vec2 gp = floor(v * res / 1.5);
  float g = hash(gp + seed * 91.7) + hash(gp + seed * 37.1 + 3.7) - 1.0;
  l += g * grain;

  // 플리커
  l *= flicker;

  // 비네팅
  vec2 d = v - 0.5;
  float vig = smoothstep(0.95, 0.25, length(d * vec2(1.0, 0.92)));
  l *= mix(vigFloor, 1.0, vig);

  // 스크래치 (밝은 선은 끊어지게, 어두운 선은 가늘게)
  float sA = 1.0 - smoothstep(0.0, 0.0012, abs(v.x - scratchX));
  sA *= step(0.15, hash(vec2(floor(v.y * 40.0), seed)));
  l = mix(l, 0.95, scratchA * sA);
  float sB = 1.0 - smoothstep(0.0, 0.0008, abs(v.x - scratch2X));
  l = mix(l, 0.03, 0.7 * sB);

  // 먼지
  vec2 cell = floor(v * res / 4.0);
  if (hash(cell + dustSeed) > 0.9996) {
    l = hash(cell + dustSeed + 1.3) > 0.5 ? 0.95 : 0.02;
  }

  l = clamp(l, 0.0, 1.0);
  gl_FragColor = vec4(mix(lo, hi, l), 1.0);
}`;

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  return s;
}

export class FilmRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    const opts = { preserveDrawingBuffer: true, antialias: false, alpha: false, premultipliedAlpha: false };
    const gl = canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts);
    if (!gl) throw new Error('WebGL을 사용할 수 없어요');
    this.gl = gl;

    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    this.prog = prog;

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    this.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    this.u = {};
    for (const n of ['tex', 'uvScale', 'uvOffset', 'texel', 'res', 'weave', 'flipX', 'seed', 'flicker',
      'grain', 'contrast', 'tilt', 'vigFloor', 'scratchA', 'scratchX', 'scratch2X', 'dustSeed', 'lo', 'hi']) {
      this.u[n] = gl.getUniformLocation(prog, n);
    }
    gl.uniform1i(this.u.tex, 0);

    this.stock = STOCKS.silver;
    this.intensity = 1; // 공포 장르는 더 거칠게
    this.fx = { seed: 0, flicker: 1, wx: 0, wy: 0, scratchLife: 0, scratchX: 0.5, scratch2X: -1, dustSeed: 0 };
    this.tick();
  }

  setStock(key) { this.stock = STOCKS[key] || STOCKS.silver; }
  setIntensity(k) { this.intensity = k; }

  /** 프레임마다 한 번: 필름의 무작위 요소를 다음 상태로 */
  tick() {
    const f = this.fx, r = Math.random, k = this.intensity;
    f.seed = r() * 100;
    if (k > 1 && r() < 0.06) f.flicker = 0.55 + r() * 0.2; // 전구가 나가는 듯한 깜빡임
    else f.flicker = r() < 0.04 * k ? 0.84 + r() * 0.05 : 0.93 + r() * 0.09;
    const wx = 0.003 * k, wy = 0.005 * k;
    f.wx = Math.max(-wx, Math.min(wx, f.wx * 0.7 + (r() - 0.5) * 0.0025 * k));
    f.wy = Math.max(-wy, Math.min(wy, f.wy * 0.6 + (r() - 0.5) * 0.004 * k));
    if (f.scratchLife > 0) {
      f.scratchLife--;
      f.scratchX += (r() - 0.5) * 0.002;
    } else if (r() < 0.06 * k) {
      f.scratchLife = 3 + Math.floor(r() * 10);
      f.scratchX = 0.08 + r() * 0.84;
    }
    f.scratch2X = r() < 0.1 * k ? r() : -1;
    f.dustSeed = r() * 1000;
  }

  upload(src) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
  }

  /** 업로드된 텍스처를 viewport 영역에 커버 크롭으로 그린다 */
  render(sw, sh, { flipX = false, stock = null, viewport = null, tilt = 0 } = {}) {
    const gl = this.gl, u = this.u, f = this.fx;
    const st = stock ? (STOCKS[stock] || this.stock) : this.stock;
    const vp = viewport || [0, 0, this.canvas.width, this.canvas.height];
    gl.viewport(vp[0], vp[1], vp[2], vp[3]);

    const ta = vp[2] / vp[3], sa = sw / sh;
    let sx = 1, sy = 1;
    if (sa > ta) sx = ta / sa; else sy = sa / ta;
    gl.uniform2f(u.uvScale, sx, sy);
    gl.uniform2f(u.uvOffset, (1 - sx) / 2, (1 - sy) / 2);
    gl.uniform2f(u.res, vp[2], vp[3]);
    gl.uniform2f(u.texel, 1.1 / vp[2], 1.1 / vp[3]);
    gl.uniform2f(u.weave, f.wx, f.wy);
    gl.uniform1f(u.flipX, flipX ? 1 : 0);
    gl.uniform1f(u.seed, f.seed);
    gl.uniform1f(u.flicker, f.flicker);
    gl.uniform1f(u.grain, st.grain);
    gl.uniform1f(u.contrast, st.contrast);
    gl.uniform1f(u.tilt, tilt);
    gl.uniform1f(u.vigFloor, st.vig ?? 0.35);
    gl.uniform1f(u.scratchA, f.scratchLife > 0 ? 0.55 : 0);
    gl.uniform1f(u.scratchX, f.scratchX);
    gl.uniform1f(u.scratch2X, f.scratch2X);
    gl.uniform1f(u.dustSeed, f.dustSeed);
    gl.uniform3fv(u.lo, st.lo);
    gl.uniform3fv(u.hi, st.hi);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  draw(src, sw, sh, opts) {
    this.upload(src);
    this.render(sw, sh, opts);
  }
}
