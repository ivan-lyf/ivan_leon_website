/* The sky penthouse entrance shared by both owners. Native Three.js; profile/desktop content stays in mac.js. */
(function () {
  'use strict';
  const T = window.THREE;
  const arrival = window.PenthouseArrival;
  const owner = window.ROOM_OWNER || { key: 'leon', name: 'Leon Meng', short: 'Leon' };
  // Quality tiers step down only when frames are measurably slow. Tier 0 is the
  // full approved look; later tiers trade reflection/bloom detail before resolution.
  const QUALITY_TIERS = [
    { name: 'full', maxRatio: Infinity, reflection: 1024, reflectionEvery: 1, captureScale: .6, bloomScale: 1 },
    { name: 'balanced', maxRatio: Infinity, reflection: 768, reflectionEvery: 2, captureScale: .45, bloomScale: 1 },
    { name: 'light', maxRatio: 1.25, reflection: 512, reflectionEvery: 2, captureScale: .4, bloomScale: .5 },
    { name: 'minimal', maxRatio: 1, reflection: 512, reflectionEvery: 3, captureScale: .32, bloomScale: .5 }
  ];
  const search = new URLSearchParams(location.search);
  // ?quality=0..3 pins a tier for comparisons; ?perf shows the frame readout.
  const forcedQuality = search.has('quality') && QUALITY_TIERS[Number(search.get('quality'))] ? Number(search.get('quality')) : null;
  // A tier this device already needed is remembered for two weeks, so return
  // visits start smooth instead of re-learning through a few slow seconds.
  const QUALITY_KEY = 'penthouse-quality-v1';
  const displayKey = () => `${screen.width}x${screen.height}@${devicePixelRatio}`;
  function storedTier() {
    try {
      const saved = JSON.parse(localStorage.getItem(QUALITY_KEY) || 'null');
      if (saved && saved.display === displayKey() && Date.now() - saved.at < 14 * 864e5 && QUALITY_TIERS[saved.tier]) return saved.tier;
    } catch (_) {}
    return 0;
  }
  function storeTier() { try { localStorage.setItem(QUALITY_KEY, JSON.stringify({ tier: qualityTier, display: displayKey(), at: Date.now() })); } catch (_) {} }
  let qualityTier = forcedQuality ?? storedTier();
  const quality = Object.assign({}, QUALITY_TIERS[qualityTier]);
  const weatherQuality = {};
  const frameSamples = [];
  let slowSince = 0, monitorFrom = 0, lastSample = 0, perfPanel = null, perfUpdated = 0;
  const reducedQuery = matchMedia('(prefers-reduced-motion: reduce)');
  let reduced = reducedQuery.matches;
  // Keep desktop quality stable across window sizes and reported CPU counts.
  const lite = matchMedia('(pointer: coarse) and (hover: none)').matches;
  let scene, camera, renderer, controls, city, weather, composer, bloomPass, outputPass, fxaaPass, floorReflection, screenTexture;
  let roomModel, workstation, probeTarget, probeCamera, probeMap, probeDirty=false, hdrEnabled=false;
  let bloomComposite, reflectionVisibility, extras = null;
  let frame = 0, lastFrame = 0, flight = null, inComputer = false, ready = false;
  let lightOn = true, mood = window.PenthouseTime.now(), moving = !reduced, modelLoaded = false, modelMetrics = null;
  const ceilingLights = [], ceilingDiffusers = [], bounceMaterials = [];
  let currentView = 'room', lastFocus, oldPose, screenDirty = true, refreshing = false;
  let screenBounds, computerBlend = 0, backdropBlend = 0, computerAlignment = 0;
  let textureTimer, elapsed = 0, disposed = false;
  // The desk phone (penthouse-phone.js) shares the computer's flight, focus and exit
  // rules; `device` says which of the two the visitor is in or on the way to.
  let deskPhone = null, device = 'computer', phoneView = 0, phoneFrom = null;
  const clock = new T.Clock();
  const cleanups = [], lights = {};
  const stormWhite = new T.Color(0xe9f1ff);
  const pointer = new T.Vector2(), raycaster = new T.Raycaster();
  const screenHost = document.getElementById('screen-host');
  const screenElement = document.getElementById('screen');
  const root = document.documentElement;
  const computerBackdrop = document.getElementById('computer-backdrop');
  const roomBack = document.getElementById('room-back');
  const roomChrome = [document.getElementById('room-line')];
  const presets = {
    room: { position: [9.7, 6.8, 16.4], target: [-3.5, 4.9, -5.5] },
    desk: { position: [.8, 5.4, 7.6], target: [-3.2, 3.4, -.3] },
    city: { position: [3, 5.4, -4.3], target: [0, 5.8, -33] },
    computer: { position: [-4.3, 5.05, 4.2], target: [-4.3, 5.05, .25] }
  };
  function on(target, event, handler, options) {
    target.addEventListener(event, handler, options);
    cleanups.push(() => target.removeEventListener(event, handler, options));
  }
  function hotspot(object, name, action) {
    object.traverse(node => { if(node.isMesh) node.userData.hotspot = {name,action}; });
  }
  function clearHoverFeedback() {
    document.getElementById('room-tooltip')?.classList.remove('visible');
    if(renderer)renderer.domElement.style.cursor='grab';
  }
  function screenMaterial() {
    const canvas=document.createElement('canvas');canvas.width=768;canvas.height=560;
    const ctx=canvas.getContext('2d');ctx.fillStyle='#1e2e29';ctx.fillRect(0,0,768,560);
    ctx.fillStyle='#b6cdb8';ctx.textAlign='center';ctx.font='34px Monaco,monospace';ctx.fillText(owner.name.toUpperCase(),384,245);
    ctx.font='19px Monaco,monospace';ctx.fillText('A space for what comes next.',384,290);
    screenTexture=new T.CanvasTexture(canvas);screenTexture.encoding=T.sRGBEncoding;
    screenTexture.flipY=false;screenTexture.minFilter=T.LinearFilter;
    return new T.MeshBasicMaterial({map:screenTexture,toneMapped:false});
  }
  function buildFloorReflection() {
    if(!T.Reflector)return;
    // Polished stone reflects the ceiling and skyline while retaining its surface texture.
    const shader={
      uniforms:{color:{value:null},tDiffuse:{value:null},textureMatrix:{value:null},reflectionOpacity:{value:.44}},
      vertexShader:T.Reflector.ReflectorShader.vertexShader,
      fragmentShader:`uniform vec3 color; uniform sampler2D tDiffuse; uniform float reflectionOpacity; varying vec4 vUv;
        void main() {
          vec2 uv=vUv.xy/vUv.w;
          vec3 reflected=texture2D(tDiffuse,uv).rgb*.4;
          reflected+=texture2D(tDiffuse,uv+vec2(.0011,0.)).rgb*.15;
          reflected+=texture2D(tDiffuse,uv-vec2(.0011,0.)).rgb*.15;
          reflected+=texture2D(tDiffuse,uv+vec2(0.,.0011)).rgb*.15;
          reflected+=texture2D(tDiffuse,uv-vec2(0.,.0011)).rgb*.15;
          gl_FragColor=vec4(reflected*color,reflectionOpacity);
        }`
    };
    // The plane already sits above the stone; clip bias would admit the floor
    // into its own reflection at elevated camera angles.
    floorReflection=new T.Reflector(new T.PlaneGeometry(27.8,29.8),{clipBias:0,textureWidth:lite?512:1024,textureHeight:lite?512:1024,color:0xc9d3db,shader});
    // Reflector r128 defaults to RGB byte storage; configure before its first render.
    const reflectionTarget=floorReflection.getRenderTarget();
    reflectionTarget.texture.format=T.RGBAFormat;
    reflectionTarget.texture.type=hdrEnabled?T.HalfFloatType:T.UnsignedByteType;
    reflectionTarget.texture.encoding=hdrEnabled?T.LinearEncoding:T.sRGBEncoding;
    floorReflection.name='Polished stone reflection';floorReflection.rotation.x=-Math.PI/2;floorReflection.position.set(0,.014,7);
    floorReflection.material.transparent=true;floorReflection.material.depthWrite=false;floorReflection.renderOrder=1;
    scene.add(floorReflection);
    reflectionVisibility=window.PenthouseReflectionVisibility?.attach(T,floorReflection);
  }
  function gateFloorReflection() {
    if(!floorReflection)return;
    // On reduced tiers, reuse the previous mirror capture on alternate frames
    // while the camera holds still. A moving camera always re-renders, so the
    // reflection never swims; only the city's own motion updates at a lower rate.
    const render=floorReflection.onBeforeRender,lastView=new T.Matrix4();let count=0;
    floorReflection.onBeforeRender=function(_renderer,_scene,viewCamera){
      if(viewCamera===camera&&quality.reflectionEvery>1){
        const still=lastView.equals(viewCamera.matrixWorld);lastView.copy(viewCamera.matrixWorld);
        if(!still)count=0;else if(count++%quality.reflectionEvery)return;
      }
      return render.apply(this,arguments);
    };
    applyReflectionSize();
  }
  function applyReflectionSize() {
    const size=lite?Math.min(512,quality.reflection):quality.reflection,target=floorReflection?.getRenderTarget();
    if(target&&target.width!==size)target.setSize(size,size);
  }
  function applyQuality() {
    Object.assign(quality,QUALITY_TIERS[qualityTier]);
    applyReflectionSize();
    if(weather){weatherQuality.captureScale=lite?Math.min(.5,quality.captureScale):quality.captureScale;weather.resize(innerWidth,innerHeight);}
    renderer.setPixelRatio(renderPixelRatio());resizePostprocessing();
  }
  // Rolling frame-interval monitor. The goal is a steady frame cap (60 desktop,
  // 30 touch): a p90 interval 15% over it already shows as judder, so after a
  // short warm-up one second of that steps down. Far-off frames skip a tier,
  // because 'balanced' alone barely changes GPU fill cost. It never steps back
  // up, so quality cannot oscillate.
  function monitorFrame(now) {
    if(perfPanel){updatePerfPanel(now);renderer.info.reset();}
    if(flight||inComputer||document.hidden){frameSamples.length=0;slowSince=0;lastSample=0;return;}
    if(!monitorFrom)monitorFrom=now+1500;
    // Very slow frames count (capped), so the slowest machines still step down.
    // Hidden tabs, flights and the computer reset lastSample, so their gaps never count.
    if(lastSample)frameSamples.push(Math.min(250,now-lastSample));
    lastSample=now;if(frameSamples.length>90)frameSamples.shift();
    if(now<monitorFrom||forcedQuality!==null||qualityTier>=QUALITY_TIERS.length-1||frameSamples.length<12)return;
    const sorted=frameSamples.slice().sort((a,b)=>a-b),p90=sorted[Math.floor(sorted.length*.9)];
    const target=1000/(lite?30:60);
    if(p90<=target*1.15){slowSince=0;return;}
    if(!slowSince){slowSince=now;return;}
    if(now-slowSince<1000)return;
    qualityTier=Math.min(QUALITY_TIERS.length-1,qualityTier+(p90>target*1.4?2:1));applyQuality();storeTier();frameSamples.length=0;slowSince=0;monitorFrom=now+1000;
  }
  function updatePerfPanel(now) {
    if(now-perfUpdated<500)return;perfUpdated=now;
    const sorted=frameSamples.slice().sort((a,b)=>a-b),at=q=>sorted.length?sorted[Math.min(sorted.length-1,Math.floor(sorted.length*q))]:0;
    const mean=sorted.reduce((a,b)=>a+b,0)/(sorted.length||1);
    perfPanel.textContent=`${(1000/(mean||1)).toFixed(0)} fps · p50 ${at(.5).toFixed(1)} ms · p95 ${at(.95).toFixed(1)} ms\n`+
      `tier ${qualityTier} ${quality.name} · ratio ${renderer.getPixelRatio().toFixed(2)} · ${renderer.info.render.calls} calls · ${(renderer.info.render.triangles/1000).toFixed(0)}k tris`;
  }
  function buildCeilingLights() {
    T.RectAreaLightUniformsLib?.init();
    for(const [x,z] of [[-6.2,-2],[6.2,-2],[-6.2,10.4],[6.2,10.4]]) {
      const panel=new T.RectAreaLight(0xffe7ce,2.4,4.8,4.8);
      panel.position.set(x,12.776,z);panel.rotation.x=-Math.PI/2;scene.add(panel);ceilingLights.push(panel);
    }
    // Area lights supply the broad illumination and highlights; this low-energy source adds contact shadows.
    lights.ceilingShadow=new T.DirectionalLight(0xffe6c7,.22);lights.ceilingShadow.position.set(-.8,12.5,3.6);
    lights.ceilingShadow.target.position.set(-.8,0,2.6);lights.ceilingShadow.castShadow=!lite;
    lights.ceilingShadow.shadow.mapSize.set(2048,2048);lights.ceilingShadow.shadow.bias=-.0002;lights.ceilingShadow.shadow.normalBias=.025;
    Object.assign(lights.ceilingShadow.shadow.camera,{left:-13,right:13,top:15,bottom:-15,near:.1,far:24});
    scene.add(lights.ceilingShadow,lights.ceilingShadow.target);
    lights.cityCyan=new T.RectAreaLight(0x6fc5df,1.8,8,10);lights.cityCyan.position.set(-8,6.8,-7.6);lights.cityCyan.rotation.y=Math.PI;
    lights.cityRose=new T.RectAreaLight(0xc876b6,.95,7,9);lights.cityRose.position.set(6,7,-7.6);lights.cityRose.rotation.y=Math.PI;
    scene.add(lights.cityCyan,lights.cityRose);
  }
  async function loadPenthouse() {
    const loader=new T.GLTFLoader();
    const phoneModel=new Promise(resolve=>new T.GLTFLoader().load('shared/assets/models/phone/iphone.glb',g=>resolve(g.scene),undefined,error=>{console.warn('Phone model unavailable',error);resolve(null);}));
    const gltf=await new Promise((resolve,reject)=>loader.load('shared/assets/models/penthouse/penthouse-v2.glb?v=20261021-chair',resolve,event=>{
      if(event.total)arrival?.progress('room', .8*event.loaded/event.total);
    },reject));
    if(disposed)return;
    const handset=await phoneModel;if(disposed)return;
    deskPhone=window.PenthousePhone?.create(T,{model:handset,mood,owner,anisotropy:Math.min(8,renderer.capabilities.getMaxAnisotropy())})||null;
    arrival?.progress('room',.82);
    const textureLoader=new T.TextureLoader();
    const bounceMaps=await Promise.all(['room','furniture'].map(category=>new Promise((resolve,reject)=>textureLoader.load(`shared/assets/models/penthouse/indirect-${category}.png`,texture=>{texture.flipY=false;texture.encoding=T.LinearEncoding;texture.generateMipmaps=false;texture.minFilter=T.LinearFilter;resolve(texture);},undefined,reject))));
    const model=gltf.scene;roomModel=model;model.name='Blender penthouse';model.scale.setScalar(4);scene.add(model);model.updateMatrixWorld(true);
    workstation=window.PenthouseWorkstation.create(T,{anisotropy:Math.min(8,renderer.capabilities.getMaxAnisotropy()),nameplate:owner.short.toUpperCase()});
    window.PenthouseWorkstation.replaceIn(T,model,workstation);
    model.updateMatrixWorld(true);
    // Establish room depth before shading the city hidden behind opaque floors,
    // walls and furniture. Transparent surfaces retain their authored ordering.
    model.traverse(node=>{if(node.isMesh){
      const materials=Array.isArray(node.material)?node.material:[node.material];
      if(materials.every(m=>m&&!m.transparent&&m.depthWrite&&m.depthTest))node.renderOrder=-2;
    }});
    let screen=null,meshes=0,triangles=0;
    const measured={desk:new T.Box3(),chair:new T.Box3(),computer:new T.Box3()};
    model.traverse(node=>{
      if(node.isLight){node.visible=false;return;}
      if(!node.isMesh)return;
      meshes++;triangles+=(node.geometry.index?node.geometry.index.count:node.geometry.attributes.position.count)/3*(node.isInstancedMesh?node.count:1);
      node.castShadow=true;node.receiveShadow=true;
      const chairUpholstery=node.name.startsWith('CHAIR_')&&!Array.isArray(node.material)&&node.material.name==='Furniture | Charcoal upholstery';
      // The old upholstery AO bake has dark edge bands. Isolate its correction
      // from the desk pad, which shares this material; keep indirect light and shadows.
      if(chairUpholstery)node.material=node.material.clone();
      for(const material of [].concat(node.material)) {
        material.envMapIntensity=.55;
        if(material.aoMap){material.aoMap.generateMipmaps=false;material.aoMap.minFilter=T.LinearFilter;}
        const category=node.userData.ao_category;
        if((category==='room'||category==='furniture')&&node.geometry.attributes.uv2){
          material.lightMap=bounceMaps[category==='room'?0:1];material.lightMapIntensity=1;
          material.aoMapIntensity=chairUpholstery?0:.8;if(!bounceMaterials.includes(material))bounceMaterials.push(material);
        }
        for(const value of Object.values(material))if(value?.isTexture)value.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
      }
      const name=node.name;
      if(name.startsWith('GLASS_')) {
        node.castShadow=false;node.receiveShadow=false;
        // This export contains 14 closed, thin, convex panes. Shade their entry
        // surface once with the transmittance of both original .025 layers.
        // Keep bevels; the omitted surface is only 8 mm behind the first one.
        // Unknown replacement glass keeps the original two-sided material.
        const closedPanes=name==='GLASS_Export_7';
        node.material=new T.MeshPhysicalMaterial({color:0xc0d2cf,roughness:.08,metalness:.08,transparent:true,opacity:closedPanes?1-(1-.025)**2:.025,side:closedPanes?T.FrontSide:T.DoubleSide,depthWrite:false,envMapIntensity:.9});
        // Condensation the visitor can wipe (penthouse-extras.js).
        globalThis.PenthouseExtras?.patchGlass(T,node.material);
        hotspot(node,'Look out over the city',()=>goTo('city'));
      }
      if(name.startsWith('LED_DIFFUSER_')) {
        node.castShadow=false;node.material=new T.MeshStandardMaterial({color:0xffe9ce,emissive:0xffe4be,emissiveIntensity:1.55,roughness:.38});
        ceilingDiffusers.push(node);hotspot(node,'Ceiling lights',toggleCeiling);
      }
      if(name.startsWith('COMPUTER_')||name.startsWith('MOUSE_'))hotspot(node,'Use the computer',enterComputer);
      if(name.startsWith('SCREEN_SURFACE')){screen=node;node.material=screenMaterial();node.castShadow=false;hotspot(node,'Use the computer',enterComputer);}
      for(const kind of Object.keys(measured))if(name.startsWith(kind.toUpperCase()+'_'))measured[kind].expandByObject(node);
    });
    // Added after the pass above, which prepares only the authored furniture. The
    // room model is scaled by four; attach keeps the phone's own world size.
    if(deskPhone){hotspot(deskPhone.group,'Pick up the phone',enterPhone);scene.add(deskPhone.group);deskPhone.group.updateMatrixWorld(true);model.attach(deskPhone.group);}
    if(!screen)throw new Error('The room model is missing its interactive screen.');
    workstation.adoptScreen(screenTexture);
    screenBounds=new T.Box3().setFromObject(screen);
    const center=screenBounds.getCenter(new T.Vector3());
    presets.computer={position:[center.x,center.y,center.z+3.8],target:center.toArray()};
    modelMetrics={meshes,triangles:Math.round(triangles),dimensionsMeters:{}};
    for(const [kind,bounds] of Object.entries(measured))if(!bounds.isEmpty())modelMetrics.dimensionsMeters[kind]=bounds.getSize(new T.Vector3()).multiplyScalar(.25).toArray().map(v=>Math.round(v*1000)/1000);
    modelLoaded=true;buildFloorReflection();gateFloorReflection();buildCeilingLights();
    const glow=new T.PointLight(0xb9d8c3,.07,2.5);glow.position.copy(center).add(new T.Vector3(0,0,.3));scene.add(glow);
  }

  function environment() {
    const env=new T.Scene();const c=document.createElement('canvas');c.width=16;c.height=128;const ctx=c.getContext('2d');const gradient=ctx.createLinearGradient(0,0,0,128);
    gradient.addColorStop(0,'#686a64');gradient.addColorStop(.42,'#c8ab83');gradient.addColorStop(.65,'#615d50');gradient.addColorStop(1,'#202829');ctx.fillStyle=gradient;ctx.fillRect(0,0,16,128);
    const tex=new T.CanvasTexture(c);tex.encoding=T.sRGBEncoding;
    env.add(new T.Mesh(new T.SphereGeometry(100,24,16),new T.MeshBasicMaterial({map:tex,side:T.BackSide})));
    const pm=new T.PMREMGenerator(renderer);const result=pm.fromScene(env,.025);scene.environment=result.texture;pm.dispose();tex.dispose();env.children[0].geometry.dispose();env.children[0].material.dispose();
    cleanups.push(()=>result.dispose());
    lights.hemi=new T.HemisphereLight(0xe6c49d,0x293c43,.32);scene.add(lights.hemi);
    lights.sun=new T.DirectionalLight(0xffc894,.68);lights.sun.position.set(35,20,-65);lights.sun.castShadow=!lite;lights.sun.shadow.mapSize.set(2048,2048);Object.assign(lights.sun.shadow.camera,{left:-24,right:24,top:20,bottom:-20,near:1,far:150});lights.sun.shadow.bias=-.0003;lights.sun.shadow.normalBias=.04;scene.add(lights.sun);
    lights.fill=new T.DirectionalLight(0xa9c9d2,.3);lights.fill.position.set(5,7,15);scene.add(lights.fill);
  }
  function renderPixelRatio() {
    const native=Math.min(devicePixelRatio||1,lite?1.25:1.6);
    if(lite||native>=1.5)return Math.min(native,quality.maxRatio);
    // Standard-density desktops need extra samples for fine windows and edges.
    // Preserve the Retina path and bound only the additional work to six megapixels.
    // Slower quality tiers cap this supersampling before anything else is reduced.
    const budgeted=Math.sqrt(6000000/(innerWidth*innerHeight));
    return Math.min(Math.max(native,Math.min(1.5,budgeted)),Math.max(1,quality.maxRatio));
  }
  function resizePostprocessing() {
    if(!composer)return;
    const ratio=renderPixelRatio();
    composer.setPixelRatio(ratio);composer.setSize(innerWidth,innerHeight);
    const width=Math.floor(composer.renderTarget1.width),height=Math.floor(composer.renderTarget1.height);
    fxaaPass?.uniforms.resolution.value.set(1/width,1/height);
    // Lighter tiers blur bloom from a half-size source; the glow stays soft either way.
    if(bloomPass&&quality.bloomScale<1)bloomPass.setSize(Math.max(1,Math.round(width*quality.bloomScale)),Math.max(1,Math.round(height*quality.bloomScale)));
  }
  function buildPostprocessing() {
    if(!T.EffectComposer||!T.RenderPass||!T.UnrealBloomPass||!T.ShaderPass||!T.CopyShader)return;
    const hdr=hdrEnabled;
    const target=new T.WebGLRenderTarget(innerWidth,innerHeight,{minFilter:T.LinearFilter,magFilter:T.LinearFilter,format:T.RGBAFormat,type:hdr?T.HalfFloatType:T.UnsignedByteType});
    target.texture.encoding=hdr?T.LinearEncoding:T.sRGBEncoding;
    composer=new T.EffectComposer(renderer,target);
    const renderPass=new T.RenderPass(scene,camera);
    // Scene, weather, mirrors and cube probes share the same linear HDR pipeline.
    // ACES exposure and display encoding are applied only by the output pass.
    composer.addPass(renderPass);
    bloomPass=new T.UnrealBloomPass(new T.Vector2(innerWidth,innerHeight),.22,.42,hdr?.75:.80);
    // These targets contain only fullscreen image filters. Depth attachments
    // and depth writes add bandwidth without contributing to their output.
    [bloomPass.renderTargetBright,...bloomPass.renderTargetsHorizontal,...bloomPass.renderTargetsVertical].forEach(target=>{
      target.depthBuffer=false;if(hdr)target.texture.type=T.HalfFloatType;
    });
    [bloomPass.materialHighPassFilter,...bloomPass.separableBlurMaterials,bloomPass.compositeMaterial,bloomPass.materialCopy,bloomPass.basic].forEach(material=>{
      material.depthTest=false;material.depthWrite=false;
    });
    composer.addPass(bloomPass);
    if(hdr){
      bloomComposite=window.PenthouseBloomComposite?.create(T,bloomPass);
      outputPass=new T.ShaderPass({
        uniforms:{tDiffuse:{value:null},toneMappingExposure:{value:renderer.toneMappingExposure}},
        vertexShader:T.CopyShader.vertexShader,
        fragmentShader:`uniform sampler2D tDiffuse;varying vec2 vUv;
          ${T.ShaderChunk.tonemapping_pars_fragment}
          ${bloomComposite?.fragmentShader||''}
          void main(){vec3 c=ACESFilmicToneMapping(${bloomComposite?'penthouseApplyBloom(texture2D(tDiffuse,vUv).rgb,vUv)':'texture2D(tDiffuse,vUv).rgb'});
            vec3 display=mix(c*12.92,1.055*pow(max(c,0.),vec3(1./2.4))-.055,step(vec3(.0031308),c));
            gl_FragColor=vec4(display,1.);}`
      });
      if(bloomComposite)Object.assign(outputPass.uniforms,bloomComposite.uniforms);
      outputPass.material.toneMapped=false;outputPass.material.depthTest=false;outputPass.material.depthWrite=false;composer.addPass(outputPass);
    }
    if(T.FXAAShader){fxaaPass=new T.ShaderPass(T.FXAAShader);fxaaPass.material.toneMapped=false;fxaaPass.material.depthTest=false;fxaaPass.material.depthWrite=false;composer.addPass(fxaaPass);}
    resizePostprocessing();
  }
  function refreshRoomProbe() {
    // A transient strike must never become a persistent environment reflection.
    if(city?.isLightningActive())return;
    probeDirty=false;
    if(!roomModel)return;
    if(!probeTarget){
      probeTarget=new T.WebGLCubeRenderTarget(lite?64:128,{generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter,format:T.RGBAFormat,type:hdrEnabled?T.HalfFloatType:T.UnsignedByteType,encoding:T.LinearEncoding});
      probeCamera=new T.CubeCamera(.1,4000,probeTarget);probeCamera.position.set(-1,5.2,4);
    }
    const hidden=[floorReflection,weather?.group].filter(Boolean);const states=hidden.map(o=>o.visible);
    const oldShadow=renderer.shadowMap.autoUpdate;
    try {
      hidden.forEach(o=>o.visible=false);renderer.shadowMap.autoUpdate=false;
      // Exterior materials receive their own city probe before the room captures them.
      city?.refreshReflections?.(renderer,scene,[roomModel]);
      probeCamera.update(renderer,scene);
      const pm=new T.PMREMGenerator(renderer);let next;
      try{next=pm.fromCubemap(probeTarget.texture);}finally{pm.dispose();}
      scene.environment=next.texture;probeMap?.dispose();probeMap=next;
    } finally {
      renderer.shadowMap.autoUpdate=oldShadow;hidden.forEach((o,i)=>o.visible=states[i]);
    }
  }

  function pose(name) {
    if(name==='computer')return computerPose();
    const p=presets[name];const position=new T.Vector3(...p.position),target=new T.Vector3(...p.target);
    if(innerWidth<700 && name==='room'){position.set(3.2,6.6,19);target.set(-3.7,4.5,-2);}
    return {position,target};
  }
  function selectView(name) {
    currentView=name;sayLine();
  }
  // The room's one line of text. It always describes where the visitor is, and
  // its underlined words are the ways on from there.
  function sayLine() {
    const line=document.getElementById('line-say');if(!line)return;
    const say=extras?.isWiping()?'wipe':extras?.isDeckOpen()?'record':currentView==='computer'||currentView==='phone'?'desk':currentView,held=line.contains(document.activeElement);
    line.querySelectorAll('[data-say]').forEach(p=>{p.hidden=p.dataset.say!==say;});
    // The pressed word is gone with its sentence, so keyboard focus moves on too.
    if(held&&document.activeElement.closest('[hidden]'))focusLine();
  }
  function focusLine() { document.querySelector('#line-say [data-say]:not([hidden]) button')?.focus({preventScroll:true}); }
  function smooth(t) { t=T.MathUtils.clamp(t,0,1);return t*t*(3-2*t); }
  function computerRect() {
    const margin=innerWidth<700?16:55;
    const scale=Math.max(.1,Math.min((innerWidth-margin*2)/640,(innerHeight-100)/469));
    return {x:(innerWidth-640*scale)/2,y:(innerHeight-469*scale)/2+14,w:640*scale,h:469*scale};
  }
  function computerPose() {
    if(!screenBounds){const p=presets.computer;return {position:new T.Vector3(...p.position),target:new T.Vector3(...p.target)};}
    const rect=computerRect(),size=screenBounds.getSize(new T.Vector3()),center=screenBounds.getCenter(new T.Vector3());
    // Match the physical CRT to the final desktop height, including its slight vertical offset.
    const distance=innerHeight*size.y/(2*Math.tan(T.MathUtils.degToRad(camera.fov/2))*rect.h);
    center.y+=(rect.y+rect.h/2-innerHeight/2)*size.y/rect.h;
    center.z=screenBounds.max.z;
    return {position:center.clone().add(new T.Vector3(0,0,distance)),target:center};
  }
  function projectedScreenRect() {
    if(!screenBounds)return computerRect();
    camera.updateMatrixWorld();
    let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
    for(const x of [screenBounds.min.x,screenBounds.max.x])for(const y of [screenBounds.min.y,screenBounds.max.y]){
      const v=new T.Vector3(x,y,screenBounds.max.z).project(camera);
      if(v.z<-1||v.z>1||!Number.isFinite(v.x+v.y))return computerRect();
      const px=(v.x+1)*innerWidth/2,py=(1-v.y)*innerHeight/2;
      left=Math.min(left,px);right=Math.max(right,px);top=Math.min(top,py);bottom=Math.max(bottom,py);
    }
    return {x:left,y:top,w:right-left,h:bottom-top};
  }
  function drawComputer(rect,opacity,backdrop) {
    screenHost.style.transform=`translate3d(${rect.x}px,${rect.y}px,0) scale(${rect.w/640},${rect.h/469})`;
    screenHost.style.opacity=opacity;
    computerBackdrop.style.opacity=backdrop;
    computerBlend=opacity;backdropBlend=backdrop;
  }
  function layoutComputer() { computerAlignment=1;drawComputer(computerRect(),1,1); }
  function blendRect(from,to,t) {
    return {x:T.MathUtils.lerp(from.x,to.x,t),y:T.MathUtils.lerp(from.y,to.y,t),w:T.MathUtils.lerp(from.w,to.w,t),h:T.MathUtils.lerp(from.h,to.h,t)};
  }
  function prepareComputer() {
    controls.enabled=false;
    root.classList.add('computer-transition');
    roomChrome.forEach(el=>el.inert=true);
    screenHost.inert=true;screenHost.setAttribute('aria-hidden','true');
    document.getElementById('room-tooltip').classList.remove('visible');
    renderer.domElement.style.cursor='default';
    root.classList.toggle('at-phone',device==='phone');
    roomBack.focus({preventScroll:true});
  }
  function clearComputer() {
    inComputer=false;computerBlend=0;backdropBlend=0;computerAlignment=0;setDesktopAmbient(false);
    root.classList.remove('in-computer','computer-transition','at-phone');deskPhone?.setOpen(false);phoneView=0;
    screenHost.classList.remove('is-open');screenHost.style.cssText='';
    screenHost.inert=true;screenHost.setAttribute('aria-hidden','true');computerBackdrop.style.opacity='';
    roomChrome.forEach(el=>el.inert=false);screenDirty=true;
  }
  function restoreRoomFocus() {
    if(lastFocus?.isConnected&&lastFocus!==document.body&&!lastFocus.closest('#screen-host,#phone-host,[hidden]'))lastFocus.focus({preventScroll:true});
    else focusLine();
  }
  function startFlight(destination,options={}) {
    clearHoverFeedback();
    // Flush orbit momentum only while in orbit mode: its four-unit minimum must
    // never push the close-up camera backwards during the screen handoff.
    controls.enabled=false;
    flight={start:performance.now(),duration:options.phone?(options.computer==='enter'?2000:1500):options.computer==='enter'?1450:options.computer==='exit'?1000:1250,
      from:camera.position.clone(),fromTarget:controls.target.clone(),to:destination.position,target:destination.target,...options};
    if(reduced)finishFlight();
  }
  function finishFlight() {
    if(!flight)return;
    const done=flight;flight=null;
    if(done.phone&&done.computer==='enter'){
      phoneView=1;deskPhone.place(camera,1,phoneFrom);deskPhone.show(camera,1);controls.target.copy(phoneFrom.target);
      inComputer=true;root.classList.add('in-computer');root.classList.remove('computer-transition');deskPhone.setOpen(true);
      if(window.history.state?.phone!==true)window.history.pushState({phone:true},'');
      done.after?.();return;
    }
    camera.position.copy(done.to);controls.target.copy(done.target);camera.lookAt(controls.target);
    if(done.computer==='enter'){
      inComputer=true;controls.enabled=false;setDesktopAmbient(true);root.classList.add('in-computer');root.classList.remove('computer-transition');
      screenHost.classList.add('is-open');screenHost.inert=false;screenHost.setAttribute('aria-hidden','false');layoutComputer();
    }else{
      if(done.computer==='exit'){clearComputer();restoreRoomFocus();}
      controls.enabled=true;controls.setPose(camera.position,controls.target);
    }
    done.after?.();
  }
  // Hand the camera to the visitor, stopping any preset flight where it is.
  function takeOver() {
    const interrupted=!!flight&&!flight.computer;if(interrupted)flight=null;
    if(interrupted||!controls.enabled)controls.setPose(camera.position,controls.target);
    controls.enabled=true;
  }
  function goTo(name,after) {
    if(!ready||!presets[name])return;
    if(name==='computer'){enterComputer();return;}
    if(name==='phone'){enterPhone();return;}
    if(inComputer||flight?.computer){leaveComputer({ ...pose(name),view:name },after);return;}
    selectView(name);startFlight(pose(name),{after});
  }
  function outerPose(position,target) {
    const quaternion=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().lookAt(position,target,new T.Vector3(0,1,0)));
    return {position:position.clone(),target:target.clone(),quaternion};
  }
  function enterPhone() {
    if(!ready||!deskPhone||inComputer||flight?.computer==='enter')return;
    if(flight?.computer==='exit'){if(flight.phone)flyToPhone();return;}
    lastFocus=document.activeElement;
    phoneFrom=outerPose(camera.position,controls.target);phoneView=0;
    oldPose={position:phoneFrom.position,target:phoneFrom.target,view:currentView};
    device='phone';deskPhone.load();deskPhone.lock();flyToPhone();
  }
  function flyToPhone() {
    prepareComputer();selectView('phone');
    startFlight({position:phoneFrom.position,target:phoneFrom.target},{computer:'enter',phone:true,fromView:phoneView});
  }
  // Leaving by any route also uses up the history entry, unless an app is still
  // open on the phone and holds a newer one.
  function exitPhone() {
    if(device!=='phone'||!inComputer&&!flight?.computer)return;
    leaveComputer();
  }
  function enterComputer() {
    if(!ready||inComputer||flight?.computer==='enter'||flight?.phone)return;
    device='computer';
    if(flight?.computer==='exit'){
      // Reversing keeps the current camera and overlay instead of restarting them.
      const fromBlend=computerBlend,fromBackdrop=backdropBlend,fromAlignment=computerAlignment;
      prepareComputer();selectView('computer');startFlight(computerPose(),{computer:'enter',fromBlend,fromBackdrop,fromAlignment});return;
    }
    lastFocus=document.activeElement;
        oldPose={position:camera.position.clone(),target:controls.target.clone(),view:currentView};
    screenDirty=true;refreshScreen(true);
    selectView('computer');startFlight(computerPose(),{computer:'enter',fromBlend:0,fromBackdrop:0,fromAlignment:0});
    if(!reduced)prepareComputer();else{roomChrome.forEach(el=>el.inert=true);roomBack.focus({preventScroll:true});}
  }
  function leaveComputer(destination,after) {
    if(flight?.computer==='exit'&&!destination)return;
    const target=destination||oldPose||{...pose('room'),view:'room'};
    if(device==='phone'){
      if(inComputer&&window.history.state?.phone===true)window.history.back();
      inComputer=false;root.classList.remove('in-computer');deskPhone.setOpen(false);deskPhone.show(camera,phoneView);
      phoneFrom=outerPose(target.position,target.target);
      prepareComputer();selectView(target.view);startFlight(target,{computer:'exit',phone:true,fromView:phoneView,after});return;
    }
    const fromBlend=computerBlend,fromBackdrop=backdropBlend,fromAlignment=computerAlignment;
    inComputer=false;root.classList.remove('in-computer');screenHost.classList.remove('is-open');
    prepareComputer();screenDirty=true;refreshScreen(true);selectView(target.view);
    startFlight(target,{computer:'exit',fromBlend,fromBackdrop,fromAlignment,after});
  }
  function exitComputer(returnToRoom=true) {
    if(!inComputer&&!flight?.computer)return;
    if(!returnToRoom){flight=null;clearComputer();takeOver();return;}
    leaveComputer();
  }
  function updateComputerFlight(p) {
    const entering=flight.computer==='enter';
    const reveal=entering?smooth((p-.78)/.22):1-smooth(p/.24);
    const backdrop=entering?T.MathUtils.lerp(flight.fromBackdrop,1,smooth((p-.76)/.24)):flight.fromBackdrop*(1-smooth(p/.28));
    const opacity=entering?T.MathUtils.lerp(flight.fromBlend,1,reveal):flight.fromBlend*reveal;
    const alignment=entering?T.MathUtils.lerp(flight.fromAlignment,1,smooth((p-.87)/.13)):flight.fromAlignment*(1-smooth(p/.20));
    computerAlignment=alignment;
    drawComputer(blendRect(projectedScreenRect(),computerRect(),alignment),opacity,backdrop);
  }
  // The room holds still behind an open phone, so redraw it once by hand.
  function resizePhone() {
    deskPhone.place(camera,phoneView,phoneFrom);deskPhone.show(camera,phoneView);
    if(composer)composer.render(0);else renderer.render(scene,camera);
  }
  function toggleCeiling() { setCeiling(!lightOn); }
  function setCeiling(on) {
    lightOn=on;
    ceilingLights.forEach(light=>{light.intensity=lightOn?2.4:0;});
    bounceMaterials.forEach(material=>{material.lightMapIntensity=lightOn?1:0;});
    ceilingDiffusers.forEach(mesh=>{mesh.material.emissiveIntensity=lightOn?1.55:0;mesh.material.color.set(lightOn?0xffe9ce:0x5f6261);});
    lights.ceilingShadow.intensity=lightOn?.22:0;
    probeDirty=true;
  }
  // One room under a changing sky. penthouse-time.js says which two of these the
  // moment lies between and what the weather is; the city, rain, glass and sound follow.
  const MOODS={
    night:{fog:0x243e4b,density:.0010,hemi:[0x779ab4,0x293c43,.17],sun:[0x759ab2,.045,[35,20,-65]],fill:[0xa9c9d2,.2],window:[0x6fc5df,.65,0xc876b6,.38],exposure:1.08,bloom:[.22,.75]},
    dawn:{fog:0xb88a86,density:.0012,hemi:[0xc3bfd0,0x5f5558,.42],sun:[0xff9c66,3,[39,8,-58]],fill:[0xcfc6d6,.2],window:[0xf0b7a4,1,0xe8a0a0,.8],exposure:1,bloom:[.15,1.2]},
    morning:{fog:0xecc09a,density:.0013,hemi:[0xf3e4d2,0x8d7a69,.75],sun:[0xffb673,12,[38,17,-56]],fill:[0xf0e2d2,.22],window:[0xffe2c4,1.5,0xffe2c4,1.3],exposure:.92,bloom:[.10,1.6]},
    noon:{fog:0xb9d3e2,density:.0012,hemi:[0xdcecf8,0x8f8a80,.95],sun:[0xfff1de,8,[14,46,-40]],fill:[0xe6eef4,.3],window:[0xe4f1fb,1.9,0xe4f1fb,1.7],exposure:.92,bloom:[.08,1.8]},
    evening:{fog:0xe6a880,density:.0013,hemi:[0xf0d8c8,0x86695c,.7],sun:[0xffa260,4.5,[-46,15,-46]],fill:[0xecd6c8,.22],window:[0xffd0a8,1.4,0xffc8a8,1.2],exposure:.93,bloom:[.11,1.6]},
    dusk:{fog:0x86647c,density:.0011,hemi:[0x9aa0c4,0x453f50,.32],sun:[0xff8458,1.2,[-41,6,-54]],fill:[0xb8b6d4,.2],window:[0xb49ad0,.85,0xe08a94,.65],exposure:1.04,bloom:[.18,1]}
  };
  const storm={sun:.045,color:new T.Color(0x759ab2),hemi:.17,lit:false};
  let conditions=window.PenthouseTime.conditions(), easing=null, skyDue=0, weatherDue=Infinity;
  function setSky(sky) {
    const a=MOODS[sky.from],b=MOODS[sky.to],t=sky.mix,number=(x,y)=>x+(y-x)*t,color=(x,y)=>new T.Color(x).lerp(new T.Color(y),t);
    const night=(sky.from==='night'?1-t:0)+(sky.to==='night'?t:0),overcast=Math.max(0,sky.cover)*(1-night),clear=Math.max(0,-sky.cover);
    const sunlit=1-Math.max(overcast*.94,sky.fog*.75*(1-night));
    if(mood!==sky.name||root.dataset.time!==sky.name){mood=sky.name;root.dataset.time=mood;deskPhone?.setMood(mood);}
    city.setSky(sky);weather?.setSky({night,rain:sky.rain,snow:sky.snow});extras?.setSky({night,noon:(sky.from==='noon'?1-t:0)+(sky.to==='noon'?t:0),rain:sky.rain,snow:sky.snow,fog:sky.fog});
    const grey=c=>{const l=c.r*.3+c.g*.59+c.b*.11;return c.lerp(new T.Color(l*.95,l,l*1.05),Math.min(1,overcast*.85+sky.fog*.4*(1-night)));};
    // Fog mixes in linear light, like the towers it hides; the lamps keep their authored values.
    scene.fog.color.copy(grey(new T.Color(a.fog).convertSRGBToLinear().lerp(new T.Color(b.fog).convertSRGBToLinear(),t))).multiplyScalar(1-.55*sky.rain*(1-night));
    scene.fog.density=number(a.density,b.density)*(1-.3*clear+.1*sky.rain*(1-night)+.15*sky.snow+1.3*sky.fog);
    lights.hemi.color.copy(grey(color(a.hemi[0],b.hemi[0])));lights.hemi.groundColor.copy(color(a.hemi[1],b.hemi[1]));storm.hemi=lights.hemi.intensity=number(a.hemi[2],b.hemi[2]);
    storm.color.copy(color(a.sun[0],b.sun[0]));lights.sun.color.copy(storm.color);storm.sun=lights.sun.intensity=number(a.sun[1],b.sun[1])*sunlit;
    lights.sun.position.set(...a.sun[2]).lerp(new T.Vector3(...b.sun[2]),t);
    lights.fill.color.copy(grey(color(a.fill[0],b.fill[0])));lights.fill.intensity=number(a.fill[1],b.fill[1]);
    lights.cityCyan.color.copy(grey(color(a.window[0],b.window[0])));lights.cityCyan.intensity=number(a.window[1],b.window[1]);lights.cityRose.color.copy(grey(color(a.window[2],b.window[2])));lights.cityRose.intensity=number(a.window[3],b.window[3]);
    if(bloomPass){bloomPass.strength=number(a.bloom[0],b.bloom[0]);bloomPass.threshold=hdrEnabled?number(a.bloom[1],b.bloom[1]):.80;}
    renderer.toneMappingExposure=number(a.exposure,b.exposure);if(outputPass)outputPass.uniforms.toneMappingExposure.value=renderer.toneMappingExposure;
    renderer.shadowMap.needsUpdate=true;
  }
  function showPlace() { const line=document.getElementById('room-place'),text=window.PenthouseTime.place();if(line.textContent!==text)line.textContent=text; }
  function showSky() { setSky(window.PenthouseTime.sky(conditions)); }
  function loadWeather() {
    weatherDue=performance.now()+window.PenthouseTime.FRESH_MS;
    showPlace();
    window.PenthouseTime.load().then(next=>{
      if(!next||disposed)return;
      showPlace();
      // Before the room is on show there is nothing to ease from.
      if(!ready||reduced){conditions=next;if(ready){showSky();probeDirty=true;}return;}
      easing={from:conditions,to:next,start:performance.now()};
    });
  }
  // The light creeps with the clock and eases when new weather arrives. Reflections
  // are re-captured only once it has settled: that is the one costly part.
  function followSky(now) {
    if(easing){
      const p=Math.min(1,(now-easing.start)/5000);conditions=window.PenthouseTime.blend(easing.from,easing.to,p*p*(3-2*p));showSky();
      if(p===1){easing=null;probeDirty=true;}
    }else if(now>=skyDue){
      const first=!skyDue;skyDue=now+60000;if(!first){showSky();probeDirty=true;}
      if(now>=weatherDue)loadWeather();
    }
  }
  function paintMotion() {
    const button=document.getElementById('motion-toggle');button.setAttribute('aria-pressed',String(moving));button.textContent=moving?'on':'off';
  }
  function toggleMotion() {
    moving=!moving;paintMotion();
  }
  // Rasterising the desktop is a long main-thread task. From across the room the
  // monitor is a few dozen pixels, so only refresh it when it can be read.
  function screenReadable() {
    if(!screenBounds||!camera)return true;
    const center=screenBounds.getCenter(new T.Vector3()).project(camera);
    if(center.z<-1||center.z>1||Math.abs(center.x)>1.15||Math.abs(center.y)>1.15)return false;
    return projectedScreenRect().h>=110;
  }
  function refreshScreen(force) {
    if(!screenTexture||!screenDirty||refreshing||inComputer||document.hidden||!window.htmlToImage)return;
    if(!force&&!screenReadable())return;
    refreshing=true;screenDirty=false;
    if(force)rasterizeScreen();
    else if(window.requestIdleCallback)requestIdleCallback(rasterizeScreen,{timeout:600});
    else setTimeout(rasterizeScreen,0);
  }
  function rasterizeScreen() {
    if(disposed){refreshing=false;return;}
    window.htmlToImage.toCanvas(screenElement,{pixelRatio:1.25,backgroundColor:'#000',cacheBust:false,skipFonts:true}).then(c=>{if(disposed)return;const surface=document.createElement('canvas');surface.width=512;surface.height=384;const ctx=surface.getContext('2d');ctx.filter='blur(.8px)';ctx.drawImage(c,0,0,512,384);screenTexture.image=surface;screenTexture.needsUpdate=true;}).catch(()=>{screenDirty=true;}).finally(()=>{refreshing=false;});
  }
  function hit(event) {
    pointer.set(event.clientX/innerWidth*2-1,-event.clientY/innerHeight*2+1);raycaster.setFromCamera(pointer,camera);
    // Only the room can hold hotspots; skipping rain, mirrors and the city keeps
    // hover cheap while room surfaces still occlude what is behind them.
    if(!roomModel)return null;
    const first=raycaster.intersectObjects(extras?[roomModel,extras.group]:[roomModel],true)[0];
    // Through the glass, the city's signs, spinners and whale come first.
    if(first?.object.name.startsWith('GLASS_')&&extras){const outside=extras.pick(event);if(outside)return outside;}
    return first?.object.userData.hotspot||null;
  }
  function setDesktopAmbient(on) { window.Mac?.setAmbient?.(on); }
  function wire() {
    let down=null,hoverEvent=null,hoverFrame=0;const canvas=renderer.domElement,tip=document.getElementById('room-tooltip');
    // Pointer events can arrive several times per frame; ray-test at most once per frame.
    function queueHover(e) {
      hoverEvent=e;if(hoverFrame)return;
      hoverFrame=requestAnimationFrame(()=>{hoverFrame=0;const pending=hoverEvent;hoverEvent=null;if(pending&&!disposed)hoverAt(pending);});
    }
    cleanups.push(()=>cancelAnimationFrame(hoverFrame));
    function hoverAt(e) {
      if(e.pointerType==='touch'||down||inComputer||flight){tip.classList.remove('visible');return;}
      const h=hit(e);
      canvas.style.cursor=h?'pointer':'grab';tip.textContent=h?.name||'';
      tip.style.transform=`translate(${Math.min(innerWidth-220,e.clientX+16)}px,${Math.min(innerHeight-45,e.clientY+18)}px)`;
      tip.classList.toggle('visible',!!h);
    }
    on(canvas,'pointerdown',e=>{
      if(down&&e.pointerId!==down.id){down.moved=true;return;}
      if(e.button!==0||inComputer||flight?.computer){down=null;return;}
      down={x:e.clientX,y:e.clientY,id:e.pointerId,moved:false};takeOver();
      clearHoverFeedback();tip.classList.remove('visible');canvas.style.cursor='grabbing';
    });
    on(canvas,'pointerup',e=>{
      if(inComputer||flight?.computer){down=null;return;}
      const pressed=down;down=null;
      if(pressed&&e.pointerId===pressed.id&&!pressed.moved&&Math.hypot(e.clientX-pressed.x,e.clientY-pressed.y)<5){
        const h=hit(e);if(h)h.action();
      }
      hoverAt(e);
    });
    on(canvas,'pointermove',e=>{
      if(down&&!down.moved&&Math.hypot(e.clientX-down.x,e.clientY-down.y)>=5)down.moved=true;
      if(down){if(down.moved)canvas.style.cursor='grabbing';return;}
      queueHover(e);
    });
    on(canvas,'pointerleave',()=>{down=null;clearHoverFeedback();tip.classList.remove('visible');canvas.style.cursor='grab';});
    on(canvas,'pointercancel',()=>{down=null;clearHoverFeedback();tip.classList.remove('visible');});
    on(controls,'start',()=>{clearHoverFeedback();tip.classList.remove('visible');});
    on(window,'blur',()=>{down=null;clearHoverFeedback();tip.classList.remove('visible');});
    document.querySelectorAll('[data-view]').forEach(b=>on(b,'click',()=>goTo(b.dataset.view)));
    document.querySelectorAll('[data-enter-computer]').forEach(b=>on(b,'click',enterComputer));on(document.getElementById('room-back'),'click',()=>exitComputer());
    document.querySelectorAll('[data-enter-phone]').forEach(b=>on(b,'click',enterPhone));
    on(window,'popstate',e=>{if(e.state?.phone===true)enterPhone();else if(device==='phone'&&inComputer)exitPhone();});
    on(document.getElementById('motion-toggle'),'click',toggleMotion);
    const help=document.getElementById('room-help');const openHelp=()=>{if(!help.open)help.showModal();};on(document.getElementById('help-close'),'click',()=>help.close());
    on(window,'keydown',e=>{
      if(help.open)return;
      if(e.key==='Escape'){if(e.defaultPrevented)return;if(inComputer||flight?.computer)exitComputer();else if(!extras?.onKey(e))goTo('room');return;}
      if(inComputer||flight?.computer||/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)||e.metaKey||e.ctrlKey||e.altKey)return;
      if(e.key==='?'){e.preventDefault();openHelp();return;}
      if(extras?.onKey(e)){e.preventDefault();clearHoverFeedback();tip.classList.remove('visible');return;}
      const key=e.key.toLowerCase();const actions={c:enterComputer,p:enterPhone,'1':()=>goTo('room'),'2':()=>goTo('desk'),'3':()=>goTo('city'),l:toggleCeiling,n:toggleMotion,r:()=>goTo('room')};
      if(actions[key]){e.preventDefault();actions[key]();}
      if(key.startsWith('arrow')){e.preventDefault();clearHoverFeedback();takeOver();controls.nudge(key==='arrowleft'?.09:key==='arrowright'?-.09:0,key==='arrowup'?.06:key==='arrowdown'?-.06:0);}
    });
    // The desk keyboard mirrors real keystrokes, wherever the visitor types.
    on(window,'keydown',e=>{if(workstation?.pressKey(e,true)&&!e.repeat)window.PenthouseAudio?.keyClick();},true);
    on(window,'keyup',e=>workstation?.pressKey(e,false),true);
    on(window,'blur',()=>workstation?.releaseKeys());
    const observer=new MutationObserver(()=>{screenDirty=true;});observer.observe(screenElement,{childList:true,subtree:true,attributes:true,characterData:true});cleanups.push(()=>observer.disconnect());
    textureTimer=setInterval(refreshScreen,1800);
    on(window,'resize',()=>{clearHoverFeedback();weather?.resize(innerWidth,innerHeight);resizePostprocessing();camera.fov=innerWidth<700?58:52;camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);renderer.setPixelRatio(renderPixelRatio());if(device==='phone'&&(inComputer||flight?.computer))resizePhone();else if(inComputer)layoutComputer();else if(flight?.computer==='enter'){const p=computerPose();flight.to=p.position;flight.target=p.target;}});
    on(reducedQuery,'change',e=>{reduced=e.matches;if(reduced&&moving)toggleMotion();if(reduced)finishFlight();});
    on(document,'visibilitychange',()=>{clearHoverFeedback();clock.getDelta();if(!document.hidden)lastFrame=0;});
    on(canvas,'webglcontextlost',e=>{e.preventDefault();showError('The graphics connection paused. Reload to return to the room.');});
  }
  function showError(message) {
    if(arrival){arrival.fail(message);return;}
    const loading=document.getElementById('loading');loading.style.opacity='1';loading.style.display='flex';loading.innerHTML='';const panel=document.createElement('div');panel.className='term error-actions';panel.style.display='block';const text=document.createElement('p');text.textContent=message;panel.append(text);const link=document.createElement('a');link.href='?as='+owner.key+'&scene=desktop';link.textContent='Open the accessible desktop';panel.append(link);loading.append(panel);
  }
  function updateStormLighting(strength) {
    // Between flashes the sky's own light stands; restore it once after each.
    if(!strength&&!storm.lit)return;
    storm.lit=strength>0;
    // Reuse the existing fixed-direction light and its cached shadows. The floor
    // captures this flash naturally; no cubemap rebake or extra scene pass is needed.
    lights.sun.intensity=storm.sun+strength*.72;
    lights.sun.color.copy(storm.color).lerp(stormWhite,strength);
    lights.hemi.intensity=storm.hemi+strength*.12;
    weather?.setLightning(strength);
  }
  function animate(now) {
    frame=requestAnimationFrame(animate);if(document.hidden||inComputer){clock.getDelta();return;}
    const budget=flight?0:1000/(lite?30:60);
    const sinceLast=now-lastFrame;
    if(budget&&sinceLast<budget-.5)return;
    // Carry fractional frame time forward instead of turning 45 fps into 30 at 60 Hz.
    // The half-millisecond tolerance absorbs requestAnimationFrame timestamp jitter.
    lastFrame=budget?lastFrame+budget*Math.max(1,Math.floor((sinceLast+.5)/budget)):now;
    const dt=Math.min(clock.getDelta(),.1);if(moving)elapsed+=dt;
    if(flight){
      const p=Math.min(1,(now-flight.start)/flight.duration);
      if(flight.phone){
        phoneView=T.MathUtils.lerp(flight.fromView,flight.computer==='enter'?1:0,p);
        deskPhone.place(camera,phoneView,phoneFrom);deskPhone.show(camera,phoneView);
      }else{
      let e=flight.computer?p*p*p*(p*(p*6-15)+10):p<.5?4*p*p*p:1-Math.pow(-2*p+2,3)/2;
      if(flight.computer){
        // A proportional distance change gives the monitor a steady apparent
        // growth rate, avoiding a rush of magnification at the end of the dolly.
        const fromDistance=flight.from.distanceTo(flight.fromTarget),toDistance=flight.to.distanceTo(flight.target);
        const ratio=toDistance/fromDistance;
        if(fromDistance>.01&&toDistance>.01&&Number.isFinite(ratio)&&Math.abs(ratio-1)>.0001)e=(1-Math.pow(ratio,e))/(1-ratio);
      }
      camera.position.lerpVectors(flight.from,flight.to,e);controls.target.lerpVectors(flight.fromTarget,flight.target,e);camera.lookAt(controls.target);
      if(flight.computer)updateComputerFlight(p);
      }
      if(p===1)finishFlight();
    }
    followSky(now);if(!flight&&!inComputer)controls.update(dt);extras?.update();workstation?.update(elapsed);city.update(elapsed,moving&&!reduced);updateStormLighting(city.getLightningIntensity());const hologramLight=city.getHologramLight();weather?.setHologramLight(hologramLight?{...hologramLight,strength:hologramLight.intensity}:null);weather?.update(elapsed);if(probeDirty)refreshRoomProbe();weather?.capture(renderer,scene,camera,[floorReflection]);if(composer)composer.render(dt);else renderer.render(scene,camera);
    monitorFrame(now);
    return true;
  }
  async function init() {
    try {
      // The desktop's wandering critters and notes only matter on the computer.
      setDesktopAmbient(false);loadWeather();
      window.PenthouseLightingOptimization?.install(T);
      scene=new T.Scene();scene.fog=new T.FogExp2(0x9b7150,.0042);
      // The composer renders scene edges into an ordinary HDR target and applies
      // FXAA at the end. Canvas MSAA only resamples that fullscreen result.
      // Retain native antialiasing when the postprocessing path is unavailable.
      const hasPostFXAA=!!(T.EffectComposer&&T.RenderPass&&T.UnrealBloomPass&&T.ShaderPass&&T.CopyShader&&T.FXAAShader);
      renderer=new T.WebGLRenderer({antialias:!hasPostFXAA,alpha:false,powerPreference:'high-performance'});renderer.setSize(innerWidth,innerHeight);renderer.setPixelRatio(renderPixelRatio());hdrEnabled=!!(T.EffectComposer&&T.RenderPass&&T.UnrealBloomPass&&T.ShaderPass&&T.CopyShader&&renderer.capabilities.isWebGL2&&renderer.extensions.has('EXT_color_buffer_float'));
      // Keep this stable before any material compiles: Three r128 does not always
      // invalidate its program cache when only the renderer tone-mapping mode changes.
      renderer.outputEncoding=hdrEnabled?T.LinearEncoding:T.sRGBEncoding;renderer.toneMapping=hdrEnabled?T.NoToneMapping:T.ACESFilmicToneMapping;renderer.toneMappingExposure=.97;renderer.shadowMap.enabled=!lite;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.domElement.id='gl';renderer.domElement.setAttribute('aria-label',owner.short+'’s penthouse overlooking a futuristic city. Drag or use the arrow keys to look around.');renderer.domElement.setAttribute('role','img');document.body.append(renderer.domElement);
      camera=new T.PerspectiveCamera(innerWidth<700?58:52,innerWidth/innerHeight,.1,4000);const start=pose('room');camera.position.copy(start.position);
      controls=window.PenthouseLook.create(T,camera,renderer.domElement,{target:start.target});
      arrival?.stage('Opening the room and city…');arrival?.progress('city',.05);
      environment();const lighting=await fetch('shared/assets/city-lighting.json').then(r=>{if(!r.ok)throw new Error('City lighting could not load');return r.json();});
      city=window.PenthouseCity.create(T,{lite,reducedMotion:reduced,lighting,whaleOnly:true});city.group.scale.setScalar(4);scene.add(city.group);
      // The desk's record player is optional: the records still play without it.
      const turntable=new Promise(resolve=>new T.GLTFLoader().load('shared/assets/models/turntable/pioneer-xl-a700s.glb',g=>resolve(g.scene),undefined,error=>{console.warn('Turntable unavailable',error);resolve(null);}));
      await Promise.all([loadPenthouse().then(()=>arrival?.progress('room',1)),city.loadLighting().then(()=>arrival?.progress('city',1))]);if(disposed)return;
      arrival?.stage('Waking the whale…');arrival?.progress('traffic',.05);
      const hologram=await new Promise((resolve,reject)=>new T.GLTFLoader().load('shared/assets/models/city/holographic-whale.glb',resolve,undefined,reject));
      if(disposed){hologram.scene.traverse(o=>{o.geometry?.dispose();[].concat(o.material||[]).forEach(m=>m.dispose());});return;}
      city.setWhaleModel(hologram);
      // Room area lights cannot reach the city; skip their per-pixel cost there.
      window.PenthouseLightingOptimization?.excludeAreaLights?.(city.group);
      arrival?.progress('traffic',1);arrival?.stage('Opening the view…');arrival?.progress('view',.1);
      weatherQuality.captureScale=lite?Math.min(.5,quality.captureScale):quality.captureScale;
      weather=window.PenthouseWeather?.create(T,{lite,quality:weatherQuality});if(weather){scene.add(weather.group);weather.resize(innerWidth,innerHeight);}
      buildPostprocessing();showSky();probeDirty=true;
      // The room opens by city light; the ceiling panels are a click (or L) away.
      setCeiling(false);
      // Optional review view keeps exposure fixed while isolating aerial perspective.
      if(new URLSearchParams(location.search).get('review')==='clear'){scene.fog.density=0;city.setAtmosphere(false);}
      wire();
      const deckModel=await turntable;if(disposed)return;
      try{
        extras=window.PenthouseExtras?.attach({T,turntable:deckModel,scene,camera,controls,city,renderer,roomModel,owner,hotspot,on,enterComputer,say:sayLine,
          baseFov:()=>innerWidth<700?58:52,reduced:()=>reduced||!moving,isFlying:()=>!!flight,isInComputer:()=>inComputer,isFlyingToComputer:()=>!!flight?.computer})||null;
      }catch(error){console.warn('Penthouse extras unavailable',error);extras=null;}
      showSky();
      if(search.has('perf')){perfPanel=document.createElement('pre');perfPanel.id='perf-panel';perfPanel.className='room-ui';document.body.append(perfPanel);renderer.info.autoReset=false;}
      screenHost.inert=true;screenHost.setAttribute('aria-hidden','true');paintMotion();sayLine();
      ready=true;window.__sceneLoaded=true;
      if(composer)composer.render(0);else renderer.render(scene,camera);
      // The room/workstation are the only shadow casters; neither they nor the
      // two shadow-light transforms animate. Preserve these full-resolution maps.
      renderer.shadowMap.autoUpdate=false;
      // The first animation frame completes reflection captures with the same
      // simulation/light state as normal rendering. Reveal only after that work,
      // so the room does not pause for cube maps just as it becomes interactive.
      function firstFrame(now) {
        if(disposed)return;
        try {
          if(!animate(now)){
            // animate already queued its successor. Keep exactly one retry
            // while hidden or frame-gated, without revealing an unfinished view.
            cancelAnimationFrame(frame);frame=requestAnimationFrame(firstFrame);return;
          }
          // Fetch the phone once the room is up, so picking it up never waits.
          if(deskPhone)setTimeout(()=>{if(!disposed)deskPhone.load();},1200);
          if(arrival)arrival.finish();else{const loading=document.getElementById('loading');loading.style.display='none';}
        } catch(error) {
          cancelAnimationFrame(frame);frame=0;
          console.error('Penthouse scene failed',error);
          showError('This browser could not open the 3D room. Your desktop is still available.');
        }
      }
      frame=requestAnimationFrame(firstFrame);
      on(window,'pagehide',event=>{if(!event.persisted)dispose();});
    } catch(error) { console.error('Penthouse scene failed',error);showError('This browser could not open the 3D room. Your desktop is still available.'); }
  }
  function dispose() {
    disposed=true;arrival?.dispose();extras?.dispose();extras=null;flight=null;clearComputer();deskPhone?.dispose();cancelAnimationFrame(frame);clearInterval(textureTimer);cleanups.forEach(fn=>fn());
    // The workstation owns its generated resources; the live desktop texture
    // belongs to this scene. Release it before cleanup.
    if(workstation){workstation.dispose();screenTexture?.dispose();}
    reflectionVisibility?.dispose();bloomComposite?.dispose();
    controls?.dispose();city?.dispose();weather?.dispose();bloomPass?.dispose();outputPass?.material.dispose();fxaaPass?.material.dispose();composer?.renderTarget1.dispose();composer?.renderTarget2.dispose();probeTarget?.dispose();probeMap?.dispose();floorReflection?.getRenderTarget().dispose();
    const geometries=new Set(),materials=new Set(),textures=new Set();scene?.traverse(o=>{if(o.geometry)geometries.add(o.geometry);[].concat(o.material||[]).forEach(m=>{materials.add(m);for(const value of Object.values(m)){if(value?.isTexture)textures.add(value);}});});geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());textures.forEach(t=>t.dispose());renderer?.dispose();
  }
  window.PenthouseScene={init,enterComputer,enterPhone,exitPhone,exitComputer,goTo,dispose,getStatus:()=>({ready,extras:extras?.stats()||null,modelLoaded,modelMetrics,workstation:workstation?.getStats(),city:city?.getStats?.(),weather:!!weather,mood,conditions,lightOn,moving,view:currentView,inComputer,device,transition:flight?.computer||null,lite,rendering:{pixelRatio:renderer?.getPixelRatio(),hdr:hdrEnabled,qualityTier,quality:quality.name,forced:forcedQuality!==null,monitor:{samples:frameSamples.length,slowFor:slowSince?Math.round(performance.now()-slowSince):0,warmup:Math.max(0,Math.round(monitorFrom-performance.now()))}},look:controls?.getState?.(),drawCalls:renderer?.info.render.calls})};
})();
