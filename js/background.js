// The swirl from Balatro's title screen: the same maths as the game's splash shader, without its CRT filter.
// The blue reaches further out than in the game, because the page covers the middle, and it is a little darker.
// Drawn at the game's own pixel size and scaled up with hard edges. Still for reduced motion.
(function () {
  const c = document.getElementById('bg'), gl = c.getContext('webgl', { antialias: false, powerPreference: 'low-power' });
  if (!gl) return;
  const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); return x; };
  const p = gl.createProgram();
  gl.attachShader(p, sh(gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'));
  gl.attachShader(p, sh(gl.FRAGMENT_SHADER, `precision highp float;uniform vec2 r;uniform float t;
    const vec3 RED=vec3(.996,.373,.333),BLUE=vec3(0.,.616,1.),BLACK=.6*vec3(.310,.388,.404);
    void main(){
      vec2 uv=(vec2(gl_FragCoord.x,r.y-gl_FragCoord.y)-.5*r)/length(r);float len=length(uv),s=t*.4;
      float a=atan(uv.y,uv.x)+4.6*len-1.-s*.17;
      vec2 v=30.*len*vec2(cos(a),sin(a)),w=vec2(v.x+v.y);
      s=t*2.4+1033.;
      for(int i=0;i<5;i++){
        w+=sin(max(v.x,v.y))+v;
        v+=.5*vec2(cos(5.1123314+.353*w.y+s*.131121),sin(w.x-.113*s));
        v-=cos(v.x+v.y)-sin(v.x*.711-v.y);
      }
      float k=min(2.,max(-2.,1.5+length(v)*.075-1.7));
      if(k<.2)k=(k-.2)*.6+.2;
      float red=max(0.,1.-2.*abs(1.-k)),blue=max(0.,1.-2.*k),dark=1.-min(1.,red+blue),shine=max(0.,max(red,blue)*5.-4.4);
      gl_FragColor=vec4(.8*mix(RED*red+BLUE*blue+BLACK*dark,vec3(1.),shine*.6),1.);
    }`));
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return;
  gl.useProgram(p);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.bindAttribLocation(p, 0, 'a'); gl.vertexAttribPointer(gl.getAttribLocation(p, 'a'), 2, gl.FLOAT, false, 0, 0);
  const R = gl.getUniformLocation(p, 'r'), T = gl.getUniformLocation(p, 't'), calm = matchMedia('(prefers-reduced-motion: reduce)');
  let last = 0;
  const draw = ms => { gl.viewport(0, 0, c.width, c.height); gl.uniform2f(R, c.width, c.height); gl.uniform1f(T, 30 + ms / 1000); gl.drawArrays(gl.TRIANGLES, 0, 3); };
  const size = () => {
    const d = devicePixelRatio || 1, px = Math.max(1, Math.round(Math.hypot(innerWidth, innerHeight) * d / 700)) / d;
    c.width = Math.ceil(innerWidth / px); c.height = Math.ceil(innerHeight / px); c.style.width = c.width * px + 'px'; c.style.height = c.height * px + 'px'; draw(last);
  };
  addEventListener('resize', size); size();
  const loop = ms => { if (!calm.matches && ms - last > 32) { last = ms; draw(ms); } requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
})();
