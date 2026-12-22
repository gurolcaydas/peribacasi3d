// Malzemeler: bütün renk ve doku gölgelendiricide üretilir, resim dosyası yoktur.

/** Döşenebilir 3B gürültü dokusu: R = değer, GBA = eğim */
function noiseTexture() {
  const N = 64, C = 16, r = makeRng(42), cell = new Float32Array(C ** 3).map(() => r());
  const val = new Float32Array(N ** 3), data = new Uint8Array(N ** 3 * 4);
  const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
  const L = (x, y, z) => cell[(x & 15) + C * ((y & 15) + C * (z & 15))];
  for (let k = 0; k < N; k++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = i >> 2, y = j >> 2, z = k >> 2, u = fade((i & 3) / 4), v = fade((j & 3) / 4), w = fade((k & 3) / 4);
    const p = d => lerp(lerp(L(x, y, z + d), L(x + 1, y, z + d), u), lerp(L(x, y + 1, z + d), L(x + 1, y + 1, z + d), u), v);
    val[i + N * (j + N * k)] = lerp(p(0), p(1), w);
  }
  const V = (i, j, k) => val[(i & 63) + N * ((j & 63) + N * (k & 63))];
  for (let k = 0; k < N; k++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const o = (i + N * (j + N * k)) * 4, g = d => clamp(d * 2 / 4 + 0.5, 0, 1) * 255;
    data[o] = V(i, j, k) * 255;
    data[o + 1] = g(V(i + 1, j, k) - V(i - 1, j, k));
    data[o + 2] = g(V(i, j + 1, k) - V(i, j - 1, k));
    data[o + 3] = g(V(i, j, k + 1) - V(i, j, k - 1));
  }
  const t = new THREE.Data3DTexture(data, N, N, N);
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.unpackAlignment = 1; t.needsUpdate = true;
  return t;
}

const U = {
  uNoise: { value: null }, uTime: { value: 0 }, uSnow: { value: 0 }, uNight: { value: 0 }, uOver: { value: 0 },
  uSun: { value: new THREE.Vector3(0, 1, 0) }, uMoon: { value: new THREE.Vector3(-0.42, 0.42, -1).normalize() },
  uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() },
};

const GLSL = `
uniform highp sampler3D uNoise;
uniform float uTime,uSnow,uNight,uOver;
uniform vec3 uSun,uMoon,uZen,uHor,uGlow;
vec4 N(vec3 p){vec4 t=texture(uNoise,p/16.);return vec4(t.r,(t.gba-.5)*4.);}
vec3 skyBase(vec3 d){
  float up=max(d.y,0.);
  vec3 c=mix(uZen,uHor,pow(1.-up,4.5));
  float s=max(dot(d,uSun),0.);
  c+=uGlow*(pow(s,5.)*.5+pow(s,40.)*.8)*exp(-up*3.);
  return c;
}`;

const SNOW = 'vec3(.84,.885,.95)';

/** Standart malzemeye dünya konumu, yüzey bloğu ve gökyüzüyle aynı renkte pus ekler */
function surface(base, { surf, attrs = '', varyings = '', vert = '', haze = null, cast = '' }) {
  base.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uTime,uSnow;varying vec3 vW;${varyings}${attrs}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${cast}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 wp=vec4(transformed,1.);
        #ifdef USE_INSTANCING
        wp=instanceMatrix*wp;
        #endif
        vW=(modelMatrix*wp).xyz;${vert}`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vW;${varyings}${GLSL}`)
      .replace('#include <normal_fragment_maps>', `
        vec3 G=normalize((vec4(normal,0.)*viewMatrix).xyz),nW=G,col=diffuseColor.rgb,bump=vec3(0.);float shade=1.;
        ${surf}
        bump-=dot(bump,nW)*nW;nW=normalize(nW-bump);
        normal=normalize((viewMatrix*vec4(nW,0.)).xyz);diffuseColor.rgb=col;`)
      .replace('#include <aomap_fragment>', `
        reflectedLight.indirectDiffuse*=shade;reflectedLight.directDiffuse*=mix(1.,shade,.35);`)
      .replace('#include <tonemapping_fragment>', `
        vec3 ray=vW-cameraPosition;float dist=length(ray);ray/=dist;
        float hz=${haze === null ? '1.-exp(-dist*mix(.00017,.0022,uOver))' : `mix(${haze.toFixed(2)},1.,uOver)`};
        gl_FragColor.rgb=mix(gl_FragColor.rgb,skyBase(vec3(ray.x,max(ray.y,.015),ray.z)),hz);
        #include <tonemapping_fragment>`);
  };
  base.customProgramCacheKey = () => surf + cast + vert + haze;
  return base;
}

const rockMaterial = () => surface(new THREE.MeshStandardMaterial({ roughness: 0.95 }), {
  attrs: 'attribute vec2 info;', varyings: 'varying vec2 vI;', vert: 'vI=info;',
  surf: `
    vec3 p=vW;float cap=smoothstep(.35,.65,vI.x);
    vec4 a=N(p*.42+3.),b=N(p*1.5+7.),c=N(p*4.3),d=N(p*11.),e=N(p*27.);
    vec4 st=N(vec3(p.x*1.9,p.y*.28,p.z*1.9));
    bump=b.yzw*1.5*.07+c.yzw*4.3*.042+d.yzw*11.*.017+e.yzw*27.*.005;
    // Çukurcuklar: volkanik tüfün gözenekleri
    float pit=smoothstep(.62,.82,N(p*8.3+c.yzw*.25+11.).r)*smoothstep(.45,.65,b.r);
    vec3 tan1=mix(vec3(.44,.255,.155),vec3(.60,.40,.27),b.r*.5+c.r*.3+e.r*.2);
    tan1=mix(tan1,vec3(.70,.56,.43),smoothstep(.62,.8,st.r)*.55);
    vec3 w=p+vec3(b.y,b.z,b.w)*.35+c.yzw*.1;
    float pat=N(w*.55+3.).r*.36+N(w*1.9).r*.2+d.r*.18+e.r*.16+N(p*61.).r*.1+.09*(-G.x)+.05*G.z+.04*G.y;
    vec3 dark=mix(vec3(.085,.062,.046),vec3(.20,.15,.11),d.r*.6+e.r*.4);
    col=mix(tan1,dark,smoothstep(.42,.56,pat)*.88);
    vec3 lichen=mix(vec3(.115,.09,.062),vec3(.27,.22,.135),c.r*.55+d.r*.45);
    lichen=mix(lichen,vec3(.34,.29,.13),smoothstep(.62,.75,b.r+.2*(d.r-.5))*.6);
    vec3 under=mix(vec3(.47,.215,.115),vec3(.60,.35,.20),c.r);
    vec3 capc=mix(under,lichen,smoothstep(-.42,-.02,G.y+(c.r-.5)*.5+(b.r-.5)*.4));
    col=mix(col,capc,cap);
    col*=(1.-.4*pit)*(.72+.56*e.r);
    shade=vI.y;
    float lay=G.y+.44*max(-G.x,0.)*(1.-cap)+(b.r-.5)*.75+(c.r-.5)*.4+(d.r-.5)*.2;
    float sn=smoothstep(0.,.07,lay-mix(2.4,mix(.86,.8,cap),uSnow));
    col=mix(col,${SNOW},sn);bump=mix(bump,b.yzw*.05,sn);`,
});

const groundMaterial = () => surface(new THREE.MeshStandardMaterial({ roughness: 1 }), {
  attrs: 'attribute vec4 info;', varyings: 'varying vec4 vI;', vert: 'vI=info;',
  surf: `
    vec3 p=vW;float far=smoothstep(140.,700.,length(p.xz));
    vec4 a=N(p*.12+2.),b=N(p*.7+5.),c=N(p*2.9),d=N(p*9.),e=N(p*24.);
    vec4 f1=N(p*.011),f2=N(p*.037+4.),f3=N(p*.13+9.);
    bump=(b.yzw*.7*.12+c.yzw*2.9*.045+d.yzw*9.*.016)*(1.-.55*vI.x)*(1.-.75*vI.y)+e.yzw*24.*.0045;
    bump+=far*(f2.yzw*.25+f3.yzw*.3);
    vec3 soil=mix(vec3(.19,.13,.08),vec3(.35,.255,.165),b.r*.5+c.r*.3+d.r*.2);
    vec3 grass=mix(vec3(.12,.125,.045),vec3(.29,.245,.10),c.r*.5+a.r*.5);
    col=mix(soil,grass,smoothstep(.4,.62,a.r*.4+b.r*.35+d.r*.25)*vI.z);
    vec3 tuff=mix(vec3(.58,.455,.345),vec3(.74,.63,.51),b.r*.5+c.r*.5);
    tuff=mix(tuff,vec3(.66,.44,.32),smoothstep(.5,.75,N(vec3(p.x*.05,p.y*.5,p.z*.05)).r)*.45);
    float tm=smoothstep(.35,.6,vI.x+(b.r-.5)*.35+(c.r-.5)*.2);
    col=mix(col,tuff*(.86+.2*d.r),tm);
    vec3 path=mix(vec3(.33,.28,.235),vec3(.52,.46,.40),d.r*.4+e.r*.6)*(.8+.4*b.r)*(1.-.4*smoothstep(.6,.72,N(p*15.).r));
    col=mix(col,path,smoothstep(.35,.7,vI.y+(b.r-.5)*.3));
    vec3 hillc=mix(vec3(.15,.11,.085),vec3(.29,.22,.165),f2.r*.55+f3.r*.45);
    hillc=mix(hillc,vec3(.13,.14,.07),smoothstep(.5,.68,f1.r*.4+f3.r*.6)*smoothstep(40.,-8.,p.y)*.75);
    hillc=mix(hillc,vec3(.58,.49,.40),smoothstep(.45,.65,vI.x+(f3.r-.5)*.6)*.8);
    hillc*=mix(1.,.55,smoothstep(.62,.72,N(p*.31).r));
    col=mix(col,hillc,far);
    shade=vI.w*(.75+.25*smoothstep(.25,.6,b.r));
    float lay=G.y+(b.r-.5)*.24+(c.r-.5)*.16+(d.r-.5)*.1-vI.z*.10*(1.-far)-far*.13*smoothstep(.55,.75,N(p*.31).r);
    float sn=smoothstep(0.,.07,lay-mix(1.9,.66,uSnow));
    vec3 snow=${SNOW}*(.95+.05*d.r);
    col=mix(col,snow,sn*(1.-.14*vI.y*c.r));bump=mix(bump,b.yzw*.045+d.yzw*.018+far*f2.yzw*.12,sn);`,
});

const mountainMaterial = () => surface(new THREE.MeshStandardMaterial({ roughness: 1 }), {
  haze: 0.5,
  surf: `
    vec4 a=N(vW*.004),b=N(vW*.016),c=N(vW*.05);
    bump=a.yzw*.15+b.yzw*.3+c.yzw*.25;
    col=mix(vec3(.17,.15,.16),vec3(.32,.27,.25),b.r);
    float line=mix(560.,120.,uSnow);
    float sn=smoothstep(-90.,90.,vW.y-line+(b.r-.5)*520.+(c.r-.5)*280.+(G.y-.75)*300.);
    col=mix(col,vec3(.9,.92,.96),sn);`,
});

/** Yapraklar ve otlar: rüzgârda sallanır, kışın küçülüp solar */
const plantMaterial = ({ sway = 0.05, winter = '.19,.135,.095', shrink = 0.4, snow = 0.55 }) => surface(
  new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), {
    attrs: 'attribute vec3 root;',
    cast: `transformed=root+(transformed-root)*(1.-uSnow*${shrink.toFixed(2)});
      float ph=position.x*3.+position.z*2.;
      #ifdef USE_INSTANCING
      ph+=instanceMatrix[3].x*.7+instanceMatrix[3].z*.5;
      #endif
      transformed.xz+=vec2(sin(uTime*1.7+ph),cos(uTime*1.3+ph))*${sway.toFixed(3)}*max(position.y,0.);`,
    surf: `
      G*=faceDirection;nW=G; // yaprak normali dışa baksın
      vec4 b=N(vW*1.3),c=N(vW*6.);
      col*=.7+.6*c.r;col=mix(col,vec3(${winter})*(.7+.6*c.r),uSnow);
      col=mix(col,${SNOW},uSnow*${snow.toFixed(2)}*smoothstep(.45,.75,abs(G.y)*.55+b.r*.6));`,
  });

const plainMaterial = opts => surface(new THREE.MeshStandardMaterial(opts), {
  surf: `float sn=smoothstep(.6,.8,G.y+(N(vW*1.5).r-.5)*.3)*uSnow;col=mix(col,${SNOW},sn);`,
});

const skyMaterial = () => new THREE.ShaderMaterial({
  uniforms: U, side: THREE.BackSide, depthWrite: false,
  vertexShader: 'varying vec3 vD;void main(){vD=position;gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);gl_Position.z=gl_Position.w*.99999;}',
  fragmentShader: `varying vec3 vD;${GLSL}
    void main(){
      vec3 d=normalize(vD),c=skyBase(d);
      float day=1.-uNight;
      // İnce bulutlar
      vec2 q=d.xz/(max(d.y,0.)+.12);
      float cl=N(vec3(q*1.1+uTime*.004,1.)).r*.5+N(vec3(q*2.7+uTime*.006,4.)).r*.28+N(vec3(q*7.,9.)).r*.15+N(vec3(q*17.,2.)).r*.07;
      cl=smoothstep(.56,.8,cl)*smoothstep(.02,.22,d.y)*(1.-uOver);
      c=mix(c,uHor*1.25+uGlow*.35,cl*.5);
      // Güneş ve ay
      float s=dot(d,uSun);
      c+=(uGlow+vec3(.5,.45,.35))*smoothstep(.99985,.99994,s)*18.*day*(1.-uOver);
      float m=dot(d,uMoon);
      vec3 mp=(d-uMoon*m)*46.;
      float disc=smoothstep(.99976,.99979,m);
      c=mix(c,vec3(.86,.85,.78)*(.62+.5*N(mp*2.4+3.).r),disc*uNight*(1.-uOver));
      c+=vec3(.10,.13,.2)*(pow(max(m,0.),900.)*.9+pow(max(m,0.),60.)*.18)*uNight*(1.-uOver);
      gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
});

/** Yumuşak ışık noktaları: yıldızlar, kasaba, lambalar, kar taneleri */
function glowMaterial(vertex, fragment, blending = THREE.AdditiveBlending) {
  return new THREE.ShaderMaterial({
    uniforms: { ...U, uPx: { value: 1 } }, transparent: true, depthWrite: false, blending,
    vertexShader: `uniform float uTime,uNight,uSnow,uOver,uPx;attribute vec4 tint;varying vec4 vC;\nvoid main(){${vertex}}`,
    fragmentShader: `uniform float uNight,uOver;varying vec4 vC;void main(){float r=length(gl_PointCoord-.5)*2.;if(r>1.)discard;${fragment}\n#include <colorspace_fragment>\n}`,
  });
}
