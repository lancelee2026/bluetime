import * as T from 'three';
import type * as TT from '../../node_modules/@types/three/index';
import {floorAt, rockSpecs, type ReefAttachment} from './landscape';

const tau=2*Math.PI;
const discRadius=.174;
const up=new T.Vector3(0,1,0);
const palettes=[
  {foot:0x773d32,disc:0x895648,stalk:0x975e4f,bubble:0xcc7968,band:0xe2aa8e,tip:0xc86e66},
  {foot:0x4a5136,disc:0x65724d,stalk:0x85925d,bubble:0xa1ae69,band:0xc2bd89,tip:0xa16f82},
];
const sites=[
  {rock:0,face:[1,.49,.67],scale:1.02,variant:0},
  {rock:2,face:[1,.63,.23],scale:.86,variant:1},
  {rock:4,face:[-.33,.62,.85],scale:1.12,variant:0},
  {rock:6,face:[-1,.55,.31],scale:.91,variant:1},
  {rock:8,face:[-1,.51,-.36],scale:.82,variant:1},
  {rock:10,face:[-.79,.53,.36],scale:1.06,variant:0},
  {rock:11,face:[.73,.68,.43],scale:.77,variant:0},
  {rock:12,face:[-.81,.57,.33],scale:.74,variant:1},
  {rock:1,face:[-.73,.68,.39],scale:.88,variant:1},
  {rock:3,face:[-.77,.63,-.38],scale:.93,variant:0},
  {rock:5,face:[.86,.61,-.36],scale:.83,variant:1},
  {rock:7,face:[.92,.53,.18],scale:.99,variant:0},
] as const;

type Skin={positions:number[];uv:number[];colors:number[];faces:number[];seams:[number,number][]};
function skin():Skin {return {positions:[],uv:[],colors:[],faces:[],seams:[]};}

function vertex(s:Skin,p:TT.Vector3,u:number,v:number,color:TT.Color){
  s.positions.push(p.x,p.y,p.z);
  s.uv.push(u,v);
  s.colors.push(color.r,color.g,color.b);
}

function randomSequence(seed:number){
  return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
}

function rim(angle:number){return 1+.067*Math.sin(angle*6)+.029*Math.cos(angle*11+.6);}

function discHeight(radius:number,angle:number){
  return .075+.040*(1-radius**1.4)+.015*radius**3*Math.sin(angle*6+.52)
    +.006*Math.sin(angle*19+2.5*radius)*radius;
}

function discProfile(s:Skin,colors:typeof palettes[number],detail:boolean){
  const segments=detail?64:34;
  const base=s.positions.length/3;
  // Narrow pedal column expands into the folded rim of the oral disc.
  const profile=[
    [.12,-.028],[.25,.005],[.34,.037],[.49,.062],[.74,.074],[.94,.099],[1,.091],
    [.89,.095],[.72,.101],[.52,.110],[.32,.116],[.14,.113],[.070,.103],[.001,.101],
  ];
  const p=new T.Vector3(),shade=new T.Color();
  for(const [row,[r,y]] of profile.entries())for(let k=0;k<=segments;k++){
    const u=k/segments,a=u*tau;
    const depth=y+.009*Math.sin(a*6+.37)*r*r+.005*Math.sin(a*12+row*.38)*r;
    const width=r*discRadius*rim(a);
    p.set(width*Math.cos(a),depth,width*Math.sin(a)*.94);
    const folds=.5+.5*Math.sin(a*23+r*10+.73*Math.sin(a*7)+.44*Math.sin(a*13+r*9));
    const central=row>10?.75:.95;
    shade.setHex(row<5?colors.foot:colors.disc).multiplyScalar(central*(.80+.33*folds));
    vertex(s,p,u,row/(profile.length-1),shade);
    if(k===0)s.seams.push([base+row*(segments+1),base+row*(segments+1)+segments]);
    if(row+1===profile.length||k===segments)continue;
    const first=base+row*(segments+1)+k, next=first+segments+1;
    s.faces.push(first,next,first+1,first+1,next,next+1);
  }
}

function tentacles(s:Skin,colors:typeof palettes[number],seed:number,detail:boolean){
  const rand=randomSequence(seed);
  const rngRings=[{count:8,radius:.31},{count:14,radius:.48},{count:19,radius:.64},{count:23,radius:.80},{count:25,radius:.94}];
  const rows=detail?20:10,sides=detail?11:7;
  const shade=new T.Color(),body=new T.Color(colors.stalk),bulb=new T.Color(colors.bubble);
  const band=new T.Color(colors.band),tip=new T.Color(colors.tip);
  const tangent=new T.Vector3(),side=new T.Vector3(),cross=new T.Vector3(),point=new T.Vector3();
  for(const [ring,{count,radius}] of rngRings.entries())for(let i=0;i<count;i++){
    const a=(i+.32*rand()+ring*.47)*tau/count;
    const cos=Math.cos(a),sin=Math.sin(a);
    const rootRadius=(radius+(rand()-.5)*.095)*discRadius*rim(a);
    const rootHeight=discHeight(radius,a)-.020;
    const reach=(.025+.086*rand())*(.44+.76*radius);
    const length=(.052+.086*rand())*(1.08-radius*.23);
    const curl=(rand()-.5)*.15;
    const bulbCenter=.79+rand()*.085,bulbWidth=.122+rand()*.038;
    const slender=.0047+.0054*rand();
    const swollen=(.005+.0095*rand())*(i%8===0?.42:1);
    const pigment=.86+.26*rand(),wave=rand()*tau;
    const base=s.positions.length/3;
    const radial=new T.Vector3(cos,0,sin);
    const path=(t:number)=>new T.Vector3(
      cos*(rootRadius+reach*t**1.2)-sin*curl*t*t+.007*t*Math.sin(t*4.4+wave),
      rootHeight+length*Math.sin(t*(1.54+.31*Math.sin(wave)))+.010*t,
      sin*(rootRadius+reach*t**1.2)*.94+cos*curl*t*t+.007*t*Math.cos(t*4.9+wave),
    );
    for(let j=0;j<=rows;j++){
      const t=j/rows,p=path(t);
      tangent.subVectors(path(Math.min(1,t+.008)),path(Math.max(0,t-.008))).normalize();
      side.crossVectors(tangent,radial).normalize();cross.crossVectors(tangent,side).normalize();
      const swelling=Math.exp(-(((t-bulbCenter)/bulbWidth)**2));
      const closure=Math.sqrt(Math.max(.0004,1-Math.max(0,(t-.85)/.15)**2));
      const radius=(slender*(1-.38*t)+swollen*swelling)*closure;
      shade.copy(body).lerp(bulb,swelling*.93).lerp(band,
        Math.exp(-(((t-bulbCenter+.067)/.047)**2))*.31).lerp(tip,T.MathUtils.smoothstep(t,.83,1)*.72);
      shade.multiplyScalar(pigment*(.80+.25*T.MathUtils.smoothstep(t,.05,.67)));
      for(let k=0;k<=sides;k++){
        const u=k/sides,theta=u*tau;
        const variation=1+.034*Math.sin(theta*3+wave)+.026*Math.cos(theta*7+t*14);
        point.copy(p).addScaledVector(side,Math.cos(theta)*radius*variation)
          .addScaledVector(cross,Math.sin(theta)*radius*(1-.064*swelling));
        vertex(s,point,u,t,shade);
        if(k===0)s.seams.push([base+j*(sides+1),base+j*(sides+1)+sides]);
        if(j===rows||k===sides)continue;
        const first=base+j*(sides+1)+k,next=first+sides+1;
        s.faces.push(first,first+1,next,first+1,next+1,next);
      }
    }
  }
}

function anatomy(variant:number,detail:boolean){
  const scan=skin(),colors=palettes[variant];
  discProfile(scan,colors,detail);
  tentacles(scan,colors,variant===0?29417:12649,detail);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(scan.positions,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(scan.uv,2));
  g.setAttribute('color',new T.Float32BufferAttribute(scan.colors,3));
  g.setIndex(scan.faces);
  g.computeVertexNormals();
  // Preserve separate UVs across the wrap without leaving a lighting seam.
  const normals=g.getAttribute('normal'),n1=new T.Vector3(),n2=new T.Vector3();
  for(const [first,last] of scan.seams){
    n1.fromBufferAttribute(normals,first).add(n2.fromBufferAttribute(normals,last)).normalize();
    normals.setXYZ(first,n1.x,n1.y,n1.z);
    normals.setXYZ(last,n1.x,n1.y,n1.z);
  }
  g.computeBoundingSphere();
  g.boundingSphere!.radius+=.06;
  return g;
}

// Local crown displacement uses the same code in the color and shadow passes.
export const anemoneMotion=`
  float reach=smoothstep(.076,.232,position.y);
  float site=modelMatrix[3].x*.13+modelMatrix[3].z*.055;
  float lag=position.x*7.+position.z*5.+position.y*10.;
  float tide=sin(uOceanTime*1.33+site-lag*.18);
  transformed.x+=reach*reach*(.029*tide+.007*sin(uOceanTime*2.3+lag));
  transformed.z+=reach*reach*(.021*cos(uOceanTime*1.01+site+lag*.32));
  transformed.y+=reach*.009*sin(uOceanTime*1.76+lag*.54+site);
`;

export class ReefAnemones {
  private readonly models=palettes.map((_,i)=>({near:anatomy(i,true),far:anatomy(i,false)}));
  readonly specimens:{mesh:TT.Mesh;normal:TT.Vector3;rock:number;first:TT.Vector3;variant:number}[]=[];
  private readonly eye=new T.Vector3();

  constructor(private readonly scene:TT.Object3D,terrain:TT.Group,
      private readonly material:TT.MeshStandardMaterial,private readonly depth:TT.MeshDepthMaterial){
    const ray=new T.Raycaster();
    for(const site of sites){
      const [x,z,,height]=rockSpecs[site.rock];
      const center=new T.Vector3(x,floorAt(x,z)+height*.28,z);
      const outward=new T.Vector3(...site.face).normalize();
      ray.set(center.addScaledVector(outward,23),outward.clone().negate());
      const surface=ray.intersectObject(terrain.children[site.rock],false)[0];
      if(!surface?.face)continue;
      const normal=(surface.normal??surface.face.normal).clone().normalize();
      const mesh=new T.Mesh(this.models[site.variant].far,material);
      mesh.position.copy(surface.point).addScaledVector(normal,-.043);
      mesh.quaternion.setFromUnitVectors(up,normal);
      mesh.rotateY(site.rock*1.74);
      mesh.scale.setScalar(site.scale);
      mesh.receiveShadow=mesh.castShadow=true;
      mesh.customDepthMaterial=depth;
      scene.add(mesh);
      this.specimens.push({mesh,normal,rock:site.rock,first:surface.point.clone(),variant:site.variant});
    }
  }

  mount(site:ReefAttachment,group:TT.Group){
    const variant=site.slot%this.models.length;
    const mesh=new T.Mesh(this.models[variant].far,this.material);
    mesh.position.copy(site.point).addScaledVector(site.normal,-.043);
    mesh.quaternion.setFromUnitVectors(up,site.normal);
    mesh.rotateY(site.turn);
    mesh.scale.setScalar(site.size);
    mesh.castShadow=mesh.receiveShadow=true;
    mesh.customDepthMaterial=this.depth;
    group.add(mesh);
    const specimen={mesh,normal:site.normal,rock:-1,first:site.point,variant};
    this.specimens.push(specimen);
    return {mesh,release:()=>{this.specimens.splice(this.specimens.indexOf(specimen),1);}};
  }

  update(eye:[number,number,number],quality:number){
    this.eye.set(...eye);
    for(const {mesh,variant} of this.specimens){
      const distance=mesh.position.distanceToSquared(this.eye);
      mesh.visible=!mesh.userData.harvested&&distance<58**2;
      mesh.castShadow=distance<19**2;
      const near=distance<(quality===0?6.8:10.5)**2;
      mesh.geometry=near?this.models[variant].near:this.models[variant].far;
    }
  }

  dispose(){
    for(const {mesh} of this.specimens)this.scene.remove(mesh);
    for(const {near,far} of this.models){near.dispose();far.dispose();}
  }
}
