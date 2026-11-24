import {catchCodes} from './catch-log';
import {ReefOctopus,chromatophores} from './octopus';
import {Sediment} from './sediment';
import {ShallowLife} from './shallow-life';
// Cold Smoke (Huisky, MIT): detail textures, strata and soft-shadow filtering adapted locally.
// Full license: third-party/cold-smoke-LICENSE.md. All visible geometry is real 3D.
import * as T from 'three';import type * as TT from '../../node_modules/@types/three/index';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {coldSmokeTextures} from './cold-smoke-materials';
import {terrain,coastalColonies,makeOasisReef,reefRefuge,centerAt,sandFloor,rockField,movingVolumes,decorVolumes,steerAboveReef,swimmerExtent,swimmerBelowSurface} from './landscape';
import {kelpGeometry,meadowGeometry} from './ecology';
import {SeaLife, reefFishStroke, shoalStroke} from './sea-life';
import {cucumberPose} from './cucumber-pose';
import {dolphinModel,conchModel} from './wildlife-assets';
import {auditedModels} from './audited-models';
import {decodeAuditedGeometry,type PackedModel} from './audit-mesh';
import {ReefDiscoveries, eelMotion, gardenEelGeometry} from './reef-discoveries';
import {DiverBubbles,surfaceBubbles} from './surface-bubbles';
import {MoonJellies} from './moon-jellies';
import {anemoneMotion,ReefAnemones} from './anemones';
import {hullBarnacles,placeWreck} from './wreck';
import {bedTile, nearestOasis, OceanTiles, sectorPlants, shallowSite, shoreEntry, type HabitatKind, type Oasis} from './open-water';
import {turtleArt,fishArt} from './assets';
import {rigTurtleFlippers,turtleCycle,turtleRouteTime} from './turtle-swim';
import { atmosphere, surfaceHeight, surfaceWaves } from './surface-view';
import {crestFoam} from './surface-foam';
declare const REEF_TEXTURE_ASSETS: Record<string,string>|undefined;
declare const REEF_CROP_KELP_ATLAS: boolean|undefined;
const textureAssets=typeof REEF_TEXTURE_ASSETS==='undefined'?{}:REEF_TEXTURE_ASSETS;
const kelpAtlasScale=typeof REEF_CROP_KELP_ATLAS!=='undefined'&&REEF_CROP_KELP_ATLAS?2:1;
type Shader=Parameters<TT.Material['onBeforeCompile']>[0];
type HabitatLod={near:TT.Mesh;far:TT.Mesh;bounds:TT.Box3;grass:boolean};
export interface View{pos:[number,number,number];yaw:number;pitch:number;}
const water=`uniform sampler2D uWaterNoise;uniform float uOceanTime;
vec3 waterLight(vec3 ray){float up=clamp(ray.y*.5+.5,0.,1.);float mu=max(dot(ray,normalize(vec3(-.45,.86,-.25))),0.);return mix(vec3(.003,.040,.075),vec3(.045,.31,.39),pow(up,1.8))+vec3(.13,.18,.17)*pow(mu,32.);}
vec3 underwater(vec3 light,vec3 wp,vec3 eye){vec3 ray=wp-eye;float d=length(ray);vec3 tr=exp(-d*vec3(.027,.014,.010))*(1.-smoothstep(29.,59.,d));return light*tr+waterLight(normalize(ray))*(1.-tr);}`;
const fishDeform='transformed.z+=sin(uOceanTime*5.2+position.x*6.)*pow(max(-position.x,0.),1.3)*.23;';
const plantDeform=`float h=plantHeight;float phase=uOceanTime*.65+position.z*.17+position.x*.08;transformed.x+=sin(phase+h*.34)*h*h*.015;transformed.z+=cos(phase*.83+h*.21)*h*h*.008;transformed.y+=sin(phase*1.7+h)*plantFlex*.045;
float tipMotion=plantFlex*min(.078,h*.11);transformed.x+=tipMotion*sin(phase*1.56-h*.92);transformed.z+=tipMotion*.76*sin(phase*1.18+h*.67);
vec3 toEye=transformed-uEye;float dist=length(toEye);if(dist<1.1&&plantFlex>.1)transformed+=normalize(toEye+vec3(.001,0.,0.))*(1.1-dist)*plantFlex*.7;`;
// A periodic atlas of refracted light projected through several wind-wave directions.
const waveFocus=`
float focusFrame(vec2 spatialUV,float frame){
  vec2 tile=vec2(mod(frame,8.),floor(frame*.125));
  return texture2D(uCaustic,(tile*128.+3.+fract(spatialUV)*122.)/vec2(1024.,768.)).r;
}
float sunlightFocus(vec2 footprint,float depth,float time){
  vec2 p=footprint*.10;
  p+=vec2(sin(footprint.y*.23+footprint.x*.12),cos(footprint.x*.21-footprint.y*.08))*.08;
  float t=mod(time*(48./7.1),48.);
  float a=floor(t);
  float focus=mix(focusFrame(p,a),focusFrame(p,mod(a+1.,48.)),fract(t));
  float footprintWidth=max(length(dFdx(p)),length(dFdy(p)));
  float visible=(1.-smoothstep(.017,.070,footprintWidth))*exp(-depth*.14);
  return (smoothstep(.37,.85,focus)*1.06-.029)*visible;
}
`;

export class CanyonRenderer{
 mode='webgl' as const;quality=1;drawCalls=0;triangles=0;shadowUpdates=0;shadowDraws=0;ready:Promise<void>;
 private gpu:TT.WebGLRenderer;private scene=new T.Scene();private underwaterScene=new T.Group();private camera=new T.PerspectiveCamera(62,1,.045,240);private sun=new T.DirectionalLight(0xffefda,2.78);private time={value:0};private eye={value:new T.Vector3()};private caustic={value:null as TT.Texture|null};private atlas={value:null as TT.Texture|null};private rockTexture={value:null as TT.Texture|null};private rockRelief={value:null as TT.Texture|null};private sandTexture={value:null as TT.Texture|null};private sandRelief={value:null as TT.Texture|null};private generated=coldSmokeTextures();private terrainGroup:TT.Group;private ocean:OceanTiles;private life:SeaLife;private coral!:TT.MeshStandardMaterial;
 get lifeCounts(){return this.life.sightings;}
 get maxWildlifeHeight(){
  let height=this.life.maxSwimmerHeight;
  if(this.turtle.visible)height=Math.max(height,this.turtle.position.y+this.turtleRadius);
  for(const fish of this.fish)if(fish.visible)height=Math.max(height,fish.position.y+this.clownRadius*fish.scale.x);
  return height;
 }private sky!:TT.Mesh;private readonly foam:ReturnType<typeof crestFoam>;private meniscus!:TT.Mesh;private waterSurface!:TT.Mesh;private gravel={value:null as TT.Texture|null};
 get loadedTiles(){return this.ocean.loaded;}
 get queuedTiles(){return this.ocean.queued;}private cliff:TT.MeshStandardMaterial;private sand:TT.MeshStandardMaterial;private turtle:TT.Mesh;private fish:TT.Mesh[]=[];private habitatLods=new Set<HabitatLod>();private floorCasters=new Set<TT.Mesh>();private plankton:TT.Points;
 private discoveries:ReefDiscoveries;
 private readonly jellies:MoonJellies;
 private readonly anemones:ReefAnemones;
 private readonly wreck:TT.Mesh;
 private readonly barnacleGrowth:TT.Mesh;
 private readonly timber={value:null as TT.Texture|null};
 private readonly timberRelief={value:null as TT.Texture|null};
 private readonly turtleRadius:number;
 private turtleOasis?:Oasis;
 private octopusOasis?:Oasis;
 private readonly strokeTurtle:ReturnType<typeof rigTurtleFlippers>;
 private readonly clownRadius:number;
 private bubbles:ReturnType<typeof surfaceBubbles>;
 private readonly exhalation:DiverBubbles;
 private readonly sediment:Sediment;
 readonly shallow:ShallowLife;
 readonly octopus:ReefOctopus;
 breathEffort=0;
 get diverBreaths(){return this.exhalation.emitted;}
 get diverBubbles(){return this.exhalation.particlesEmitted;}
 private branchingCoral!:TT.MeshStandardMaterial;
 private textures:TT.Texture[]=[];private geometries:TT.BufferGeometry[]=[];private materials:TT.Material[]=[];private lightDir=new T.Vector3(-.45,.86,-.25).normalize();private lightX=new T.Vector3().crossVectors(new T.Vector3(0,1,0),this.lightDir).normalize();private lightY=new T.Vector3().crossVectors(this.lightDir,this.lightX);private scratch=new T.Vector3();private center=new T.Vector3();private look=new T.Vector3();
 constructor(public canvas:HTMLCanvasElement,onBreath?:(side:number)=>void){const context=canvas.getContext('webgl2',{alpha:false,antialias:true,powerPreference:'low-power'})||canvas.getContext('webgl',{alpha:false,antialias:true,powerPreference:'low-power'});if(!context)throw Error('WebGL unavailable');if(!('texImage3D' in context)&&!context.getExtension('OES_standard_derivatives'))throw Error('WebGL derivatives unavailable');
  this.gpu=new T.WebGLRenderer({canvas,context:context as WebGLRenderingContext,antialias:true,alpha:false});this.gpu.outputColorSpace=T.SRGBColorSpace;this.gpu.toneMapping=T.ACESFilmicToneMapping;this.gpu.toneMappingExposure=1.08;this.gpu.shadowMap.enabled=true;this.gpu.shadowMap.autoUpdate=false;this.gpu.shadowMap.type=T.PCFShadowMap;
  this.scene.add(new T.HemisphereLight(0xb3e5f2,0x697e75,1.70));this.sun.castShadow=true;this.sun.shadow.mapSize.set(1536,1536);Object.assign(this.sun.shadow.camera,{left:-18,right:18,top:18,bottom:-18,near:.5,far:100});this.sun.shadow.normalBias=.010;this.sun.shadow.bias=-.00010;this.scene.add(this.sun,this.sun.target,this.underwaterScene);this.textures.push(...Object.values(this.generated));
  this.makeSky();
  this.foam=crestFoam(this.time,this.generated.detail);
  this.scene.add(this.foam);
  this.geometries.push(this.foam.geometry);
  this.materials.push(this.foam.material);
  this.cliff=this.material(0xffffff,.92);this.sand=this.material(0xffffff,.95);
  const wreckMat=this.material(0xf2f1e0,.84);
  wreckMat.side=T.DoubleSide;
  this.weatheredHull(wreckMat);
  this.wreck=placeWreck(decodeAuditedGeometry(auditedModels.wreck),wreckMat);
  const shellFinish=this.material(0xffffff,.92);
  shellFinish.vertexColors=true;
  this.barnacleGrowth=hullBarnacles(this.wreck,shellFinish);
  this.terrainGroup=terrain(this.wreck);
  this.wreck.add(this.barnacleGrowth);
  this.geometries.push(this.barnacleGrowth.geometry);
  for(const obj of this.terrainGroup.children)if(obj.userData.reef)(obj as TT.Mesh).material=this.cliff;
  this.underwaterScene.add(this.terrainGroup);this.geology(this.cliff,false);this.geology(this.sand,true);
  this.jellies=new MoonJellies(this.underwaterScene,water,this.time);
  const livingTissue=this.anemoneMaterial();
  this.anemones=new ReefAnemones(this.underwaterScene,this.terrainGroup,livingTissue,this.depthMaterial(anemoneMotion,false));
  const tm=this.material(0xffffff,.5),turtleGeometry=this.packed(turtleArt);
  this.strokeTurtle=rigTurtleFlippers(turtleGeometry);
  this.turtle=new T.Mesh(turtleGeometry,tm);
  this.turtle.castShadow=this.turtle.receiveShadow=true;
  this.turtle.onBeforeShadow=()=>this.shadowDraws++;
  this.underwaterScene.add(this.turtle);
  // The expanded bounds account for the shoulder sweep in color, shadow and collision.
  turtleGeometry.boundingSphere!.radius+=.18;
  this.turtleRadius=swimmerExtent(turtleGeometry,0);
  const half=turtleGeometry.boundingBox!.getSize(new T.Vector3()).multiplyScalar(.5).add(new T.Vector3(.20,.46,.25));
  movingVolumes.push({center:this.turtle.position,half,rotation:this.turtle.quaternion,object:this.turtle});
  const fm=this.material(0xffffff,.52),fg=this.packed(fishArt);this.clownRadius=swimmerExtent(fg,.23*Math.max(0,-fg.boundingBox!.min.x)**1.3);for(let i=0;i<9;i++){const mesh=new T.Mesh(fg,fm);mesh.scale.setScalar(.43+(i%3)*.10);mesh.receiveShadow=mesh.castShadow=true;mesh.userData.phase=i*1.73;this.fish.push(mesh);this.underwaterScene.add(mesh);const bounds=fg.boundingBox||new T.Box3().setFromBufferAttribute(fg.attributes.position as TT.BufferAttribute),half=bounds.getSize(new T.Vector3()).multiplyScalar(mesh.scale.x*.5).addScalar(.08);movingVolumes.push({center:mesh.position,half,rotation:mesh.quaternion,object:mesh});}this.animateMaterial(fm,fishDeform,null,'fish');for(const fish of this.fish)fish.customDepthMaterial=this.depthMaterial(fishDeform,false);
  const dolphinMat=this.material(0xffffff,.53),conchMat=this.material(0xffffff,.72);
  const starMat=this.material(0xfff7f0,.80),bottomMat=this.material(0xf0e9df,.83),tangMat=this.material(0xffffff,.48);
  tangMat.side=T.DoubleSide;tangMat.alphaTest=.42;
  const butterflyMat=this.material(0xffffff,.58),schoolMat=this.material(0xf3f4f5,.44);
  butterflyMat.side=T.DoubleSide;butterflyMat.alphaTest=.35;
  bottomMat.side=T.DoubleSide;
  this.animateMaterial(tangMat,reefFishStroke,null,'tang');
  this.animateMaterial(butterflyMat,reefFishStroke,null,'butterfly');
  this.animateMaterial(schoolMat,shoalStroke,null,'silver-school');
  const star=decodeAuditedGeometry(auditedModels.star);
  const liveShell=decodeAuditedGeometry(auditedModels.scallop);
  const bottom={scallop:decodeAuditedGeometry(auditedModels.scallop),
    cucumber:decodeAuditedGeometry(auditedModels.cucumber)};
  const poseCucumber=cucumberPose(bottom.cucumber);
  const tang=decodeAuditedGeometry(auditedModels.tang),butterfly=decodeAuditedGeometry(auditedModels.butterfly);
  const herring=decodeAuditedGeometry(auditedModels.herring);
  this.geometries.push(...Object.values(bottom),star,tang,butterfly,herring);
  this.life=new SeaLife(this.underwaterScene,bottomMat,
    {material:dolphinMat,geometry:this.art(dolphinModel)},
    {material:conchMat,geometry:this.art(conchModel)},{material:starMat,geometry:star},bottom,poseCucumber,
    {material:tangMat,geometry:tang},{material:butterflyMat,geometry:butterfly},{material:schoolMat,geometry:herring},
    this.depthMaterial(reefFishStroke,false),this.depthMaterial(shoalStroke,false));
  const urchinMat=this.material(0xf5c0a9,.73),abaloneMat=this.material(0xffffff,.65),eelMat=this.material(0xffffff,.44);
  const eelGeometry=gardenEelGeometry();
  this.geometries.push(eelGeometry);
  eelMat.vertexColors=true;
  this.animateMaterial(eelMat,eelMotion,null,'garden-eel');
  this.ocean=this.makeGarden();
  const coralSample=decodeAuditedGeometry(auditedModels.branchingFar);
  this.geometries.push(coralSample);
  const reefShells={
   coral:{geometry:coralSample,material:this.branchingCoral},
   urchin:{geometry:this.packed(auditedModels.urchin),material:urchinMat},
   abalone:{geometry:this.packed(auditedModels.abalone),material:abaloneMat},
  };
  this.discoveries=new ReefDiscoveries(this.underwaterScene,this.terrainGroup,reefShells,eelGeometry,eelMat,this.depthMaterial(eelMotion,false));
  this.plankton=this.makePlankton();this.bubbles=surfaceBubbles(this.time,this.eye);
  this.sediment=new Sediment(this.time,this.bubbles.pixelHeight);
  const crab=decodeAuditedGeometry(auditedModels.crab);
  const crabMaterial=this.material(0xffffff,.61);
  this.shallow=new ShallowLife(this.underwaterScene,crab,crabMaterial,liveShell,bottomMat,this.material(0xb29471,.66),this.sediment,()=>{
   const mesh=new T.Mesh(bottom.cucumber,bottomMat);
   mesh.castShadow=mesh.receiveShadow=true;
   return mesh;
  },poseCucumber);
  this.discoveries.attached.forEach(({kind,mesh,normal},i)=>this.registerReef(catchCodes[kind]+(i+30),kind,mesh,normal));
  this.anemones.specimens.forEach(({mesh,normal,rock})=>this.registerReef('a'+(rock+30),'anemone',mesh,normal));
  const occupied=[...this.anemones.specimens,...this.discoveries.attached].map(({mesh})=>mesh.position);
  for(const {site,id} of coastalColonies(this.terrainGroup,this.cliff,occupied)){
   const root=this.terrainGroup;
   const {mesh}=site.kind==='anemone'?this.anemones.mount(site,root):this.discoveries.mountShell(site,root);
   // Reserve high slots for these permanent beds and keep the former save IDs valid.
   const key=catchCodes[site.kind]+':'+id+':0:'+(site.slot+50);
   mesh.userData.reefSpecimen=key;
   this.registerReef(key,site.kind,mesh,site.normal);
  }
  this.underwaterScene.add(this.sediment.mesh);
  const octopusSkin=this.material(0xffffff,.79);
  const octopusRim=this.material(0xffffff,.73),octopusFeatures=this.material(0xffffff,.50);
  octopusSkin.vertexColors=octopusRim.vertexColors=octopusFeatures.vertexColors=true;
  this.octopus=new ReefOctopus(this.underwaterScene,octopusSkin,octopusRim,octopusFeatures);
  chromatophores(octopusSkin,this.octopus.camouflage);
  this.geometries.push(...this.octopus.geometries);
  this.geometries.push(crab,liveShell,this.sediment.mesh.geometry);
  this.materials.push(this.sediment.mesh.material);

  this.exhalation=new DiverBubbles(this.time,this.eye,this.bubbles.pixelHeight,onBreath);
  this.geometries.push(this.bubbles.mesh.geometry,this.exhalation.mesh.geometry);this.materials.push(this.bubbles.mesh.material,this.exhalation.mesh.material);
  this.underwaterScene.add(this.plankton,this.bubbles.mesh,this.exhalation.mesh);this.surface();this.advance(0,shoreEntry());this.resize();
  this.ready=this.load({tm,fm,dolphinMat,conchMat,starMat,bottomMat,tangMat,butterflyMat,schoolMat,urchinMat,abaloneMat,eelMat,wreckMat,crabMaterial});
 }
 private material(color:number,roughness:number){const m=new T.MeshStandardMaterial({color,roughness,metalness:0});this.materials.push(m);this.lightWater(m);return m;}
 private packed(model:Parameters<typeof decodeAuditedGeometry>[0]){
  const geometry=decodeAuditedGeometry(model);
  this.geometries.push(geometry);
  return geometry;
 }
 private art(a:{vertices:number[];indices:number[];scales:number[]}|PackedModel){if('data' in a)return this.packed(a);const p=[],n=[],uv=[];for(let i=0;i<a.vertices.length;i+=8){for(let j=0;j<3;j++)p.push(a.vertices[i+j]/a.scales[j]);for(let j=3;j<6;j++)n.push(a.vertices[i+j]/a.scales[j]);uv.push(a.vertices[i+6]/a.scales[6],a.vertices[i+7]/a.scales[7]);}const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('normal',new T.Float32BufferAttribute(n,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(a.indices);g.computeBoundingSphere();g.computeBoundingBox();this.geometries.push(g);return g;}
 private lightWater(m:TT.MeshStandardMaterial){m.onBeforeCompile=(s:Shader)=>{Object.assign(s.uniforms,{uOceanTime:this.time,uWaterNoise:{value:this.generated.noise},uCaustic:this.caustic,uAtlas:this.atlas,uRock:this.rockTexture,uRockRelief:this.rockRelief,uSand:this.sandTexture,uSandRelief:this.sandRelief,uGravel:this.gravel,uDetail:{value:this.generated.detail}});s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 oceanWorld;varying vec3 oceanNormal;').replace('#include <worldpos_vertex>','#include <worldpos_vertex>\nvec4 oceanVertex=vec4(transformed,1.);vec3 oceanLocalNormal=objectNormal;\n#ifdef USE_INSTANCING\n oceanVertex=instanceMatrix*oceanVertex;oceanLocalNormal=mat3(instanceMatrix)*oceanLocalNormal;\n#endif\n oceanWorld=(modelMatrix*oceanVertex).xyz;oceanNormal=normalize(mat3(modelMatrix)*oceanLocalNormal);');s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 oceanWorld;varying vec3 oceanNormal;uniform sampler2D uCaustic,uAtlas,uRock,uRockRelief,uSand,uSandRelief,uDetail,uGravel;\n'+water+surfaceWaves+waveFocus);this.softShadow(s);s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>',`
  if(cameraPosition.y>8.78 && lensWaterline(cameraPosition,normalize(oceanWorld-cameraPosition),uOceanTime)>0.)discard;
  float depth=max(0.,9.-oceanWorld.y);
  vec2 footprint=oceanWorld.xz-vec2(.366,.203)*depth;
  outgoingLight+=reflectedLight.directDiffuse*sunlightFocus(footprint,depth,uOceanTime)*(.28+.72*abs(oceanNormal.y));
  outgoingLight=underwater(outgoingLight,oceanWorld,cameraPosition);
  #include <opaque_fragment>
 `);};m.customProgramCacheKey=()=> 'garden-water-v4';}
 private softShadow(shader:Shader){
  // Adapted from Cold Smoke SL.shadow.shadowSoft (02_shaderlib.js), Huisky, MIT.
  // Blocker distance widens the kernel; contact points keep a tight filter.
  let chunk=T.ShaderChunk.shadowmap_pars_fragment.replace('float VSMShadow',`float texture2DShadowLerp(sampler2D map,vec2 size,vec2 uv,float depth){vec2 pixel=uv*size-.5;vec2 f=fract(pixel),a=(floor(pixel)+.5)/size,t=1./size;return mix(mix(texture2DCompare(map,a,depth),texture2DCompare(map,a+vec2(t.x,0.),depth),f.x),mix(texture2DCompare(map,a+vec2(0.,t.y),depth),texture2DCompare(map,a+t,depth),f.x),f.y);}
float VSMShadow`);const start=chunk.indexOf('#if defined( SHADOWMAP_TYPE_PCF )'),end=chunk.indexOf('#elif defined( SHADOWMAP_TYPE_PCF_SOFT )',start);
  const taps=[[-.326,-.406],[-.840,-.074],[-.696,.457],[-.203,.621],[.962,-.195],[.473,-.480],[.519,.767],[.185,-.893]];
  // Interpolate alternate taps. The other taps keep the soft footprint with one lookup each.
  const disk=taps.map(([x,y],i)=>{
   const uv=`shadowCoord.xy+rot*vec2(${x},${y})`;
   return i%2?`texture2DCompare(shadowMap,${uv},shadowCoord.z)`:
    `texture2DShadowLerp(shadowMap,shadowMapSize,${uv},shadowCoord.z)`;
  }).join('+');
  chunk=chunk.slice(0,start)+`#if defined( SHADOWMAP_TYPE_PCF )
   vec2 texel=1./shadowMapSize;float blocker=unpackRGBAToDepth(texture2D(shadowMap,shadowCoord.xy));
   float separation=max(0.,(shadowCoord.z-blocker)*110.);float radius=clamp(1.16+separation*.45,1.16,4.8);
   // Fixed world-space orientation: the filter does not boil with time or screen motion.
   float ang=6.2831853*fract(sin(dot(floor(oceanWorld.xz*40.),vec2(12.9898,78.233)))*43758.5453);vec2 axis=vec2(cos(ang),sin(ang))*radius*texel;mat2 rot=mat2(axis.x,axis.y,-axis.y,axis.x);
   shadow=(${disk})*.125;
   shadow=mix(shadow,1.,smoothstep(.86,.99,max(abs(shadowCoord.x-.5),abs(shadowCoord.y-.5))*2.));
  `+chunk.slice(end);shader.fragmentShader=shader.fragmentShader.replace('#include <shadowmap_pars_fragment>',chunk);
 }
 private geology(m:TT.MeshStandardMaterial,sand:boolean){
  m.bumpMap=this.generated.detail;
  const base=m.onBeforeCompile;
  m.onBeforeCompile=(s:Shader,r:TT.WebGLRenderer)=>{
   base(s,r);
   s.vertexShader=s.vertexShader.replace('#include <common>', '#include <common>\nattribute float reefOcclusion;varying float ao;')
    .replace('#include <begin_vertex>','#include <begin_vertex>\nao=reefOcclusion;');
   if(!sand){
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nattribute float reefSeed; varying float stoneSeed;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nstoneSeed=reefSeed;');
    s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying float stoneSeed;');
   }
   s.fragmentShader=s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float ao;')
    .replace('#include <map_fragment>',sand?`
     vec2 xz=oceanWorld.xz;
     vec3 bed=texture2D(uDetail,xz*.052+vec2(.23,.35)).rgb;
     vec3 shoal=texture2D(uDetail,mat2(.79,-.61,.61,.79)*xz*.118+vec2(.70,.11)).rgb;
     float channel=bed.z*.61+shoal.z*.39;
     float gravelCover=smoothstep(.48,.69,channel+(bed.r-.5)*.18);
     vec2 warp=(bed.rg-.5)*1.16+(shoal.rg-.5)*.46;
     vec2 sandUV=mat2(.77,-.64,.64,.77)*(xz+warp)*1.24;
     vec2 sandBroad=mat2(.38,.925,-.925,.38)*(xz-warp)*.52+vec2(.41,.18);
     float spread=.22+.68*smoothstep(.34,.69,bed.g*.64+shoal.r*.36);
     vec3 sandPhoto=mix(texture2D(uSand,sandBroad).rgb,texture2D(uSand,sandUV).rgb,spread);
     vec2 sandRelief=mix(texture2D(uSandRelief,sandBroad).rg,texture2D(uSandRelief,sandUV).rg,spread);
     vec3 rubble=texture2D(uGravel,xz*.87).rgb;
     float surfHeight=(sandRelief.r-.5)*.023+dot(rubble,vec3(.333))*.018*gravelCover;
     vec3 sandColor=mix(vec3(.89,.82,.68),vec3(1.1,1.02,.87),channel);
     diffuseColor.rgb*=mix(sandPhoto*sandColor*.85+vec3(.087,.079,.066),
       vec3(.127,.148,.123)+rubble*.65,gravelCover*.56);
     float naturalRoughness=mix(.78,.99,sandRelief.g);
    `:`
     vec3 w=pow(abs(normalize(oceanNormal)),vec3(4.));w/=max(w.x+w.y+w.z,.001);
     vec3 p=oceanWorld;
     vec2 seed=vec2(stoneSeed,fract(stoneSeed*6.73));
     vec2 geology=p.xz+vec2(p.y*.51,-p.y*.42);
     vec3 broad=texture2D(uDetail,geology*.052+seed).rgb;
     vec3 grain=texture2D(uDetail,mat2(.82,-.57,.57,.82)*geology*.139-seed*.49).rgb;

     // Color, height and roughness share the warped projections and blend.
     vec3 bend=(broad-.5)*2.34+(grain-.5)*.81;
     vec3 q=p+bend;
     vec2 a=q.zy*.37+seed+vec2(.13,.37),b=q.xz*.37+seed+vec2(.72,.13),c=q.xy*.37+seed+vec2(.46,.62);
     mat2 turn=mat2(.57,-.82,.82,.57);
     vec2 d=turn*(p.zy-bend.xy*.83)*.221-seed+vec2(.59,.71);
     vec2 e=turn*(p.xz-bend.yz*.83)*.221-seed+vec2(.37,.12);
     vec2 f=turn*(p.xy-bend.zx*.83)*.221-seed+vec2(.14,.90);
     vec3 fineStone=texture2D(uRock,a).rgb*w.x+texture2D(uRock,b).rgb*w.y+texture2D(uRock,c).rgb*w.z;
     vec3 broadStone=texture2D(uRock,d).rgb*w.x+texture2D(uRock,e).rgb*w.y+texture2D(uRock,f).rgb*w.z;
     vec2 fineRelief=texture2D(uRockRelief,a).rg*w.x+texture2D(uRockRelief,b).rg*w.y+texture2D(uRockRelief,c).rg*w.z;
     vec2 broadRelief=texture2D(uRockRelief,d).rg*w.x+texture2D(uRockRelief,e).rg*w.y+texture2D(uRockRelief,f).rg*w.z;
     float blend=.25+.66*smoothstep(.34,.64,broad.b*.69+grain.r*.31);
     vec3 mineral=mix(broadStone,fineStone,blend);
     vec2 relief=mix(broadRelief,fineRelief,blend);

     float exposure=smoothstep(.32,.71,broad.g*.62+grain.b*.38);
     float biofilm=smoothstep(.47,.75,grain.g*.64+broad.r*.36+(relief.r-.5)*.18);
     float crust=smoothstep(.53,.79,broad.b*.64+grain.r*.36)*(1.-biofilm*.7);
     vec3 root=mix(vec3(.87,.91,.88),vec3(1.22,1.07,.91),exposure*(.79+stoneSeed*.21));
     vec3 film=mix(root,vec3(.59,.72,.54),biofilm*.62);
     film=mix(film,vec3(1.06,.84,.68),crust*.39);
     float surfHeight=relief.r*.053+(grain.g-.5)*.014;
     diffuseColor.rgb*=mineral*film+vec3(.027,.038,.039);
     float naturalRoughness=mix(.65,.96,relief.g)-biofilm*.08;
    `)
    .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=naturalRoughness;')
    .replace('sunlightFocus(footprint,depth,uOceanTime)*','sunlightFocus(footprint,depth,uOceanTime)*'+(sand?'1.58*':''))
    .replace('#include <normal_fragment_maps>','normal=perturbNormalArb(-vViewPosition,normal,vec2(dFdx(surfHeight),dFdy(surfHeight)),faceDirection);')
    .replace('#include <aomap_fragment>','#include <aomap_fragment>\nreflectedLight.indirectDiffuse*=ao;');
  };
  m.customProgramCacheKey=()=>sand?'scanned-reef-sand':'scanned-reef-stone-mixed';
 }
 private weatheredHull(material:TT.MeshStandardMaterial){
  const base=material.onBeforeCompile;
  material.onBeforeCompile=(s:Shader,r:TT.WebGLRenderer)=>{
   base(s,r);
   s.uniforms.uTimber=this.timber;
   s.uniforms.uTimberRelief=this.timberRelief;
   s.fragmentShader=s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uTimber,uTimberRelief;')
    .replace('#include <map_fragment>',`
     vec3 finishWeight=pow(abs(normalize(oceanNormal)),vec3(5.));
     finishWeight/=max(dot(finishWeight,vec3(1.)),.001);
     vec3 wp=oceanWorld;
     // The photographed grain runs along V, following the hull on its sides and deck.
     vec2 broadside=vec2(wp.y*.61+wp.x*.07,wp.z*.48+.27);
     vec2 deck=vec2(wp.x*.66+.26,wp.z*.48+.84);
     vec2 endgrain=vec2(wp.y*.61+.11,wp.x*.48+.48);
     vec3 photographed=texture2D(uTimber,broadside).rgb*finishWeight.x+
       texture2D(uTimber,deck).rgb*finishWeight.y+texture2D(uTimber,endgrain).rgb*finishWeight.z;
     vec2 timberData=texture2D(uTimberRelief,broadside).rg*finishWeight.x+
       texture2D(uTimberRelief,deck).rg*finishWeight.y+texture2D(uTimberRelief,endgrain).rg*finishWeight.z;
     vec3 scan=vec3(.30);
     #ifdef USE_MAP
      scan=texture2D(map,vMapUv).rgb;
     #endif
     float oldFinish=dot(scan,vec3(.211,.715,.074));
     float wetFilm=texture2D(uDetail,wp.xz*.31+wp.y*vec2(.17,.33)).z;
     float growth=smoothstep(.56,.77,wetFilm);
     vec3 woodWet=photographed*vec3(1.13,1.02,.92);
     woodWet=mix(woodWet,woodWet*vec3(.65,.86,.70),growth*.40);
     // Retain the large-scale paint and damage of the scan without carrying its soft close-up grain.
     vec3 finish=woodWet*(.80+.60*sqrt(oldFinish))+.14*scan+vec3(.035,.033,.024);
     diffuseColor.rgb*=finish;
     float hullHeight=(timberData.r-.5)*.024+wetFilm*.004;
     float hullRoughness=mix(.48,.94,timberData.g)-growth*.09;
    `)
    .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=hullRoughness;')
    .replace('#include <normal_fragment_maps>','normal=perturbNormalArb(-vViewPosition,normal,vec2(dFdx(hullHeight),dFdy(hullHeight)),faceDirection);');
  };
  material.customProgramCacheKey=()=>'hull-weathered-peeling-timber';
 }
 private anemoneMaterial(){
  const m=this.material(0xfff9f3,.60);
  m.vertexColors=true;
  m.bumpMap=this.generated.detail;
  m.defines={USE_UV:''};
  this.animateMaterial(m,anemoneMotion,null,'anemone-tissue');
  const base=m.onBeforeCompile;
  m.onBeforeCompile=(s:Shader,r:TT.WebGLRenderer)=>{
   base(s,r);
   s.fragmentShader=s.fragmentShader.replace('#include <color_fragment>',`
    #include <color_fragment>
    float fineTissue=texture2D(uDetail,vUv*vec2(3.7,5.8)).z;
    float rings=sin(vUv.y*84.+fineTissue*.9)*.5+.5;
    float skinHeight=(fineTissue*.72+rings*.28)*.0012;
    diffuseColor.rgb*=.86+.25*fineTissue+.07*rings;
   `)
    .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(.46,.72,fineTissue);')
    .replace('#include <normal_fragment_maps>','normal=perturbNormalArb(-vViewPosition,normal,vec2(dFdx(skinHeight),dFdy(skinHeight)),faceDirection);')
    .replace('outgoingLight=underwater',`
     float backlit=max(0.,dot(-normal,normalize(mat3(viewMatrix)*vec3(-.45,.86,-.25))));
     outgoingLight+=diffuseColor.rgb*(.11+.35*backlit);
     outgoingLight=underwater`);
  };
  return m;
 }
 private plantMaterial(grass:boolean){
  const m=this.material(0xffffff,.78);
  m.side=T.DoubleSide;
  m.bumpMap=this.generated.detail;
  m.defines={USE_UV:''};
  const base=m.onBeforeCompile;
  m.onBeforeCompile=(s:Shader,r:TT.WebGLRenderer)=>{
   base(s,r);this.bendShader(s);
   s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nattribute float plantPart,plantSide;varying float tissuePart,laminaSide;')
    .replace('#include <begin_vertex>','#include <begin_vertex>\ntissuePart=plantPart;laminaSide=plantSide;');
   s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying float tissuePart,laminaSide;')
    .replace('#include <map_fragment>',grass?`
     float v=abs(vUv.x*2.-1.);
     float longFiber=pow(.5+.5*cos(vUv.x*31.4+.16*sin(vUv.y*21.)),7.);
     float rib=pow(1.-v,4.);
     float tint=texture2D(uDetail,oceanWorld.xz*.63+vec2(oceanWorld.y*.48)).z;
     float fleck=texture2D(uDetail,vUv*vec2(2.1,9.4)+tissuePart*4.).r;
     float old=smoothstep(.64,1.,vUv.y)*smoothstep(.33,.79,tint+tissuePart*.75);
     vec3 leaf=mix(vec3(.038,.115,.022),vec3(.12,.227,.044),.60*vUv.y+.28*tint+tissuePart*.44);
     leaf=mix(leaf,vec3(.23,.29,.049),old*.55);
     float leafHeight=(rib*.56+longFiber*.18+fleck*.19)*.0023;
     diffuseColor.rgb*=leaf*(.78+.25*rib+.12*longFiber+.17*fleck)*(1.-.17*pow(v,5.));
    `:`
     vec3 photo=texture2D(uAtlas,(vec2(.012)+vUv*.476)*${kelpAtlasScale.toFixed(1)}).rgb;
     float radius=abs(vUv.x*2.-1.);
     float rib=pow(1.-radius,5.);
     float edge=smoothstep(.72,.99,radius);
     float flow=texture2D(uDetail,vec2(vUv.x*1.75,vUv.y*6.)+oceanWorld.xz*.058).z;
     float grain=texture2D(uDetail,vUv*vec2(16.,2.9)+vec2(flow*.055,.31)).r;
     float veins=pow(.5+.5*sin(vUv.x*77.+.67*sin(vUv.y*17.)+1.3*flow),9.);
     float scars=smoothstep(.58,.80,flow)*smoothstep(.40,.86,vUv.y);
     float outer=smoothstep(-.19,.67,laminaSide);
     float pigment=dot(photo,vec3(.36,.52,.12));
     vec3 face=mix(vec3(.063,.117,.026),vec3(.20,.278,.051),clamp(pigment*1.24+grain*.25,0.,1.));
     vec3 tissuePhoto=photo*vec3(.95,1.28,.60)+vec3(.048,.062,.020);
     face=mix(face,tissuePhoto,.66);
     face=mix(face,face*vec3(1.29,.84,.53),scars*.83);
     vec3 back=face*vec3(.71,.81,.62)+vec3(.026,.020,.010);
     vec3 lamina=mix(back,face,outer)+vec3(.034,.049,.010)*rib+vec3(.031,.049,.012)*edge;
     lamina*=.79+grain*.32+veins*.15+edge*.12;
     vec3 baseColor=tissuePart>1.5?vec3(.24,.28,.073):vec3(.091,.124,.036);
     diffuseColor.rgb*=mix(lamina,baseColor*(.66+flow*.65),step(.5,tissuePart));
     float leafHeight=(rib*.27+grain*.13+veins*.18+pigment*.44)*.0047;
    `)
    .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(.62,.84,smoothstep(.19,1.,vUv.y))-.07*max(0.,laminaSide);')
    .replace('#include <normal_fragment_maps>','normal=perturbNormalArb(-vViewPosition,normal,vec2(dFdx(leafHeight),dFdy(leafHeight)),faceDirection);')
    .replace('outgoingLight=underwater',`
     float through=clamp(dot(-normal,normalize(mat3(viewMatrix)*vec3(-.45,.86,-.25))),0.,1.);
     outgoingLight+=diffuseColor.rgb*vec3(.48,.62,.25)*(.10+.90*through)*max(0.,1.-tissuePart);
     outgoingLight=underwater`);
  };
  m.customProgramCacheKey=()=>grass?'seagrass-blades':'kelp-fronds';
  return m;
 }
 private bendShader(s:Shader){s.uniforms.uOceanTime=this.time;s.uniforms.uEye=this.eye;s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nuniform float uOceanTime;uniform vec3 uEye;attribute float plantHeight,plantFlex;').replace('#include <begin_vertex>','#include <begin_vertex>\n'+plantDeform);}
 private depthMaterial(code:string,plant:boolean){const d=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,side:T.DoubleSide});d.onBeforeCompile=(s:Shader)=>{s.uniforms.uOceanTime=this.time;if(plant)this.bendShader(s);else s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nuniform float uOceanTime;').replace('#include <begin_vertex>','#include <begin_vertex>\n'+code);};d.customProgramCacheKey=()=>plant?'garden-plant-depth':code;this.materials.push(d);return d;}
 private animateMaterial(m:TT.MeshStandardMaterial,code:string,mesh:TT.Mesh|null,key:string){const base=m.onBeforeCompile;m.onBeforeCompile=(s:Shader,r:TT.WebGLRenderer)=>{base(s,r);s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nuniform float uOceanTime;').replace('#include <begin_vertex>','#include <begin_vertex>\n'+code);};m.customProgramCacheKey=()=>key+'-v4';if(mesh)mesh.customDepthMaterial=this.depthMaterial(code,false);}
 private rootMeadow(g:TT.BufferGeometry, scale:number) {
  const p=g.attributes.position, heights=g.attributes.plantHeight;
  for(let i=0;i<p.count;i++)p.setY(i,sandFloor(p.getX(i),p.getZ(i))+heights.getX(i)*scale-.03);
 }
 private makeGarden(){
  const kelps=[kelpGeometry(19,7.4),kelpGeometry(83,8.7),kelpGeometry(551,6.3)];
  const lowKelps=[kelpGeometry(19,7.4,false),kelpGeometry(83,8.7,false),kelpGeometry(551,6.3,false)];
  const grass=meadowGeometry(),lowGrass=meadowGeometry(731,false);
  this.geometries.push(...kelps,...lowKelps,grass,lowGrass);
  const grooved=decodeAuditedGeometry(auditedModels.massive),groovedFar=decodeAuditedGeometry(auditedModels.massiveFar);
  const branching=decodeAuditedGeometry(auditedModels.branching),branchingFar=decodeAuditedGeometry(auditedModels.branchingFar);
  this.geometries.push(grooved,groovedFar,branching,branchingFar);
  this.coral=this.material(0xe1edcd,.82);
  this.branchingCoral=this.material(0xf4cfc8,.76);
  const models={
   kelp:{near:kelps,far:lowKelps,material:this.plantMaterial(false)},
   seagrass:{near:[grass],far:[lowGrass],material:this.plantMaterial(true)},
   grooved:{near:[grooved],far:[groovedFar],material:this.coral},
   branching:{near:[branching],far:[branchingFar],material:this.branchingCoral},
  };
  const plantDepth=this.depthMaterial('',true),pose=new T.Object3D();
  return new OceanTiles(this.underwaterScene,(tx,tz)=>{
   const group=new T.Group(),floor=new T.Mesh(bedTile(tx,tz),this.sand);
   floor.receiveShadow=true;group.add(floor);
   const owned:TT.BufferGeometry[]=[floor.geometry],instances:TT.InstancedMesh[]=[];
   const obstacles:typeof decorVolumes=[],lods:HabitatLod[]=[],releases:(()=>void)[]=[];
   const reef=makeOasisReef(tx,tz,this.cliff);
   if(reef){
    group.add(reef.mesh);
    this.floorCasters.add(reef.mesh);
    releases.push(()=>{this.floorCasters.delete(reef.mesh);reef.release();});
    for(const site of reef.attachments){
     const {mesh,release}=site.kind==='anemone'?this.anemones.mount(site,group):this.discoveries.mountShell(site,group);
     const id=catchCodes[site.kind]+':'+tx+':'+tz+':'+site.slot;
     mesh.userData.reefSpecimen=id;
     releases.push(this.registerReef(id,site.kind,mesh,site.normal));
     releases.push(release);
    }
   }
   const groups=new Map<HabitatKind,{matrix:TT.Matrix4;scale:number;variety:number;slot:number;obstacle?:typeof decorVolumes[number]}[]>();
   const plants=sectorPlants(tx,tz);
   for(const [index,{slot=index,kind,x,z,scale:plantScale,turn,variety}] of plants.entries()){
    const shallow=Math.hypot(x-shallowSite.x,z-shallowSite.z)<17;
    const scale=shallow?plantScale*(kind==='kelp'?.23:.68):plantScale;
    const y=sandFloor(x,z),coral=kind==='grooved'||kind==='branching';
    if(shallow&&Math.abs(x-shallowSite.x)<.72&&Math.abs(z-shallowSite.z)<4)continue;
    if(rockField(x,y+.6,z)<(kind==='kelp'?1.1:.64))continue;
    const hull=this.wreck.geometry.boundingBox!;
    if(x>hull.min.x-.18&&x<hull.max.x+.18&&z>hull.min.z-.18&&z<hull.max.z+.18)continue;
    pose.position.set(x,y-(coral?.10:.035),z);
    pose.scale.setScalar(scale);pose.rotation.y=turn;pose.updateMatrix();
    const matrix=pose.matrix.clone();
    const entries=groups.get(kind)||[];
    const shape=models[kind].near[0].boundingSphere!;
    const obstacle=coral?{center:shape.center.clone().applyMatrix4(matrix),radius:shape.radius*scale+.07}:undefined;
    entries.push({matrix,scale,variety,slot,obstacle});
    groups.set(kind,entries);
    if(obstacle)obstacles.push(obstacle);
   }
   for(const [kind,entries] of groups){
    const {near,far,material}=models[kind];
    const create=(sources:TT.BufferGeometry[])=>{
     if(kind==='grooved'||kind==='branching'){
      const mesh=new T.InstancedMesh(sources[0],material,entries.length);
      entries.forEach(({matrix},i)=>mesh.setMatrixAt(i,matrix));
      mesh.computeBoundingBox();mesh.computeBoundingSphere();instances.push(mesh);
      return {mesh,bounds:mesh.boundingBox!};
     }
     const pieces=entries.map(({matrix,scale,variety})=>{
      const g=sources[variety%sources.length].clone().applyMatrix4(matrix);
      if(kind==='seagrass')this.rootMeadow(g,scale);
      const height=g.attributes.plantHeight;
      for(let i=0;i<height.count;i++)height.setX(i,height.getX(i)*scale);
      return g;
     });
     const geometry=mergeGeometries(pieces)!;
     for(const g of pieces)g.dispose();
     geometry.computeBoundingBox();geometry.computeBoundingSphere();
     geometry.boundingSphere!.radius+=2;
     owned.push(geometry);
     return {mesh:new T.Mesh(geometry,material),bounds:geometry.boundingBox!};
    };
    const high=create(near),low=create(far);
    for(const {mesh} of [high,low]){
     mesh.name=kind;
     mesh.receiveShadow=mesh.castShadow=true;
     if(kind==='kelp'||kind==='seagrass')mesh.customDepthMaterial=plantDepth;
     group.add(mesh);
    }
    if(kind==='grooved'||kind==='branching'){
     entries.forEach(({matrix,slot,obstacle},index)=>{
      const center=obstacle!.center, radius=obstacle!.radius, hidden=new T.Matrix4().makeScale(0,0,0);
      releases.push(this.shallow.register('r:'+tx+':'+tz+':'+slot,'coral',[center.x,center.y,center.z],visible=>{
       obstacle!.radius=visible?radius:-2;
       for(const mesh of [high.mesh,low.mesh] as TT.InstancedMesh[]){
        mesh.setMatrixAt(index,visible?matrix:hidden);
        mesh.instanceMatrix.needsUpdate=true;
       }
      }));
     });
    }
    low.mesh.visible=false;
    const lod={near:high.mesh,far:low.mesh,bounds:high.bounds,grass:kind==='seagrass'};
    lods.push(lod);this.habitatLods.add(lod);
   }
   const benthicLife=this.life.bottomForTile(tx,tz,plants,(kind,slot,point,show)=>{
    // Sea cucumber habitat IDs already occupy slots 6–8.
    const catchSlot=kind==='cucumber'?slot+20:slot;
    const id=catchCodes[kind]+':'+tx+':'+tz+':'+catchSlot;
    releases.push(this.shallow.register(id,kind,point,show));
   });
   for(const benthic of benthicLife){
    benthic.geometry.computeBoundingBox();
    group.add(benthic);
    if(benthic instanceof T.InstancedMesh)instances.push(benthic as TT.InstancedMesh);
    else owned.push(benthic.geometry);
    this.floorCasters.add(benthic);
   }
   const releaseEels=this.discoveries.addSandBed(tx,tz,group);
   decorVolumes.push(...obstacles);
   return {group,release:()=>{
    releaseEels();
    for(const release of releases)release();
    for(const benthic of benthicLife)this.floorCasters.delete(benthic);
    for(const lod of lods)this.habitatLods.delete(lod);
    for(const mesh of instances)mesh.dispose();
    for(const g of owned)g.dispose();
    for(const obstacle of obstacles){
     const i=decorVolumes.indexOf(obstacle);
     if(i>=0)decorVolumes.splice(i,1);
    }
   }};
  });
 }
 private makePlankton(){
  const p:number[]=[],box:number[]=[];
  let seed=729;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  for(let i=0;i<1000;i++){p.push(random(),random(),random());box.push(i<820?30:8);}
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(p,3));
  geometry.setAttribute('oceanBox',new T.Float32BufferAttribute(box,1));
  const material=new T.ShaderMaterial({
   uniforms:{uTime:this.time,uEye:this.eye},
   vertexShader:`uniform float uTime;uniform vec3 uEye;attribute float oceanBox;varying float alpha;void main(){float W=oceanBox;vec3 q=position*W+vec3(.05,-.012,.023)*uTime;vec3 rel=(fract((q-uEye)/W+.5)-.5)*W;vec4 v=viewMatrix*vec4(uEye+rel,1.);gl_Position=projectionMatrix*v;gl_PointSize=clamp(16./max(.7,-v.z),.8,3.);float edge=max(abs(rel.x),max(abs(rel.y),abs(rel.z)))/W;alpha=.12*(1.-smoothstep(.36,.5,edge))*smoothstep(.4,1.6,-v.z)*(1.-smoothstep(15.,26.,-v.z));}`,
   fragmentShader:`varying float alpha;void main(){float d=length(gl_PointCoord-.5);if(d>.5)discard;gl_FragColor=vec4(.7,.9,.85,alpha*exp(-d*d*12.));}`,
   transparent:true,depthWrite:false,
  });
  this.geometries.push(geometry);this.materials.push(material);
  const mesh=new T.Points(geometry,material);mesh.frustumCulled=false;
  return mesh;
 }
 private readonly daylightTexture={value:null as TT.Texture|null};
 private makeSky(){
  const uniforms={uDaylight:this.daylightTexture,uWaterNoise:{value:this.generated.noise},uSurfaceDetail:{value:this.generated.detail},uOceanTime:this.time};
  const vertexShader='varying vec3 ray;void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
  const geometry=new T.SphereGeometry(185,32,20);
  const light=new T.ShaderMaterial({
   uniforms,vertexShader,side:T.BackSide,depthWrite:false,
   fragmentShader:`varying vec3 ray;${water}${surfaceWaves}${atmosphere}
   void main(){
    vec3 direction=normalize(ray);
    float dry=smoothstep(-.011,.012,lensWaterline(cameraPosition,direction,uOceanTime));
    vec3 color=waterLight(direction);
    if(dry>.001) color=mix(color,openSea(cameraPosition,direction),dry);
    gl_FragColor=vec4(color,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`,
  });
  this.sky=new T.Mesh(geometry,light);
  this.sky.frustumCulled=false;
  this.sky.renderOrder=-10;
  this.scene.add(this.sky);
  const wetLens=new T.ShaderMaterial({
   uniforms,vertexShader,side:T.BackSide,depthTest:false,depthWrite:false,transparent:true,
   fragmentShader:`varying vec3 ray;uniform float uOceanTime;${surfaceWaves}
   void main(){
    float h=lensWaterline(cameraPosition,normalize(ray),uOceanTime);
    float rim=exp(-abs(h+.004)*208.);
    float shadow=exp(-abs(h-.008)*130.);
    float alpha=rim*.31+shadow*.18;
    if(alpha<.01)discard;
    gl_FragColor=vec4(mix(vec3(.041,.16,.21),vec3(.66,.88,.91),rim),alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`,
  });
  this.meniscus=new T.Mesh(geometry,wetLens);
  this.meniscus.frustumCulled=false;
  this.meniscus.renderOrder=14;
  this.scene.add(this.meniscus);
  this.geometries.push(geometry);
  this.materials.push(light,wetLens);
 }
 private surface(){
  const geometry=new T.PlaneGeometry(2,2,64,64);
  geometry.rotateX(-Math.PI/2);
  const position=geometry.getAttribute('position');
  const stretch=(n:number)=>Math.sign(n)*Math.pow(Math.abs(n),2.85)*300;
  for(let i=0;i<position.count;i++)position.setXYZ(i,stretch(position.getX(i)),0,stretch(position.getZ(i)));
  geometry.computeBoundingSphere();
  const material=new T.ShaderMaterial({
   uniforms:{uOceanTime:this.time,uDaylight:this.daylightTexture,uSurfaceDetail:{value:this.generated.detail},uWaterNoise:{value:this.generated.noise}},
   vertexShader:`varying vec3 wp;uniform float uOceanTime;${surfaceWaves}
   void main(){
    wp=(modelMatrix*vec4(position,1.)).xyz;
    wp.y+=waveHeight(wp.xz,uOceanTime)*(1.-smoothstep(22.,65.,length(position.xz)));
    gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
   }`,
   fragmentShader:`varying vec3 wp;${water}${surfaceWaves}${atmosphere}
   void main(){
    vec3 V=normalize(wp-cameraPosition);
    float aperture=lensWaterline(cameraPosition,V,uOceanTime);
    if(aperture>.012)discard;
    vec2 p=wp.xz;
    vec2 speed=vec2(uOceanTime*.016,-uOceanTime*.011);
    vec3 longWave=texture2D(uSurfaceDetail,p*.058+speed).rgb;
    vec2 ripples=texture2D(uSurfaceDetail,p*.135-speed.yx+longWave.z*.21).rg-.5;
    vec2 slope=(longWave.rg-.5)*.27+ripples*.21-waveSlope(p,uOceanTime);
    vec3 N=normalize(vec3(slope.x,1.,slope.y));
    float incidence=clamp(dot(V,N),0.,1.);
    vec3 inward=normalize(vec3(V.x+slope.x*.36,max(.05,V.y*.73+.21),V.z+slope.y*.36));
    float cap=smoothstep(.48,.76,incidence);
    float wave=clamp(.81+dot(slope,vec2(.74,.66)),.55,1.13);
    vec3 reflected=vec3(.012,.088,.146);
    vec3 transmitted=mix(waterLight(inward),daylight(inward)*vec3(.27,.62,.74),.48)*wave;
    vec3 col=mix(reflected,transmitted,.27+.73*cap);
    float fade=exp(-length(wp-cameraPosition)*.013);
    float opacity=fade*(.63+.23*cap)*(1.-smoothstep(-.010,.012,aperture));
    gl_FragColor=vec4(col,opacity);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`,
   transparent:true,side:T.DoubleSide,depthWrite:false,
  });
  this.materials.push(material);this.geometries.push(geometry);
  this.waterSurface=new T.Mesh(geometry,material);
  this.waterSurface.position.y=shallowSite.waterline;
  this.scene.add(this.waterSurface);
 }
 private async load(materials:Record<'tm'|'fm'|'dolphinMat'|'conchMat'|'starMat'|'bottomMat'|'tangMat'|'butterflyMat'|'schoolMat'|'urchinMat'|'abaloneMat'|'eelMat'|'wreckMat'|'crabMaterial',TT.MeshStandardMaterial>){
  const load=(name:string,srgb=false)=>new Promise<TT.Texture>((resolve,reject)=>{
   new T.TextureLoader().load('./assets/textures/'+(textureAssets[name]??name),(texture:TT.Texture)=>{
    texture.colorSpace=srgb?T.SRGBColorSpace:T.NoColorSpace;
    texture.flipY=false;texture.wrapS=texture.wrapT=T.RepeatWrapping;
    texture.anisotropy=Math.min(4,this.gpu.capabilities.getMaxAnisotropy());
    this.textures.push(texture);resolve(texture);
   },undefined,reject);
  });
  const assign=async(material:TT.MeshStandardMaterial,color:string,normal?:string,strength=.6)=>{
   const [map,bump]=await Promise.all([load(color,true),normal?load(normal):null]);
   material.map=map;material.normalMap=bump;
   material.normalScale.set(strength,strength);material.needsUpdate=true;
  };
  const reefTexture=async(material:TT.MeshStandardMaterial,name:string,bump:number)=>{
   const map=await load(name,true);
   material.map=map;material.bumpMap=map;material.bumpScale=bump;material.needsUpdate=true;
  };
  await Promise.all([
   reefTexture(materials.wreckMat,'wreck-color.jpg',.0062),
   load('wreck-timber-color.jpg',true).then(t=>this.timber.value=t),
   load('wreck-timber-relief.jpg').then(t=>this.timberRelief.value=t),
   reefTexture(materials.urchinMat,'urchin-color.jpg',.0021),
   reefTexture(materials.abaloneMat,'abalone-color.jpg',.0013),
   assign(materials.eelMat,'eel-color.jpg','eel-normal.jpg',.32),
   assign(materials.tm,'turtle.jpg'),assign(materials.fm,'fish.jpg'),
   assign(materials.dolphinMat,'dolphin-color.jpg','dolphin-normal.jpg'),
   assign(materials.conchMat,'conch-color.jpg','conch-normal.jpg',.65),
   reefTexture(materials.bottomMat,'benthic-color.jpg',.0022),reefTexture(materials.starMat,'star-color.jpg',.0021),assign(materials.tangMat,'tang-color.png'),
   assign(materials.butterflyMat,'butterfly-color.png','butterfly-normal.jpg',.44),
   assign(materials.schoolMat,'herring-color.jpg'),reefTexture(this.coral,'massive-color.jpg',.0031),
   reefTexture(this.branchingCoral,'branching-color.jpg',.0017),
   load('wave-focus.webp').then(t=>{
    t.wrapS=t.wrapT=T.ClampToEdgeWrapping;t.generateMipmaps=false;
    t.minFilter=T.LinearFilter;t.anisotropy=1;this.caustic.value=t;
   }),
   load('daylight-sky.webp',true).then(t=>{t.wrapT=T.ClampToEdgeWrapping;this.daylightTexture.value=t;}),
   load('living-tissue-atlas.jpg',true).then(t=>this.atlas.value=t),
   load('reef-stone-color.jpg',true).then(t=>this.rockTexture.value=t),
   load('reef-stone-relief.jpg').then(t=>this.rockRelief.value=t),
   load('reef-sand-color.jpg',true).then(t=>this.sandTexture.value=t),
   load('reef-sand-relief.jpg').then(t=>this.sandRelief.value=t),
   assign(materials.crabMaterial,'crab-color.jpg'),
   load('gravel.jpg',true).then(t=>this.gravel.value=t),
  ]);
  this.gpu.compile(this.scene,this.camera);
 }
 private registerReef(id:string,kind:'coral'|'abalone'|'anemone'|'urchin',mesh:TT.Mesh,normal:TT.Vector3){
   const reach=kind==='coral'?.23:kind==='anemone'?.16:.10;
   const center=mesh.position.clone().addScaledVector(normal,reach);
   return this.shallow.register(id,kind,[center.x,center.y,center.z],visible=>{
    mesh.userData.harvested=!visible;
    mesh.visible=visible;
   });
 }
 advance(t:number,v:View){
  const [eyeX,,eyeZ]=v.pos;
  this.ocean.update(eyeX,eyeZ);
  this.shallow.beginFish();
  this.life.update(t,eyeX,eyeZ,v.yaw,this.quality,this.shallow);
  this.discoveries.update(t,v.pos,this.quality,this.shallow);
  this.jellies.update(t,v.pos[0],v.pos[1],v.pos[2],this.quality,this.shallow);
  this.anemones.update(v.pos,this.quality);
  const octopusSite=this.octopusOasis;
  const octopusPosition=this.octopus.group.position;
  const awayFromOctopus=Math.hypot(octopusPosition.x-eyeX,octopusPosition.z-eyeZ)>20;
  if(awayFromOctopus&&(!octopusSite||Math.hypot(octopusSite.x-eyeX,octopusSite.z-eyeZ)>29)){
   const next=nearestOasis(eyeX,eyeZ,site=>site.den&&Math.hypot(site.x-eyeX,site.z-eyeZ)<29);
   if(next?.x!==octopusSite?.x||next?.z!==octopusSite?.z){
    const refuge=next&&reefRefuge(next);
    if(!next||refuge){
     this.octopusOasis=next;
     this.octopus.setHome(refuge);
    }
   }
  }
  this.octopus.update(t,v.pos,this.quality);
  this.time.value=t;this.eye.value.set(...v.pos);
  const current=this.turtleOasis;
  const fromTurtle=current?Math.hypot(current.x-eyeX,current.z-eyeZ):Math.hypot(eyeX,eyeZ+8);
  if(fromTurtle>47){
   this.turtleOasis=nearestOasis(eyeX,eyeZ,site=>Math.hypot(site.x-eyeX,site.z-eyeZ)<47);
  }
  const turtleSite=this.turtleOasis;
  const cycle=turtleCycle(t),routeTime=turtleRouteTime(t,cycle)+(turtleSite?.turn??0)*5;
  const span=turtleSite?4.8:2;
  const x=(turtleSite?.x??0)+Math.sin(routeTime*.075)*span;
  const z=(turtleSite?.z??-8)+Math.sin(routeTime*.052)*7;
  const dx=span*.075*Math.cos(routeTime*.075),dz=.364*Math.cos(routeTime*.052);
  this.turtle.position.set(x,sandFloor(x,z)+4.1+.13*Math.sin(t*.3)+.06*Math.cos(cycle*Math.PI*2),z);
  const turtleYaw=Math.atan2(-dz,dx);
  const turtleClimb=steerAboveReef(this.turtle.position,turtleYaw,this.turtleRadius);
  this.turtle.rotation.set(.035*Math.sin(cycle*Math.PI*2),turtleYaw,turtleClimb);
  this.turtle.visible=swimmerBelowSurface(this.turtle.position.y,this.turtleRadius)
    &&this.turtle.position.distanceToSquared(this.eye.value)<38*38;
  if(this.turtle.visible&&this.turtle.position.distanceToSquared(this.eye.value)<43*43)this.strokeTurtle(cycle);
  for(let i=0;i<this.fish.length;i++){
   const f=this.fish[i],phase=i*1.73,tt=t*.17+phase;
   const zz=-1-Math.floor(i/3)*31+Math.sin(tt)*11,xx=centerAt(zz)+Math.sin(tt*.73+phase)*4.7;
   f.position.set(xx,sandFloor(xx,zz)+2.4+(i%3)*.65+Math.sin(t*.7+phase)*.2,zz);
   this.scratch.subVectors(f.position,this.eye.value);
   const d=this.scratch.length();
   if(d<2.05)f.position.addScaledVector(this.scratch,(2.05-d)/Math.max(d,.001));
   const yaw=Math.atan2(-Math.cos(tt)*2.21,Math.cos(tt*.73+phase)*.41);
   const radius=this.clownRadius*f.scale.x;
   f.position.y=Math.max(f.position.y,sandFloor(f.position.x,f.position.z)+radius+.05);
   const climb=steerAboveReef(f.position,yaw,radius);
   f.rotation.set(0,yaw,climb);
   const id='f'+(i+1);
   f.visible=this.shallow.fishAvailable(id)&&swimmerBelowSurface(f.position.y,radius);
   if(f.visible&&d<4)this.shallow.offerFish(id,f.position.x,f.position.y,f.position.z);
  }
 }
 aim(v:View) {
  this.camera.position.set(...v.pos);
  this.look.set(Math.sin(v.yaw)*Math.cos(v.pitch),Math.sin(v.pitch),-Math.cos(v.yaw)*Math.cos(v.pitch)).add(this.camera.position);
  this.camera.lookAt(this.look);
  this.camera.updateMatrixWorld();
 }
 render(v:View,t:number,scuba=true,aimed=false){
  if(scuba)this.exhalation.update(t,v,this.breathEffort);
  else if(this.exhalation.active)this.exhalation.reset();
  if(!aimed)this.aim(v);
  this.time.value=t;
  this.sky.position.copy(this.camera.position);
  this.meniscus.position.copy(this.camera.position);
  this.waterSurface.position.x=v.pos[0];
  this.waterSurface.position.z=v.pos[2];
  const fromWave=v.pos[1]-surfaceHeight(v.pos[0],v.pos[2],t);
  this.underwaterScene.visible=fromWave<.115;
  this.waterSurface.visible=this.underwaterScene.visible;
  this.meniscus.visible=Math.abs(fromWave)<.135;
  this.foam.visible=fromWave>-.075;
  this.eye.value.copy(this.camera.position);
  if(this.underwaterScene.visible){
   const habitatDetail=this.quality===0?7.5:11;
   for(const lod of this.habitatLods){
    const distance=lod.bounds.distanceToPoint(this.camera.position);
    lod.near.visible=distance<habitatDetail;
    lod.far.visible=distance>=habitatDetail&&distance<60;
    lod.far.castShadow=!lod.grass||distance<15;
   }
   for(const mesh of this.floorCasters){
    const bounds=mesh instanceof T.InstancedMesh?(mesh as TT.InstancedMesh).boundingBox:mesh.geometry.boundingBox;
    mesh.castShadow=bounds!.distanceToPoint(this.camera.position)<19;
   }
   for(const r of this.terrainGroup.children)if(r.userData.reef||r.userData.wreck)
    r.visible=(r.userData.bounds as TT.Box3).distanceToPoint(this.camera.position)<76;
   const wreckDistance=(this.wreck.userData.bounds as TT.Box3).distanceToPoint(this.camera.position);
   this.barnacleGrowth.visible=this.barnacleGrowth.userData.shells>0&&wreckDistance<17;
   this.barnacleGrowth.castShadow=wreckDistance<7;
   const x=v.pos[0]+Math.sin(v.yaw)*9,z=v.pos[2]-Math.cos(v.yaw)*9;
   this.center.set(x,Math.min(v.pos[1],sandFloor(x,z)+2),z);
   const size=36/this.sun.shadow.mapSize.x,lx=Math.round(this.center.dot(this.lightX)/size)*size,ly=Math.round(this.center.dot(this.lightY)/size)*size,lz=this.center.dot(this.lightDir);this.sun.target.position.copy(this.lightX).multiplyScalar(lx).addScaledVector(this.lightY,ly).addScaledVector(this.lightDir,lz);this.sun.position.copy(this.sun.target.position).addScaledVector(this.lightDir,60);this.gpu.shadowMap.needsUpdate=true;this.shadowUpdates++;
  }
  this.gpu.render(this.scene,this.camera);this.triangles=this.gpu.info.render.triangles;this.drawCalls=this.gpu.info.render.calls;
 }
 project(p:[number,number,number]):[number,number,number]{this.scratch.set(...p).sub(this.camera.position);const d=this.scratch.dot(this.camera.getWorldDirection(this.look));this.scratch.set(...p).project(this.camera);return [this.scratch.x,this.scratch.y,d];}
 resize(){const w=this.canvas.clientWidth||innerWidth,h=this.canvas.clientHeight||innerHeight,cap=this.quality===0?650000:1100000;this.gpu.setPixelRatio(Math.min(devicePixelRatio||1,this.quality===0?1:1.25,Math.sqrt(cap/(w*h))));this.gpu.setSize(w,h,false);this.bubbles.pixelHeight.value=this.gpu.getDrawingBufferSize(new T.Vector2()).y;this.camera.aspect=w/h;this.camera.updateProjectionMatrix();}
 setQuality(q:number){this.quality=Math.max(0,Math.min(2,q));this.gpu.shadowMap.enabled=true;this.plankton.geometry.setDrawRange(0,this.quality===0?450:1000);this.bubbles.mesh.geometry.setDrawRange(0,this.quality===0?72:108);const res=this.quality===0?1024:1536;if(this.sun.shadow.mapSize.x!==res){this.sun.shadow.map?.dispose();this.sun.shadow.map=null;this.sun.shadow.mapSize.set(res,res);}for(const m of this.materials)m.needsUpdate=true;this.resize();}
 dispose(){this.shallow.dispose();this.ocean.dispose();this.life.dispose();this.discoveries.dispose();this.jellies.dispose();this.anemones.dispose();for(const t of this.textures)t.dispose();for(const g of this.geometries)g.dispose();for(const m of this.materials)m.dispose();for(const o of this.terrainGroup.children)(o as TT.Mesh).geometry.dispose();this.sun.shadow.dispose();this.gpu.dispose();}

}
