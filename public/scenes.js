/* Away in a Wager — the living backgrounds.
   Each round has its own looping scene, drawn on the graphics card at half size so a normal laptop doesn't sweat.
   If public/scenes/<name>.mp4 exists, that loop plays instead. */
'use strict';
const Scenes = (() => {
  const canvas = document.getElementById('scene');
  const loopVid = document.getElementById('sceneVid');
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
  const FALLBACK = { lobby: '#0c1a3a', fire: '#2a0a08', cinema: '#1c0610', aurora: '#071b2e', booth: '#3b0716', felt: '#0b4a35', velvet: '#4a0716' };

  const HEAD = `precision highp float;
uniform vec2 R; uniform float T; uniform float K;
float h1(float n){return fract(sin(n*127.1)*43758.5453);}
float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*ns(p);p=p*2.03+7.1;a*=.5;}return s;}
/* falling snow or glitter: size, speed, cells across */
float flakes(vec2 p,float cells,float speed,float size,float seed){
  p.y+=T*speed; p*=cells; vec2 id=floor(p); vec2 f=fract(p)-.5;
  float r=h2(id+seed); vec2 o=vec2(h2(id+seed+3.1)-.5,h2(id+seed+9.7)-.5)*.6;
  o.x+=sin(T*.7+r*40.)*.16; float d=length(f-o);
  return smoothstep(size,size*.25,d)*step(.45,r);}
vec3 grade(vec3 c,vec2 q){float v=smoothstep(1.35,.35,length((q-.5)*vec2(1.25,1.)*1.35));c*=mix(.42,1.,v);c+=(h2(gl_FragCoord.xy+fract(T)*91.)-.5)*.018;return c;}
`;
  const SRC = {
    // snowy town at night, warm windows, a string of bulbs swinging overhead
    lobby: `void main(){vec2 q=gl_FragCoord.xy/R;float a=R.x/R.y;vec2 p=vec2(q.x*a,q.y);
vec3 c=mix(vec3(.09,.16,.36),vec3(.02,.045,.13),q.y);
vec2 m=vec2(a*.8,.8);float md=length(p-m);c+=vec3(1.,.93,.75)*smoothstep(.058,.053,md)*.95;c+=vec3(.75,.8,1.)*.075/(md*4.+.12)*.55;
float st=step(.9975,h2(floor(gl_FragCoord.xy/2.)));c+=st*.6*(.5+.5*sin(T*2.+h2(floor(gl_FragCoord.xy/2.))*900.))*smoothstep(.35,.8,q.y);
for(int L=0;L<3;L++){float l=float(L);float sc=mix(7.,3.6,l/2.);float dx=p.x*sc+l*17.3+T*(.004+.006*l);float id=floor(dx);float f=fract(dx);
 float w=.10+.0*l;float base=mix(.27,.09,l/2.);float hh=base+h1(id+l*31.)*mix(.13,.17,l/2.);
 float roof=(.5-abs(f-.5))*mix(.09,.17,l/2.)*step(.35,h1(id*3.+l));float top=hh+roof;
 vec3 wall=mix(vec3(.075,.12,.27),vec3(.02,.035,.09),l/2.);
 float in_=smoothstep(top+.002,top-.002,q.y);c=mix(c,wall,in_);
 float snow=smoothstep(top+.011,top+.007,q.y)*smoothstep(top-.007,top-.002,q.y);c=mix(c,vec3(.72,.82,1.)*mix(.55,.95,l/2.),snow);
 vec2 g=vec2(f*3.,(q.y)*mix(30.,17.,l/2.));vec2 gi=floor(g);vec2 gf=fract(g);float lit=step(.52,h2(gi+vec2(id*5.,l*13.)));
 float win=step(.24,gf.x)*step(gf.x,.76)*step(.22,gf.y)*step(gf.y,.78)*step(q.y,hh-.02)*step(.05,q.y);
 float fl=.8+.2*sin(T*(1.+h2(gi)*3.)+h2(gi)*40.);c=mix(c,vec3(1.,.74,.34)*fl,win*lit*in_*mix(.55,.95,l/2.));}
float drift=.055+.02*sin(p.x*2.2)+.012*sin(p.x*5.1+1.);c=mix(c,vec3(.68,.78,.98)*(.55+.4*q.y/.08),smoothstep(drift+.004,drift-.004,q.y));
for(int B=0;B<2;B++){float b=float(B);float x=p.x*1.15+b*.5;float k=fract(x);float sag=.955-b*.055-(1.-pow(2.*k-1.,2.))*(.07+.012*sin(T*.8+b*2.+floor(x)));
 float d=abs(q.y-sag);c=mix(c,vec3(.01,.02,.05),smoothstep(.0022,.0010,d));
 float n=9.;float bi=floor(k*n);float bx=(bi+.5)/n;float by=.955-b*.055-(1.-pow(2.*bx-1.,2.))*(.07+.012*sin(T*.8+b*2.+floor(x)))-.014;
 vec2 bd=vec2((k-bx)/1.15,q.y-by);float r=length(bd);float hue=mod(bi+floor(x)*2.+b,4.);
 vec3 bc=hue<.5?vec3(1.,.27,.2):hue<1.5?vec3(1.,.8,.35):hue<2.5?vec3(.35,.95,.5):vec3(.45,.68,1.);
 float on=.55+.45*step(.5,fract(T*.5+hue*.25));c+=bc*on*(smoothstep(.0095,.006,r)+.0011/(r*r*9.+.0011)*.32);}
float s=flakes(p,9.,.045,.10,1.)*.55+flakes(p,16.,.032,.10,5.)*.4+flakes(p,5.,.075,.085,9.)*.75;c+=vec3(.9,.95,1.)*s*.75;
gl_FragColor=vec4(grade(c,q),1.);}`,
    // a hearth roaring along the bottom of the screen, embers going up
    fire: `void main(){vec2 q=gl_FragCoord.xy/R;float a=R.x/R.y;vec2 p=vec2(q.x*a,q.y);
vec3 c=mix(vec3(.24,.055,.03),vec3(.055,.012,.02),smoothstep(0.,.95,q.y));
c+=vec3(.55,.16,.03)*pow(1.-q.y,3.)*(.5+.09*sin(T*3.1)+.06*sin(T*7.3));
for(int L=0;L<3;L++){float l=float(L);float s=2.2+l*1.3;vec2 u=vec2(p.x*s+l*9.,q.y*s*1.15-T*(1.05+l*.45));
 float w=fbm(u*.8+vec2(0.,T*.2));float n=fbm(u*1.6+w*1.5);float hgt=.42-l*.08+.13*sin(p.x*3.+l*2.+T*.6);
 float f=clamp(n*1.55-(q.y/hgt)*1.02,0.,1.);f=pow(f,1.25);
 vec3 fc=mix(vec3(.85,.10,.02),vec3(1.,.55,.10),smoothstep(.05,.45,f));fc=mix(fc,vec3(1.,.92,.55),smoothstep(.42,.85,f));
 c=mix(c,fc*vec3(.80,.74,.70),smoothstep(.02,.30,f)*(.80-l*.18));}
for(int i=0;i<34;i++){float n=float(i);float sp=.09+h1(n)*.16;float y=fract(h1(n+5.)+T*sp);float x=(h1(n+11.)+.05*sin(T*1.3+n)+.03*sin(y*9.+n))*a;
 float d=length(p-vec2(x,y*1.05));float b=(1.-y)*(.6+.4*sin(T*9.+n*7.));c+=vec3(1.,.5,.14)*b*(.0000085/(d*d+.0000075))*1.2;}
gl_FragColor=vec4(grade(c,q),1.);}`,
    // picture house: curtains either side, a dusty projector beam across the dark
    cinema: `void main(){vec2 q=gl_FragCoord.xy/R;float a=R.x/R.y;vec2 p=vec2(q.x*a,q.y);
vec3 c=mix(vec3(.10,.028,.055),vec3(.035,.012,.035),q.y);
vec2 src=vec2(a*1.04,1.10);vec2 d=p-src;float ang=atan(d.y,d.x)+3.14159;float r=length(d);
float beam=smoothstep(.40,.0,abs(ang-.62))*exp(-r*.42);float flick=.90+.07*sin(T*11.)*sin(T*3.7)+.04*h1(floor(T*12.));
float shafts=.62+.38*fbm(vec2(ang*16.,T*.22));float dust=fbm(p*3.+vec2(T*.05,-T*.02));
c+=vec3(1.,.90,.70)*beam*flick*shafts*(.42+.55*dust)*.72;
float mo=flakes(p*vec2(1.,1.),12.,-.018,.055,2.)+flakes(p+.3,20.,-.011,.06,8.)*.7;c+=vec3(1.,.93,.78)*mo*beam*1.25;
float side=min(q.x,1.-q.x);float wv=.012*sin(q.y*5.+T*.5+step(.5,q.x)*2.);float edge=.135+.055*pow(1.-q.y,2.)+wv;
float fx=side/edge;float fold=.5+.5*sin(fx*24.+sin(q.y*3.+T*.4)*.8);vec3 vel=mix(vec3(.20,.012,.045),vec3(.66,.055,.13),fold*fold);vel*=.55+.45*smoothstep(1.,.2,fx)+beam*.5;
c=mix(c,vel,smoothstep(edge+.002,edge-.002,side));
float sw=.955-.05*pow(abs(fract(q.x*5.)*2.-1.),2.)*-1.-.075;float vf=.5+.5*sin(q.x*150.);
c=mix(c,mix(vec3(.17,.01,.04),vec3(.58,.045,.115),vf),smoothstep(sw-.003,sw+.003,q.y));c+=vec3(1.,.77,.35)*smoothstep(.0055,.002,abs(q.y-sw))*.75;
gl_FragColor=vec4(grade(c,q),1.);}`,
    // northern lights over a ridge, for the ones about to do something brave
    aurora: `void main(){vec2 q=gl_FragCoord.xy/R;float a=R.x/R.y;vec2 p=vec2(q.x*a,q.y);
vec3 c=mix(vec3(.05,.17,.25),vec3(.012,.03,.10),smoothstep(.1,1.,q.y));
float sd=h2(floor(gl_FragCoord.xy/2.));c+=step(.9972,sd)*(.35+.35*sin(T*1.7+sd*8000.))*smoothstep(.3,.6,q.y);
for(int L=0;L<3;L++){float l=float(L);float x=p.x*(1.05+l*.33)+l*4.;float line=.50+.13*l+.10*sin(x*1.25+T*.13+l)+.07*fbm(vec2(x*1.4,T*.09+l*3.));
 float up=q.y-line;float ray=.45+.55*fbm(vec2(x*13.+T*.25,l*7.+T*.10));float band=smoothstep(-.018,.035,up)*exp(-max(up,0.)*(5.6-l*.9))*ray;
 vec3 ac=mix(vec3(.13,1.,.55),vec3(.42,.35,1.),smoothstep(.0,.34,up)+l*.16);c+=ac*band*(.72-l*.13)*(.8+.2*sin(T*.5+l*2.));}
for(int L=0;L<3;L++){float l=float(L);float x=p.x*(1.5+l*1.0)+l*13.;float hh=.36-l*.095+.15*(1.-abs(fract(x*.42)*2.-1.))*(.55+.45*h1(floor(x*.42)+l))+.055*fbm(vec2(x*4.,l));
 vec3 mc=mix(vec3(.06,.15,.24),vec3(.018,.045,.085),l/2.);float cap=smoothstep(hh-.075,hh-.004,q.y+.045*fbm(vec2(x*9.,q.y*14.)));mc=mix(mc,vec3(.42,.72,.80)*(1.-l*.26),cap*.62);
 c=mix(c,mc,smoothstep(hh+.002,hh-.002,q.y));}
c+=vec3(.9,1.,1.)*(flakes(p,8.,.038,.09,3.)*.45+flakes(p,15.,.026,.10,6.)*.3);
gl_FragColor=vec4(grade(c,q),1.);}`,
    // photo booth: pink curtain, bulbs round the edge, the odd flash
    booth: `void main(){vec2 q=gl_FragCoord.xy/R;float a=R.x/R.y;vec2 p=vec2(q.x*a,q.y);
float w=sin(q.y*2.6+T*.45)*.05+sin(q.y*6.+T*.3)*.012;float f=(p.x+w)*25.;float fold=.5+.5*sin(f+.9*sin(f*.23)+.6*sin(f*.5));float hi=pow(fold,3.);
vec3 c=mix(vec3(.24,.02,.085),vec3(.58,.075,.18),fold);c+=vec3(1.,.45,.45)*hi*.06;c*=.72+.28*smoothstep(0.,.8,q.y);
c*=.62+.5*exp(-pow(length(p-vec2(a*.5,.62))*1.05,2.));
float t=T*.23;float k=fract(t);float fl=exp(-k*26.)*step(.35,h1(floor(t)))+.6*exp(-abs(k-.045)*60.)*step(.6,h1(floor(t)+4.));
vec2 fp=vec2(h1(floor(t)+2.)*a,.75+.2*h1(floor(t)+7.));c+=vec3(1.,.97,.95)*fl*(.30+.55*exp(-length(p-fp)*2.2));
for(int i=0;i<16;i++){float n=float(i);vec2 o=vec2((h1(n)+.02*sin(T*.3+n))*a,h1(n+20.)+.02*sin(T*.4+n*2.));float r=.03+.055*h1(n+40.);float d=length(p-o);
 c+=mix(vec3(1.,.75,.4),vec3(1.,.4,.55),h1(n+60.))*smoothstep(r,r*.82,d)*(.035+.035*sin(T*(.5+h1(n))+n));}
gl_FragColor=vec4(grade(c,q),1.);}`,
    // card table under a swinging lamp, smoke curling through the light
    felt: `void main(){vec2 q=gl_FragCoord.xy/R;float a=R.x/R.y;vec2 p=vec2(q.x*a,q.y);
float g=h2(floor(gl_FragCoord.xy/1.5))*.5+ns(p*190.)*.5;vec3 c=vec3(.035,.33,.225)*(.80+.26*g);
vec2 l=vec2(a*.5+.16*sin(T*.55),.60+.025*sin(T*1.1));float d=length((p-l)*vec2(.86,1.));float pool=exp(-d*d*2.1);c*=.16+1.22*pool;c+=vec3(.40,.27,.08)*pool*.20;
vec2 e=(q-.5)*vec2(1.,1.);float arc=length(vec2(p.x-a*.5,(p.y-1.34)*1.12));c=mix(c,vec3(.92,.78,.42)*(.35+.65*pool),smoothstep(.0032,.0012,abs(arc-.86))*.38);c=mix(c,vec3(.92,.78,.42)*(.35+.65*pool),smoothstep(.0022,.0008,abs(arc-.885))*.30);
float sm=fbm(vec2(p.x*1.6+T*.045,p.y*2.1-T*.075)+fbm(p*2.+T*.05)*1.2);c+=vec3(.75,.82,.72)*smoothstep(.45,.85,sm)*pool*.15;
gl_FragColor=vec4(grade(c,q),1.);}`,
    // the big red curtain, gold falling: chip counts and the finish
    velvet: `void main(){vec2 q=gl_FragCoord.xy/R;float a=R.x/R.y;vec2 p=vec2(q.x*a,q.y);
float w=.035*sin(q.y*2.2+T*.35)+.012*sin(q.y*5.+T*.6+p.x*2.);float f=(p.x+w)*27.;float fold=.5+.5*sin(f+1.1*sin(f*.21+1.)+.5*sin(f*.47));
vec3 c=mix(vec3(.19,.010,.04),vec3(.47,.035,.09),fold*fold);c+=vec3(1.,.42,.36)*pow(fold,9.)*.05;
float sp=exp(-pow(length((p-vec2(a*.5+.22*sin(T*.21),.58))*vec2(.9,1.)),2.)*2.3);c*=.40+.95*sp;c+=vec3(.35,.16,.05)*sp*.13;
float gl1=flakes(p,20.,.07,.085,1.)*(.35+.65*abs(sin(T*4.+floor(p.x*20.)*2.3+floor((p.y+T*.07)*20.))));float gl2=flakes(p,12.,.10,.06,7.)*(.35+.65*abs(sin(T*3.+floor(p.x*12.)*1.7)));
c+=vec3(1.,.80,.36)*(gl1*.65+gl2*.95);
gl_FragColor=vec4(grade(c,q),1.);}`,
  };
  const VERT = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
  const progs = {};
  let wanted = null, swap = 0, current = null, paused = false, raf = 0, last = 0, t = 40, videos = [], scale = 0.5, slow = 0;

  function build(name) {
    if (progs[name] !== undefined) return progs[name];
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(name + ': ' + gl.getShaderInfoLog(s)); return s; };
    try {
      const pr = gl.createProgram();
      gl.attachShader(pr, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, HEAD + SRC[name]));
      gl.bindAttribLocation(pr, 0, 'p'); gl.linkProgram(pr);
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
      progs[name] = { pr, R: gl.getUniformLocation(pr, 'R'), T: gl.getUniformLocation(pr, 'T') };
    } catch (e) { console.warn('Scene failed', e.message); progs[name] = null; }
    return progs[name];
  }
  if (gl) {
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  }
  function size() {
    canvas.width = Math.max(2, Math.round(innerWidth * scale)); canvas.height = Math.max(2, Math.round(innerHeight * scale));
    if (gl) gl.viewport(0, 0, canvas.width, canvas.height);
  }
  size(); addEventListener('resize', size);

  function draw() {
    const p = gl && current && progs[current]; if (!p) return;
    gl.useProgram(p.pr); gl.uniform2f(p.R, canvas.width, canvas.height); gl.uniform1f(p.T, t % 3600); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function loop(now) {
    raf = requestAnimationFrame(loop);
    if (paused || now - last < 31) return; // about 30 frames a second is plenty for a backdrop
    const dt = Math.min(0.1, (now - last) / 1000); last = now; t += calm ? 0 : dt;
    // struggling laptop: drop the resolution rather than the frame rate
    slow = slow * 0.95 + (dt > 0.055 ? 1 : 0) * 0.05;
    if (slow > 0.6 && scale > 0.26) { scale = Math.max(0.25, scale * 0.75); slow = 0; size(); }
    draw();
  }
  return {
    set(name) {
      if (!SRC[name] || name === wanted) return;
      wanted = name; clearTimeout(swap);
      if (!current) return this._now(name);
      canvas.style.opacity = loopVid.style.opacity = 0;
      swap = setTimeout(() => { this._now(name); canvas.style.opacity = loopVid.style.opacity = 1; }, 260);
    },
    _now(name) {
      current = name; document.body.dataset.scene = name;
      const vid = videos.includes(name);
      loopVid.classList.toggle('on', vid);
      if (vid) { loopVid.src = `/static/scenes/${name}.mp4`; loopVid.play().catch(() => {}); } else loopVid.pause();
      canvas.style.background = FALLBACK[name];
      if (gl && !vid) { build(name); draw(); if (!raf) raf = requestAnimationFrame(loop); }
      canvas.style.visibility = vid ? 'hidden' : 'visible';
    },
    videos(list) { videos = list || []; },
    pause(on) { paused = !!on; if (loopVid.classList.contains('on')) { if (on) loopVid.pause(); else loopVid.play().catch(() => {}); } },
    get name() { return current; },
    names: Object.keys(SRC),
    _still(name, time) { current = name; t = time; if (!build(name)) return false; draw(); return true; }, // used by the tests
  };
})();
