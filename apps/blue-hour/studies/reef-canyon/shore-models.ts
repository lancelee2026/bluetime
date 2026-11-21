import * as T from 'three';
import type * as TT from '../../node_modules/@types/three/index';

const smooth = T.MathUtils.smoothstep;

// Resting hip, raised merus, ankle and toe. The rear pair is shorter and less splayed.
const walkingLegs = [
  [[.090,.143,-.121],[.197,.213,-.139],[.241,.081,-.160],[.270,.005,-.183]],
  [[.102,.139,-.086],[.218,.219,-.094],[.271,.089,-.112],[.291,.005,-.136]],
  [[.103,.134,-.051],[.208,.205,-.039],[.253,.082,-.035],[.273,.005,-.039]],
  [[.089,.129,-.017],[.170,.185,.031],[.206,.070,.052],[.226,.005,.069]],
] as const;
const terminalRadius=[.0027,.0030,.0026,.0023];
const segments = [
  [0,0,.010],[0,.17,.016],[0,.40,.022],[0,.68,.024],[0,.86,.019],
  [0,1,.015],[1,.15,.016],[1,.36,.014],[1,.65,.012],[1,.83,.009],
  [1,1,.007],[2,.21,.007],[2,.50,.0055],[2,.77,.0043],[2,.93,.0031],[2,1,.0018],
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
  for(let i=0;i<shellPositions.count;i++)shellPositions.setY(i,shellPositions.getY(i)*.79-.006);
  carapace.setAttribute('color',new T.BufferAttribute(new Float32Array(shellPositions.count*3).fill(1),3));
  carapace.computeVertexNormals();
  const body = new T.Mesh(carapace,material);
  body.castShadow=body.receiveShadow=true;

  const legs=new T.BufferGeometry(), positions=new Float32Array(walkingLegs.length*2*(segments.length*facets+1)*3);
  const points=new T.BufferAttribute(positions,3);
  points.setUsage(T.DynamicDrawUsage);
  legs.setAttribute('position',points);
  const facesLegs:number[]=[],uv:number[]=[],colors:number[]=[];
  const ringSize=segments.length*facets, verticesPerLeg=ringSize+1;
  const legCenters=Array.from({length:segments.length},()=>new T.Vector3());
  const axis=new T.Vector3(), across=new T.Vector3(), radial=new T.Vector3(), up=new T.Vector3(0,1,0);
  const hip=new T.Vector3(),ankle=new T.Vector3(),knee=new T.Vector3(),toe=new T.Vector3();
  const joints=[hip,knee,ankle,toe];
  for(let leg=0;leg<8;leg++){
    for(let ring=0;ring<segments.length;ring++)for(let edge=0;edge<facets;edge++){
      // Sample the scan's walking-leg material islands along the length of the limb.
      const row=leg%4, angle=edge/facets*Math.PI*2;
      const facing=.5+.5*Math.sin(angle);
      const seams=(ring===5||ring===10)?.18:0;
      const tint=.62+facing*.26-seams-.10*smooth(ring,11,15);
      colors.push(tint*1.08,tint*.93,tint*.79);
      uv.push((523+Math.cos(angle)*12+row*1.7)/768,1-(430-ring*6.3+row*1.8)/768);
      const a=leg*verticesPerLeg+ring*facets+edge,b=a-edge+(edge+1)%facets;
      if(ring+1<segments.length)facesLegs.push(a,a+facets,b,b,a+facets,b+facets);
      else facesLegs.push(a,leg*verticesPerLeg+ringSize,b);
    }
    colors.push(.67,.55,.43);
    uv.push(.68,.57);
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
    const moving=smooth(effort,.11,.48);
    const lead=direction*moving*.025;
    body.rotation.set(.176-moving*.047+.009*Math.sin(time*10),0,moving*.030*Math.sin(time*17));
    body.position.set(0,.006+moving*.004*Math.sin(time*16),0);
    for(let leg=0;leg<8;leg++){
      const row=leg%4, side=leg<4?1:-1, path=walkingLegs[row];
      const phase=(time*4.4+row*.5+(side>0?0:.5))%1;
      const swing=Math.max(0,(phase-.62)/.38);
      const planted=phase<.62;
      const stride=.047*moving*(1-row*.094);
      const slide=direction*stride*(planted?1-2*phase/.62:2*smooth(swing,0,1)-1);
      const lift=planted?0:Math.sin(swing*Math.PI)*(.048-row*.004)*moving;
      for(let k=0;k<joints.length;k++)joints[k].set(side*path[k][0],path[k][1],path[k][2]);
      hip.applyEuler(body.rotation).add(body.position);
      knee.x+=slide*.42+lead;knee.y+=lift*.36;
      ankle.x+=slide*.85+lead;ankle.y+=lift*.78;
      toe.x+=slide+lead;toe.y+=(ground?.(toe.x,toe.z)??0)+lift;
      ankle.y+=(toe.y-path[3][1]-lift)*.56;
      for(let i=0;i<segments.length;i++){
        const [segment,u]=segments[i];
        legCenters[i].lerpVectors(joints[segment],joints[segment+1],u);
        if(segment===2){
          legCenters[i].x+=side*(.003+row*.0007)*Math.sin(u*Math.PI);
          legCenters[i].z+=.006*Math.sin(u*Math.PI);
        }
      }
      for(let i=0;i<segments.length;i++){
        const c=legCenters[i], toeBlend=smooth(i,10,segments.length-1);
        const radius=T.MathUtils.lerp(segments[i][2]*(1-row*.053),terminalRadius[row],toeBlend);
        axis.subVectors(legCenters[Math.min(i+1,segments.length-1)],legCenters[Math.max(0,i-1)]).normalize();
        across.crossVectors(axis,up).normalize();
        radial.crossVectors(across,axis);
        for(let k=0;k<facets;k++){
          const angle=k/facets*Math.PI*2;
          const w=Math.cos(angle)*radius*(.96+.08*Math.cos(3*angle));
          const h=Math.sin(angle)*radius*.70;
          points.setXYZ(leg*verticesPerLeg+i*facets+k,c.x+across.x*w+radial.x*h,
            c.y+radial.y*h,c.z+across.z*w+radial.z*h);
        }
      }
      points.setXYZ(leg*verticesPerLeg+ringSize,toe.x,toe.y-.001,toe.z);
    }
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
