'use strict';
/* ============ 3D-кубик: цельный скруглённый куб в WebGL (трассировка SDF), без щелей на рёбрах и углах ============
   Система координат как в CSS 3D (x вправо, y вниз, z к зрителю). Движением управляет dice.js. */
const Cube = (() => {
  const SIZE = 280, HALF = 60, RAD = 17;       // холст больше кубика, чтобы углы не обрезались при вращении
  const PIPS = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
  const FACES = [[0, 0], [0, 90], [90, 0], [-90, 0], [0, -90], [0, 180]]; // повороты граней 1..6: [rx, ry]
  const cv = $('#cubeCv'), gl = cv.getContext('webgl', { premultipliedAlpha: true, antialias: false });
  const rot = (m, x, y) => m.rotateAxisAngle(1, 0, 0, x).rotateAxisAngle(0, 1, 0, y);
  const pips = [];
  FACES.forEach(([x, y], f) => PIPS[f + 1].forEach(cell => {
    const p = rot(new DOMMatrix(), x, y).transformPoint(new DOMPoint(((cell - 1) % 3 - 1) * 27, (Math.floor((cell - 1) / 3) - 1) * 27, HALF));
    pips.push(p.x, p.y, p.z);
  }));
  const N = pips.length / 3;
  const VS = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
  const FS = `precision highp float;
    uniform mat3 M; uniform vec3 P[${N}]; uniform float res,dpr,sc,gold,sheen;
    float box(vec3 p){vec3 q=abs(p)-vec3(${HALF - RAD}.);return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-${RAD}.;}
    void main(){
      vec2 s=vec2(gl_FragCoord.x-res*.5,res*.5-gl_FragCoord.y)/dpr;
      vec3 ro=vec3(0.,0.,620.)*M, rd=normalize(vec3(s/sc,-620.))*M;   /* v*M — поворот в координаты кубика */
      /* сначала пересечение с описанным кубом (с запасом 1.1 на сглаживание контура): мимо — сразу выходим */
      vec3 inv=1./(rd+vec3(equal(rd,vec3(0.)))*1e-6), mid=-ro*inv, ext=abs(inv)*${HALF + 1.1};
      vec3 t0=mid-ext, t1=mid+ext;
      float t=max(max(t0.x,t0.y),t0.z), tf=min(min(t1.x,t1.y),t1.z); if(t>tf) discard;
      float px=1./(dpr*sc), best=1e5, bt=t;
      /* плоская часть грани считается точно, без шагов; трассируются только скругления — так кубик заметно легче для телефона */
      vec3 f0=mid-abs(inv)*${HALF}.; float th=max(max(f0.x,f0.y),f0.z);
      if(dot(step(vec3(${HALF - RAD}.),abs(ro+rd*th)),vec3(1.))<1.5){ best=0.; bt=th; }
      else for(int i=0;i<48;i++){ float d=box(ro+rd*t); if(d<best){best=d;bt=t;} if(d<.04||t>tf) break; t+=d; }
      /* допуск .05: всё, что луч достал, полностью непрозрачно (иначе на гранях проступают разводы); полутон — только контур */
      float alpha=clamp(1.-(best-.05)/px,0.,1.); if(alpha<=0.) discard;
      vec3 p=ro+rd*bt, q=abs(p)-vec3(${HALF - RAD}.);
      vec3 n=normalize(sign(p)*max(q,0.)+1e-5);
      float pip=0.; vec3 dn=vec3(0.);
      for(int i=0;i<${N};i++){ vec3 v=p-P[i]; float l=length(v); float k=1.-smoothstep(9.5-px,9.5+px,l); if(k>0.){pip=k; dn=-v/9.5;} }
      vec3 wn=M*normalize(n+dn*.7*pip);                                /* очки — неглубокие лунки */
      vec3 L=normalize(vec3(-.45,-.7,.75)), V=vec3(0.,0.,1.);
      float dif=max(dot(wn,L),0.), spec=pow(max(dot(wn,normalize(L+V)),0.),40.);
      vec3 base=mix(vec3(1.,.965,.89),vec3(1.,.83,.45),gold);
      vec3 shade=mix(vec3(.62,.53,.45),vec3(.70,.45,.16),gold);
      vec3 col=mix(shade,base,clamp(dif*.95+.18,0.,1.));
      col+=vec3(.09,.11,.18)*pow(1.-max(dot(M*n,V),0.),2.);             /* холодный отсвет ночи по кромке */
      col=mix(col,mix(vec3(.20,.12,.04),vec3(.45,.30,.14),dif),pip);
      col+=spec*mix(.45,.15,pip);
      col+=gold*.55*exp(-pow((s.x+s.y*.5-sheen)/18.,2.))*(1.-pip);      /* блик по золоту */
      gl_FragColor=vec4(min(col,1.)*alpha,alpha);
    }`;
  let U = null;
  function init() {
    if (!gl) return;
    const prog = gl.createProgram();
    [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]].forEach(([type, src]) => {
      const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(sh));
      gl.attachShader(prog, sh);
    });
    gl.linkProgram(prog); gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(prog, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    U = {}; ['M', 'P', 'res', 'dpr', 'sc', 'gold', 'sheen'].forEach(k => U[k] = gl.getUniformLocation(prog, k));
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    cv.width = cv.height = Math.round(SIZE * dpr);
    gl.viewport(0, 0, cv.width, cv.height);
    gl.uniform3fv(U.P, new Float32Array(pips)); gl.uniform1f(U.res, cv.width); gl.uniform1f(U.dpr, dpr);
  }
  /* m — DOMMatrix поворота, sc — масштаб, gold 0..1, sheen — позиция блика (px) */
  function draw(m, sc, gold, sheen) {
    if (!U) return;
    gl.uniformMatrix3fv(U.M, false, [m.m11, m.m12, m.m13, m.m21, m.m22, m.m23, m.m31, m.m32, m.m33]);
    gl.uniform1f(U.sc, sc); gl.uniform1f(U.gold, gold); gl.uniform1f(U.sheen, sheen);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  cv.addEventListener('webglcontextlost', e => e.preventDefault());
  cv.addEventListener('webglcontextrestored', init);
  init();
  return { draw, rot, el: cv };
})();
