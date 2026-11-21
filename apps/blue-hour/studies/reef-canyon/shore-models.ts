import * as T from 'three';
import type * as TT from '../../node_modules/@types/three/index';

const smooth = T.MathUtils.smoothstep;

// Paired walking legs from the front hip to the shorter rear pair.
// Each has a broad merus, a narrow lower limb, and a curved tip.
const walkingLegs = [
  [[.092,.145,-.125],[.206,.173,-.137],[.247,.062,-.104],[.273,.008,-.076]],
  [[.103,.141,-.087],[.226,.169,-.065],[.267,.062,-.023],[.290,.008,.014]],
  [[.103,.136,-.055],[.211,.156,.003],[.246,.058,.057],[.266,.008,.101]],
  [[.088,.133,-.026],[.172,.137,.064],[.199,.053,.104],[.217,.008,.147]],
] as const;
const segments = [
  [0,0,.010],[0,.17,.016],[0,.40,.022],[0,.68,.022],[0,.86,.018],
  [0,1,.013],[1,.15,.015],[1,.36,.014],[1,.65,.012],[1,.83,.009],
  [1,1,.007],[2,.21,.007],[2,.50,.0055],[2,.77,.0038],[2,.93,.002],[2,1,.0008],
] as const;
const facets = 10;

export function rigCrab(source: TT.BufferGeometry, material: TT.MeshStandardMaterial) {
  material.vertexColors=true;
  const carapace = source.clone();
  const shellPositions = carapace.attributes.position as TT.BufferAttribute;
  const faces: number[] = [];
  const index = carapace.index!;
  for(let i=0;i<index.count;i+=3){
    const face=[index.getX(i),index.getX(i+1),index.getX(i+2)];
    // Separate the usable carapace and claws from fused walking legs in the scan.
    const inShell=face.every(j=>shellPositions.getZ(j)<.032-.126*smooth(Math.abs(shellPositions.getX(j)),.12,.205));
    if(inShell)faces.push(...face);
  }
  carapace.setIndex(faces);
  for(let i=0;i<shellPositions.count;i++)shellPositions.setY(i,shellPositions.getY(i)*.68-.017);
  carapace.setAttribute('color',new T.BufferAttribute(new Float32Array(shellPositions.count*3).fill(1),3));
  carapace.computeVertexNormals();
  const body = new T.Mesh(carapace,material);
  body.castShadow=body.receiveShadow=true;

  const legs=new T.BufferGeometry(), positions=new Float32Array(walkingLegs.length*2*segments.length*facets*3);
  const points=new T.BufferAttribute(positions,3);
  points.setUsage(T.DynamicDrawUsage);
  legs.setAttribute('position',points);
  const facesLegs:number[]=[],uv:number[]=[],colors:number[]=[];
  const ringSize=segments.length*facets;
  const legCenters=Array.from({length:segments.length},()=>new T.Vector3());
  const axis=new T.Vector3(), across=new T.Vector3(), radial=new T.Vector3(), up=new T.Vector3(0,1,0);
  for(let leg=0;leg<8;leg++)for(let ring=0;ring<segments.length;ring++)for(let edge=0;edge<facets;edge++){
    // Sample the scan's walking-leg material islands along the length of the limb.
    const row=leg%4, angle=edge/facets*Math.PI*2;
    const facing=.5+.5*Math.sin(angle);
    const seams=(ring===5||ring===10)?.21:0;
    const tint=.58+facing*.26-seams-.08*smooth(ring,11,15);
    colors.push(tint*1.08,tint*.93,tint*.79);
    uv.push((523+Math.cos(edge/facets*Math.PI*2)*12+row*1.7)/768,
      1-(430-ring*6.3+row*1.8)/768);
    const a=leg*ringSize+ring*facets+edge,b=leg*ringSize+ring*facets+(edge+1)%facets;
    if(ring+1<segments.length)facesLegs.push(a,a+facets,b,b,a+facets,b+facets);
  }
  legs.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  legs.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  legs.setIndex(facesLegs);
  legs.boundingSphere=new T.Sphere(new T.Vector3(0,.09,0),.50);
  const feet=new T.Mesh(legs,material);
  feet.castShadow=feet.receiveShadow=true;
  const group=new T.Group();
  group.add(body,feet);

  const stride=(time:number,effort:number,direction:number,ground?: (x:number,z:number)=>number)=>{
    for(let leg=0;leg<8;leg++){
      const row=leg%4, side=leg<4?1:-1, path=walkingLegs[row];
      const beat=time*33+row*Math.PI+(side>0?0:Math.PI);
      const swipe=Math.sin(beat)*effort*.073*direction;
      const lift=Math.max(0,Math.cos(beat))*effort*.049;
      const toe=path[3];
      const groundY=ground?.(toe[0]*side+swipe,toe[2])??0;
      for(let i=0;i<segments.length;i++){
        const [segment,u]=segments[i];
        const a=path[segment],b=path[segment+1];
        const mobility=smooth(i,0,segments.length-1);
        const support=smooth(i,4,segments.length-1);
        legCenters[i].set(side*T.MathUtils.lerp(a[0],b[0],u)+mobility*swipe,
          T.MathUtils.lerp(a[1],b[1],u)+support*(lift+groundY)+.003*mobility*Math.sin(time*2.1+row),
          T.MathUtils.lerp(a[2],b[2],u)+mobility*lift*.22);
      }
      for(let i=0;i<segments.length;i++){
        const c=legCenters[i], radius=segments[i][2]*(1-row*.059);
        axis.subVectors(legCenters[Math.min(i+1,segments.length-1)],legCenters[Math.max(0,i-1)]).normalize();
        across.crossVectors(axis,up).normalize();
        radial.crossVectors(across,axis);
        for(let k=0;k<facets;k++){
          const angle=k/facets*Math.PI*2;
          const w=Math.cos(angle)*radius*(.92+.09*Math.cos(3*angle));
          const h=Math.sin(angle)*radius*.68;
          points.setXYZ(leg*ringSize+i*facets+k,c.x+across.x*w+radial.x*h,
            c.y+radial.y*h,c.z+across.z*w+radial.z*h);
        }
      }
    }
    body.rotation.z=Math.sin(time*(effort>.2?12.2:2.5))*(.012+effort*.012);
    body.position.y=Math.sin(time*2.5)*.003;
    points.needsUpdate=true;
    legs.computeVertexNormals();
  };
  stride(0,0,1);
  return {mesh:group,geometries:[carapace,legs],stride};
}

export function scallopValves(source: TT.BufferGeometry) {
  const geometry = source.clone();
  // Scan coordinates: the hinge lies on the narrow edge at positive Z.
  // Flip the cupped scan up without exchanging the hinge and the open lip.
  geometry.rotateZ(Math.PI);
  geometry.translate(0, .137, -.212);
  return geometry;
}

export function rigScallop(valve: TT.BufferGeometry, connector: TT.BufferGeometry, mantleShape: TT.BufferGeometry,
  shellMaterial: TT.Material, mantleMaterial: TT.Material) {
  const body = new T.Group();
  body.position.z = .15;
  const joint = new T.Group();
  joint.position.y = .089;
  body.add(joint);
  const upper = new T.Mesh(valve, shellMaterial), lower = new T.Mesh(valve, shellMaterial);
  lower.scale.y = -.62;
  upper.castShadow = upper.receiveShadow = lower.castShadow = lower.receiveShadow = true;
  joint.add(upper, lower);
  const ligament = new T.Mesh(connector, mantleMaterial);
  ligament.rotation.z = Math.PI / 2;
  ligament.receiveShadow = true;
  joint.add(ligament);
  const mantle = new T.Mesh(mantleShape, mantleMaterial);
  mantle.position.z = -.164;
  mantle.scale.set(.151, .013, .168);
  mantle.receiveShadow = true;
  joint.add(mantle);

  const pose = (pitch: number, gape: number) => {
    body.rotation.x = pitch;
    upper.rotation.x = gape * .74;
    lower.rotation.x = -gape * .26;
    mantle.rotation.x = gape * .12;
  };
  return { body, pose };
}
