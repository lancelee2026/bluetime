import { Geometry, createWorld, reefColonies, subjects } from './world';
import { acroporaArt,acroporaShadowArt } from './art/acropora';
import { brainArt,brainShadowArt } from './art/brain';
import { fishArt } from './art/fish';
import { turtleArt } from './art/turtle';
import { whaleArt } from './art/whale';
import { V3, perspective, view, multiply, model, clamp, mix, rng, project } from './math';

const vertex=`
precision highp float;
attribute vec3 aPosition,aNormal,aColor;attribute float aFlex;attribute vec2 aUv;
uniform mat4 uVP,uModel,uLightVP;uniform mediump float uTime,uKind;
varying mediump vec3 vWorld,vNormal,vColor;varying mediump vec2 vUv;varying mediump vec4 vShadow;
void main(){
 vec3 p=aPosition,n=aNormal;
 if(uKind==1.0){float a=uTime*.8+p.z*.4+p.y;p.x+=sin(a)*aFlex*.07;n.y-=n.x*cos(a)*aFlex*.07;n.z-=n.x*cos(a)*aFlex*.028;}
 if(uKind==2.0){float a=uTime*4.0+p.x*3.2,r=max(0.0,-p.x);p.z+=sin(a)*r*.23;n.x-=n.z*.23*(cos(a)*3.2*r-step(p.x,0.0)*sin(a));}
 if(uKind==3.0){float a=uTime*1.5+p.x,r=max(0.0,abs(p.z)-.7);p.y+=sin(a)*r*.24;n.x-=n.y*cos(a)*r*.24;n.z-=n.y*sin(a)*sign(p.z)*step(.7,abs(p.z))*.24;}
 if(uKind==5.0){float a=uTime*.83+p.x*.35,r=max(0.0,-p.x)/9.0;p.y+=sin(a)*pow(r,1.5)*.95;n.x-=n.y*.95*(cos(a)*.35*pow(r,1.5)-sin(a)*1.5*sqrt(r)/9.0);}
 if(uKind==6.0) p.y+=sin(p.x*.23+uTime*.52)*.16+sin(p.z*.28+uTime*.4)*.12;
 vec4 world=uModel*vec4(p,1.0);vWorld=world.xyz;vNormal=normalize(mat3(uModel)*n);vColor=aColor;vUv=aUv;vShadow=uLightVP*world;gl_Position=uVP*world;
}`;
const fragment=`
#ifdef NORMAL_MAP
#extension GL_OES_standard_derivatives : enable
#endif
precision mediump float;
uniform vec3 uEye,uTint;uniform float uTime,uKind,uDepth,uTextured,uNormalMapped,uShadowOn;uniform sampler2D uTexture,uGravel,uReef,uCaustic,uNormal,uGroundNormal,uShadowMap;
varying mediump vec3 vWorld,vNormal,vColor;varying mediump vec2 vUv;varying mediump vec4 vShadow;
vec3 perturb(vec3 N,vec2 uv,vec3 tex){
#ifdef NORMAL_MAP
 vec3 q0=dFdx(vWorld),q1=dFdy(vWorld);vec2 st0=dFdx(uv),st1=dFdy(uv);vec3 b1=cross(q1,N),b0=cross(N,q0),T=b1*st0.x+b0*st1.x,B=b1*st0.y+b0*st1.y;float inv=inversesqrt(max(dot(T,T),dot(B,B)));return normalize(mat3(T*inv,B*inv,N)*(tex*2.0-1.0));
#else
 return N;
#endif
}
float shadow(vec3 N){vec3 q=vShadow.xyz/vShadow.w*.5+.5;if(uShadowOn<.5||q.x<.002||q.x>.998||q.y<.002||q.y>.998||q.z<0.0||q.z>1.0)return 1.0;float lit=0.0,bias=.0015+.002*(1.0-max(N.y,0.0));for(int i=0;i<4;i++){vec2 off=vec2(mod(float(i),2.0),floor(float(i)/2.0))-.5;vec2 d=texture2D(uShadowMap,q.xy+off*.0018).rg;lit+=step(q.z-bias,d.x+d.y/255.0);}return .32+lit*.17;}
void main(){
 vec3 N=normalize(vNormal);if(!gl_FrontFacing)N=-N;vec3 geometric=N;
 vec3 albedo=vColor;float rough=.83,ao=vColor.r;
 if(uKind==0.0){vec2 uv=vWorld.xz*.27;vec3 gravel=texture2D(uGravel,uv).rgb,sand=mix(vec3(.72,.65,.49),gravel,.52);float bank=smoothstep(5.2,11.5,abs(vWorld.x));vec3 reef=texture2D(uReef,vWorld.xz*.39).rgb*vec3(.52,.64,.46);albedo=mix(sand,reef,bank*.8)*vColor;N=perturb(N,uv,texture2D(uGroundNormal,uv).rgb);float ripple=sin(vWorld.x*5.5+sin(vWorld.z*.19)*2.0);albedo*=.96+ripple*.035;}
 if(uKind==7.0){vec3 w=pow(abs(N),vec3(4.0));w/=max(w.x+w.y+w.z,.001);vec3 stone=texture2D(uReef,vWorld.yz*.35).rgb*w.x+texture2D(uReef,vWorld.xz*.35).rgb*w.y+texture2D(uReef,vWorld.xy*.35).rgb*w.z;albedo=stone*vec3(.83,.87,.74);}
 if(uKind==8.0){float polyp=sin(vWorld.x*99.0)*sin(vWorld.y*101.0)*sin(vWorld.z*97.0);vec3 pores=texture2D(uReef,vWorld.xz*1.4+vWorld.y*.3).rgb;albedo*=.78+pores*.38+polyp*.07;rough=.73;}
 if(uTextured>.5){albedo=texture2D(uTexture,vUv).rgb;ao=1.0;rough=uKind>=9.0?.91:.4;if(uKind==10.0)albedo*=uTint;}
 if(uNormalMapped>.5)N=perturb(N,vUv,texture2D(uNormal,vUv).rgb);
 vec3 L=normalize(vec3(-.42,.86,.29)),V=normalize(uEye-vWorld),H=normalize(L+V);float nl=max(0.0,dot(N,L)),nv=max(.05,dot(N,V)),nh=max(0.0,dot(N,H)),vh=max(0.0,dot(V,H));
 float visibility=shadow(geometric),deep=clamp(uDepth,0.0,1.0),localDepth=max(0.0,8.0-vWorld.y);
 vec3 sun=vec3(1.0,.96,.79)*exp(-localDepth*vec3(.025,.012,.008))*(1.65-deep*.35);
 vec3 hemi=mix(vec3(.055,.085,.09),vec3(.22,.34,.40),N.y*.5+.5);
 vec3 linear=pow(max(albedo,vec3(.001)),vec3(2.2));
 vec2 cuv=vWorld.xz*.075+vec2(uTime*.004,-uTime*.003);float caustic=texture2D(uCaustic,cuv).r*.35+texture2D(uCaustic,cuv*.73+vec2(uTime*.002,.37)).r*.19;
 float a=rough*rough,a2=a*a,d=nh*nh*(a2-1.0)+1.0,D=a2/(3.14159*d*d+.0001),k=(rough+1.0)*(rough+1.0)/8.0,G=nl/(nl*(1.0-k)+k)*nv/(nv*(1.0-k)+k);vec3 F=vec3(.035)+(1.0-.035)*pow(1.0-vh,5.0);
 vec3 base=linear*(hemi*mix(.75,1.0,ao)+sun*nl*visibility*(1.0+caustic*max(0.0,N.y)))+sun*F*D*G/max(.05,4.0*nv)*visibility;
 if(uKind==1.0)base+=linear*sun*max(0.0,dot(-N,L))*.27;
 if(uKind==6.0){float r=pow(max(0.0,sin(vWorld.x*.5+vWorld.z*.18+uTime*.7)*sin(vWorld.z*.45-uTime*.3)),9.0);base=mix(vec3(.10,.39,.43),vec3(.7,.91,.85),r*.75);}
 float dist=length(vWorld-uEye);float up=clamp(normalize(vWorld-uEye).y*.8+.48,0.0,1.0);vec3 low=mix(vec3(.005,.060,.105),vec3(.002,.022,.065),deep),high=mix(vec3(.027,.23,.30),vec3(.009,.14,.24),deep);vec3 water=mix(low,high,pow(up,1.4))+vec3(.7,.9,.75)*pow(max(0.0,dot(normalize(vWorld-uEye),L)),12.0)*.08*(1.0-deep*.5),transmission=exp(-dist*mix(vec3(.027,.017,.014),vec3(.038,.023,.017),deep));
 vec3 col=base*transmission+water*(1.0-transmission);if(uKind==10.0)col=mix(col,water,smoothstep(28.0,39.0,dist));col=col/(col+vec3(.85));col=pow(col,vec3(1.0/2.2));
 gl_FragColor=vec4(col,uKind==6.0?exp(-dist*.025)*.65:1.0);
}`;
const shadowFragment=`precision mediump float;void main(){vec2 e=fract(gl_FragCoord.z*vec2(1.0,255.0));e.x-=e.y/255.0;gl_FragColor=vec4(e,0.0,1.0);}`;
const bgVertex=`attribute vec2 aPosition;varying vec2 vUv;void main(){vUv=aPosition*.5+.5;gl_Position=vec4(aPosition,.999,1.0);}`;
const bgFragment=`precision mediump float;varying vec2 vUv;uniform float uTime,uDepth,uYaw,uPitch,uAspect;
void main(){vec2 uv=vUv;float deep=clamp(uDepth,0.0,1.0);vec2 p=(uv-.5)*1.229;vec3 F=vec3(sin(uYaw)*cos(uPitch),sin(uPitch),-cos(uYaw)*cos(uPitch)),R=vec3(cos(uYaw),0.0,sin(uYaw)),U=vec3(-sin(uYaw)*sin(uPitch),cos(uPitch),cos(uYaw)*sin(uPitch)),ray=normalize(F+R*p.x*uAspect+U*p.y);float up=clamp(ray.y*.8+.48,0.0,1.0);
 vec3 low=mix(vec3(.005,.060,.105),vec3(.002,.022,.065),deep),high=mix(vec3(.027,.23,.30),vec3(.009,.14,.24),deep);vec3 col=mix(low,high,pow(up,1.4));col+=vec3(.7,.9,.75)*pow(max(0.0,dot(ray,normalize(vec3(-.42,.86,.29)))),12.0)*.08*(1.0-deep*.5);
 col=col/(col+vec3(.85));col=pow(col,vec3(1.0/2.2));float vignette=1.0-.10*dot((uv-.5)*vec2(1.0,.7),(uv-.5)*vec2(1.0,.7));gl_FragColor=vec4(col*vignette,1.0);
}`;
const pointVertex=`precision highp float;attribute vec3 aPosition;uniform mat4 uVP;uniform vec3 uEye;uniform float uTime,uDpr;varying mediump float vAlpha;
void main(){vec3 p=aPosition;p.z=mod(p.z-uEye.z+45.0,90.0)+uEye.z-45.0;p.y=mod(p.y+uTime*.06+13.0,22.0)-13.0;
 vec4 clip=uVP*vec4(p,1.0);gl_Position=clip;gl_PointSize=clamp(20.0/max(clip.w,1.0),1.0,3.0)*uDpr;vAlpha=.17*clamp(1.0-clip.w/60.0,0.0,1.0);}`;
const pointFragment=`precision mediump float;varying mediump float vAlpha;void main(){float d=length(gl_PointCoord-.5);if(d>.5)discard;gl_FragColor=vec4(.73,.9,.79,vAlpha*(1.0-d*2.0));}`;

interface Mesh {buffer: WebGLBuffer;count: number;kind: number;index?: WebGLBuffer;texture?: WebGLTexture;normal?:WebGLTexture;center?:V3;radius?:number;centerZ?:number;}
export interface Camera {pos: V3;yaw: number;pitch: number;}
export interface Renderer {
 canvas: HTMLCanvasElement;mode: 'webgl';quality: number;drawCalls: number;triangles: number;shadowDrawCalls?:number;shadowTriangles?:number;ready?: Promise<void>;
 render(camera: Camera,time: number,whale: boolean): void;resize(): void;setQuality(q: number): void;
 project(p: V3): V3;dispose(): void;
}
export function animalPositions(t: number,whale: boolean) {
 subjects[0].position[0]=Math.sin(t*.14)*3;
 subjects[1].position[0]=-2+Math.sin(t*.08)*3;subjects[1].position[1]=-3.7+Math.sin(t*.19)*.25;subjects[1].position[2]=-79+Math.cos(t*.08)*2;
 if(whale){subjects[2].position[0]=Math.sin(t*.045)*13;subjects[2].position[1]=1+Math.sin(t*.12)*.5;subjects[2].position[2]=-141+Math.cos(t*.045)*5;}
}
export class OceanRenderer implements Renderer {
 mode='webgl' as const;quality=1;drawCalls=0;triangles=0;shadowDrawCalls=0;shadowTriangles=0;private gl: WebGLRenderingContext;
 private shadowProgram: WebGLProgram;private shadowFrame:WebGLFramebuffer|null=null;private shadowTexture:WebGLTexture|null=null;private shadowDepth:WebGLRenderbuffer|null=null;private shadowAt=-1;private lightVP=new Float32Array(16);private program: WebGLProgram;private bg: WebGLProgram;private dots: WebGLProgram;
 ready: Promise<void>;private textures: WebGLTexture[]=[];
 private acroporaShadow:Mesh;private brainShadow:Mesh;private colonies=reefColonies();private acropora:Mesh;private brain:Mesh;private meshes: Mesh[]=[];private fish: Mesh;private turtle: Mesh;private whale: Mesh;
 private bgBuffer: WebGLBuffer;private pointBuffer: WebGLBuffer;
 private projection=new Float32Array(16);private viewMatrix=new Float32Array(16);private vp=new Float32Array(16);private modelMatrix=new Float32Array(16);
 private glLocations=new Map<WebGLProgram,Record<string,WebGLUniformLocation|null>>();
 private attrLocations=new Map<WebGLProgram,Record<string,number>>();
 private position: V3=[0,0,0];
 constructor(public canvas: HTMLCanvasElement) {
  const gl=canvas.getContext('webgl',{alpha:false,antialias:false,depth:true,stencil:false,preserveDrawingBuffer:false,powerPreference:'low-power'});
  if(!gl)throw Error('WebGL unavailable');this.gl=gl;
  this.program=this.create(vertex,(gl.getExtension('OES_standard_derivatives')?'#define NORMAL_MAP\n':'')+fragment);this.shadowProgram=this.create(vertex,shadowFragment);this.initShadow();this.bg=this.create(bgVertex,bgFragment);this.dots=this.create(pointVertex,pointFragment);
  const world=createWorld();this.meshes=[...this.uploadChunks(world.sand,0),...this.uploadChunks(world.rocks,7),...this.uploadChunks(world.scans,9),...this.uploadChunks(world.coral,8),...this.uploadChunks(world.plants,1),this.upload(world.surface,6)];
  this.acropora=this.uploadArt(acroporaArt,10);this.brain=this.uploadArt(brainArt,10);this.acroporaShadow=this.uploadArt(acroporaShadowArt,10);this.brainShadow=this.uploadArt(brainShadowArt,10);this.fish=this.uploadArt(fishArt,2);this.turtle=this.uploadArt(turtleArt,3);this.whale=this.uploadArt(whaleArt,5);
  this.ready=this.loadTextures();
  this.bgBuffer=gl.createBuffer()!;gl.bindBuffer(gl.ARRAY_BUFFER,this.bgBuffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
  const random=rng(91),points=[];for(let i=0;i<240;i++)points.push((random()-.5)*65,(random()-.5)*22,(random()-.5)*90);
  this.pointBuffer=gl.createBuffer()!;gl.bindBuffer(gl.ARRAY_BUFFER,this.pointBuffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(points),gl.STATIC_DRAW);
  gl.disable(gl.CULL_FACE);this.resize();
 }
 private create(v: string,f: string) {
  const gl=this.gl,program=gl.createProgram()!;
  for(const [type,source] of [[gl.VERTEX_SHADER,v],[gl.FRAGMENT_SHADER,f]] as [number,string][]){const s=gl.createShader(type)!;gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s)||'Shader compile');gl.attachShader(program,s);gl.deleteShader(s);}
  gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program)||'Shader link');
  const uniforms: Record<string,WebGLUniformLocation|null>={},attrs: Record<string,number>={};
  for(const name of ['uVP','uModel','uTime','uKind','uEye','uDepth','uYaw','uPitch','uAspect','uDpr','uTextured','uTexture','uGravel','uReef','uCaustic','uNormal','uGroundNormal','uShadowMap','uNormalMapped','uLightVP','uShadowOn','uTint'])uniforms[name]=gl.getUniformLocation(program,name);
  for(const name of ['aPosition','aNormal','aColor','aFlex','aUv'])attrs[name]=gl.getAttribLocation(program,name);
  this.glLocations.set(program,uniforms);this.attrLocations.set(program,attrs);return program;
 }
 private upload(g: Geometry,kind: number): Mesh {const gl=this.gl,b=gl.createBuffer()!;gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(g.data),gl.STATIC_DRAW);let min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];for(let i=0;i<g.data.length;i+=12)for(let j=0;j<3;j++){min[j]=Math.min(min[j],g.data[i+j]);max[j]=Math.max(max[j],g.data[i+j]);}const center:V3=[(min[0]+max[0])/2,(min[1]+max[1])/2,(min[2]+max[2])/2],radius=Math.hypot(max[0]-min[0],max[1]-min[1],max[2]-min[2])/2;return {buffer:b,count:g.data.length/12,kind,center,radius};}
 private uploadChunks(g:Geometry,kind:number):Mesh[]{const bins=new Map<number,Geometry>();for(let i=0;i<g.data.length;i+=36){const z=(g.data[i+2]+g.data[i+14]+g.data[i+26])/3,key=Math.floor(z/25);if(!bins.has(key))bins.set(key,new Geometry());const target=bins.get(key)!;for(let j=0;j<36;j++)target.data.push(g.data[i+j]);}return Array.from(bins.entries()).map(([key,geo])=>{const m=this.upload(geo,kind);m.centerZ=key*25+12.5;return m;});}
 private uploadArt(art: {vertices:number[];indices:number[]},kind:number): Mesh {const g=new Geometry();for(let i=0;i<art.vertices.length;i+=8){g.data.push(...art.vertices.slice(i,i+6),1,1,1,0,art.vertices[i+6],art.vertices[i+7]);}const mesh=this.upload(g,kind),gl=this.gl;mesh.index=gl.createBuffer()!;gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,mesh.index);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(art.indices),gl.STATIC_DRAW);mesh.count=art.indices.length;return mesh;}
 private async loadTextures(){const gl=this.gl,u=this.glLocations.get(this.program)!;gl.useProgram(this.program);for(const [name,unit] of [['uTexture',0],['uGravel',1],['uReef',2],['uCaustic',3],['uNormal',4],['uGroundNormal',5],['uShadowMap',6]] as [string,number][])gl.uniform1i(u[name],unit);
  const load=(name:string,unit:number)=>new Promise<WebGLTexture>((resolve,reject)=>{const texture=gl.createTexture()!;this.textures.push(texture);const image=new Image();image.onload=()=>{gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,texture);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,image);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.REPEAT);gl.generateMipmap(gl.TEXTURE_2D);const ext=gl.getExtension('EXT_texture_filter_anisotropic');if(ext)gl.texParameterf(gl.TEXTURE_2D,ext.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(4,gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));resolve(texture);};image.onerror=()=>reject(Error('纹理未载入：'+name));image.src='./assets/textures/'+name;});
  const loaded=await Promise.all([load('gravel.jpg',1),load('reef-limestone.jpg',2),load('caustics.png',3),load('fish.jpg',0),load('turtle.jpg',0),load('whale.jpg',0),load('reef-scan.jpg',0),load('reef-scan-normal.jpg',4),load('gravel-normal.jpg',5),load('acropora.jpg',0),load('acropora-normal.jpg',4),load('brain.jpg',0),load('brain-normal.jpg',4)]);this.fish.texture=loaded[3];this.turtle.texture=loaded[4];this.whale.texture=loaded[5];for(const mesh of this.meshes)if(mesh.kind===9){mesh.texture=loaded[6];mesh.normal=loaded[7];}this.acropora.texture=loaded[9];this.acropora.normal=loaded[10];this.brain.texture=loaded[11];this.brain.normal=loaded[12];
 }
 private initShadow(){const gl=this.gl;this.shadowFrame=gl.createFramebuffer();this.shadowTexture=gl.createTexture();this.shadowDepth=gl.createRenderbuffer();gl.bindTexture(gl.TEXTURE_2D,this.shadowTexture);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1024,1024,0,gl.RGBA,gl.UNSIGNED_BYTE,null);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.bindRenderbuffer(gl.RENDERBUFFER,this.shadowDepth);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,1024,1024);gl.bindFramebuffer(gl.FRAMEBUFFER,this.shadowFrame);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,this.shadowTexture,0);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,this.shadowDepth);if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE){gl.deleteFramebuffer(this.shadowFrame);this.shadowFrame=null;}gl.bindFramebuffer(gl.FRAMEBUFFER,null);}
 private animals(camera:Camera,time:number,whale:boolean,program=this.program){
  if(camera.pos[2]>-55)for(let i=0;i<3;i++){const t=i*2.399963;this.draw(this.fish,[subjects[0].position[0]+Math.sin(t+time*.17)*4.6,-.8+Math.cos(t*.73+time*.13)*1.8,-17+Math.cos(t+time*.17)*3.6],t+time*.17+Math.PI*.5,.55+(i%4)*.15,program);}
  if(Math.abs(camera.pos[2]+79)<40)this.draw(this.turtle,subjects[1].position,Math.atan2(2*Math.sin(time*.08),3*Math.cos(time*.08)),1,program);
  if(whale)this.draw(this.whale,subjects[2].position,Math.atan2(5*Math.sin(time*.045),13*Math.cos(time*.045)),1,program);
 }
 private visible(p:V3,r:number,m=this.vp){for(let axis=0;axis<3;axis++)for(const sign of [-1,1]){const x=m[3]+sign*m[axis],y=m[7]+sign*m[4+axis],z=m[11]+sign*m[8+axis],d=m[15]+sign*m[12+axis];if(x*p[0]+y*p[1]+z*p[2]+d < -r*Math.hypot(x,y,z))return false;}return true;}
 private drawColonies(camera:Camera,program=this.program){for(const c of this.colonies){if(Math.hypot(c.pos[0]-camera.pos[0],c.pos[1]-camera.pos[1],c.pos[2]-camera.pos[2])>41||!this.visible([c.pos[0],c.pos[1]+c.scale,c.pos[2]],c.scale*2.1,program===this.program?this.vp:this.lightVP))continue;this.draw(program===this.shadowProgram?(c.kind==='brain'?this.brainShadow:this.acroporaShadow):(c.kind==='brain'?this.brain:this.acropora),c.pos,c.yaw,c.scale,program,c.color);}}
 private renderShadow(camera:Camera,time:number,whale:boolean){
  if(!this.shadowFrame||this.quality===0||Math.floor(time*10)===this.shadowAt)return;this.shadowAt=Math.floor(time*10);const gl=this.gl,L=[-.42,.86,.29],l=Math.hypot(...L),center:V3=[camera.pos[0],camera.pos[1]-2,camera.pos[2]-17],eye:V3=[center[0]+L[0]/l*55,center[1]+L[1]/l*55,center[2]+L[2]/l*55],v=new Float32Array(16),p=new Float32Array(16);view(v,eye,Math.atan2(-L[0],L[2]),Math.asin(-L[1]/l));p[0]=p[5]=1/37;p[10]=-2/119.9;p[14]=-120.1/119.9;p[15]=1;multiply(this.lightVP,p,v);
  gl.activeTexture(gl.TEXTURE6);gl.bindTexture(gl.TEXTURE_2D,null);gl.bindFramebuffer(gl.FRAMEBUFFER,this.shadowFrame);gl.viewport(0,0,1024,1024);gl.clearColor(1,1,1,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.enable(gl.DEPTH_TEST);gl.disable(gl.BLEND);gl.useProgram(this.shadowProgram);const u=this.glLocations.get(this.shadowProgram)!;gl.uniformMatrix4fv(u.uVP,false,this.lightVP);gl.uniform1f(u.uTime,time);
  for(const mesh of this.meshes)if(mesh.kind!==6&&mesh.kind!==1&&(mesh.centerZ===undefined||Math.abs(mesh.centerZ-center[2])<45))this.draw(mesh,[0,0,0],0,1,this.shadowProgram);this.drawColonies(camera,this.shadowProgram);this.animals(camera,time,whale,this.shadowProgram);this.shadowDrawCalls=this.drawCalls;this.shadowTriangles=this.triangles;gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,this.canvas.width,this.canvas.height);
 }
 resize() {const w=this.canvas.clientWidth||innerWidth,h=this.canvas.clientHeight||innerHeight,dpr=Math.min(devicePixelRatio||1,[1,1.25,1.5][this.quality]);let k=dpr;const cap=[650000,1000000,1500000][this.quality];if(w*h*k*k>cap)k=Math.sqrt(cap/(w*h));this.canvas.width=Math.round(w*k);this.canvas.height=Math.round(h*k);this.gl.viewport(0,0,this.canvas.width,this.canvas.height);perspective(this.projection,Math.PI/2.85,w/h);}
 setQuality(q: number) {this.quality=clamp(q,0,2);this.shadowAt=-1;if(this.quality===0){this.shadowDrawCalls=0;this.shadowTriangles=0;}this.resize();}
 project(p: V3) {return project(p,this.vp);}
 private draw(mesh: Mesh,p: V3=[0,0,0],yaw=0,scale=1,program=this.program,tint:V3=[1,1,1]) {
  const gl=this.gl,loc=this.glLocations.get(program)!,attrs=this.attrLocations.get(program)!;
  if(mesh.kind===0||mesh.kind===7||mesh.kind===9||mesh.kind===10)gl.enable(gl.CULL_FACE);else gl.disable(gl.CULL_FACE);gl.bindBuffer(gl.ARRAY_BUFFER,mesh.buffer);
  for(const [name,size,offset] of [['aPosition',3,0],['aNormal',3,12],['aColor',3,24],['aFlex',1,36],['aUv',2,40]] as [string,number,number][]){const a=attrs[name];if(a>=0){gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,size,gl.FLOAT,false,48,offset);}}
  gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,mesh.texture||this.textures[0]);gl.uniform1f(loc.uTextured,mesh.texture?1:0);gl.uniform1f(loc.uNormalMapped,mesh.normal?1:0);gl.uniform3fv(loc.uTint,tint);if(mesh.normal){gl.activeTexture(gl.TEXTURE4);gl.bindTexture(gl.TEXTURE_2D,mesh.normal);}
  model(this.modelMatrix,p,yaw,scale);gl.uniformMatrix4fv(loc.uModel,false,this.modelMatrix);gl.uniform1f(loc.uKind,mesh.kind);if(mesh.index){gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,mesh.index);gl.drawElements(gl.TRIANGLES,mesh.count,gl.UNSIGNED_SHORT,0);}else gl.drawArrays(gl.TRIANGLES,0,mesh.count);this.drawCalls++;this.triangles+=mesh.count/3;
 }
 render(camera: Camera,time: number,whale: boolean) {
  const gl=this.gl;this.position=camera.pos;view(this.viewMatrix,camera.pos,camera.yaw,camera.pitch);multiply(this.vp,this.projection,this.viewMatrix);this.drawCalls=0;this.triangles=0;
  this.renderShadow(camera,time,whale);this.drawCalls=0;this.triangles=0;const depth=clamp(-camera.pos[2]/180,0,1);gl.clearColor(0,0,0,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.disable(gl.DEPTH_TEST);gl.disable(gl.BLEND);
  gl.useProgram(this.bg);const b=this.glLocations.get(this.bg)!,a=this.attrLocations.get(this.bg)!;gl.bindBuffer(gl.ARRAY_BUFFER,this.bgBuffer);
  for(let i=0;i<5;i++)gl.disableVertexAttribArray(i);gl.enableVertexAttribArray(a.aPosition);gl.vertexAttribPointer(a.aPosition,2,gl.FLOAT,false,0,0);
  gl.uniform1f(b.uTime,time);gl.uniform1f(b.uDepth,depth);gl.uniform1f(b.uYaw,camera.yaw);gl.uniform1f(b.uPitch,camera.pitch);gl.uniform1f(b.uAspect,this.canvas.width/this.canvas.height);gl.drawArrays(gl.TRIANGLES,0,3);this.drawCalls++;
  gl.enable(gl.DEPTH_TEST);gl.useProgram(this.program);const u=this.glLocations.get(this.program)!;gl.uniformMatrix4fv(u.uVP,false,this.vp);gl.uniform3fv(u.uEye,camera.pos);gl.uniform1f(u.uTime,time);gl.uniform1f(u.uDepth,depth);gl.uniformMatrix4fv(u.uLightVP,false,this.lightVP);gl.uniform1f(u.uShadowOn,this.shadowFrame&&this.quality>0?1:0);gl.activeTexture(gl.TEXTURE6);gl.bindTexture(gl.TEXTURE_2D,this.shadowTexture);
  for(let i=0;i<this.meshes.length-1;i++){const mesh=this.meshes[i];if(mesh.centerZ!==undefined&&Math.abs(mesh.centerZ-camera.pos[2])>85)continue;if(mesh.center&&!this.visible(mesh.center,mesh.radius!))continue;this.draw(mesh);}
  this.drawColonies(camera);this.animals(camera,time,whale);
  gl.useProgram(this.dots);const d=this.glLocations.get(this.dots)!,da=this.attrLocations.get(this.dots)!;
  for(let i=0;i<5;i++)gl.disableVertexAttribArray(i);gl.bindBuffer(gl.ARRAY_BUFFER,this.pointBuffer);gl.enableVertexAttribArray(da.aPosition);gl.vertexAttribPointer(da.aPosition,3,gl.FLOAT,false,0,0);
  gl.uniformMatrix4fv(d.uVP,false,this.vp);gl.uniform3fv(d.uEye,camera.pos);gl.uniform1f(d.uTime,time);gl.uniform1f(d.uDpr,this.canvas.width/(this.canvas.clientWidth||1));
  gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);gl.drawArrays(gl.POINTS,0,this.quality===0?75:180);this.drawCalls++;
  gl.useProgram(this.program);this.draw(this.meshes[this.meshes.length-1]);gl.depthMask(true);gl.disable(gl.BLEND);
 }
 dispose(){const gl=this.gl;for(const mesh of [...this.meshes,this.fish,this.turtle,this.whale,this.acropora,this.brain,this.acroporaShadow,this.brainShadow]){gl.deleteBuffer(mesh.buffer);if(mesh.index)gl.deleteBuffer(mesh.index);}for(const t of this.textures)gl.deleteTexture(t);gl.deleteBuffer(this.bgBuffer);gl.deleteBuffer(this.pointBuffer);gl.deleteFramebuffer(this.shadowFrame);gl.deleteRenderbuffer(this.shadowDepth);gl.deleteTexture(this.shadowTexture);for(const p of [this.program,this.shadowProgram,this.bg,this.dots])gl.deleteProgram(p);}
}

