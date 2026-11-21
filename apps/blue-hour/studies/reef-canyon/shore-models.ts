import * as T from 'three';
import type * as TT from '../../node_modules/@types/three/index';

const smooth = T.MathUtils.smoothstep;

// Hip, raised outer joint, ankle and toe. The four pairs fan along the shell.
const walkingLegs = [
  [[.090,.130,-.121],[.217,.151,-.183],[.262,.043,-.221],[.286,.005,-.259]],
  [[.102,.139,-.086],[.261,.145,-.102],[.278,.047,-.131],[.257,.005,-.149]],
  [[.103,.134,-.051],[.244,.131,.004],[.214,.041,.030],[.182,.005,.061]],
  [[.089,.129,-.017],[.180,.114,.055],[.151,.036,.088],[.119,.005,.109]],
] as const;
const terminalRadius=[.0027,.0030,.0026,.0023];
const segments = [
  [0,0,.010],[0,.17,.016],[0,.40,.022],[0,.68,.024],[0,.86,.019],
  [0,1,.015],[1,.15,.016],[1,.36,.016],[1,.65,.014],[1,.83,.011],
  [1,1,.008],[2,.21,.0085],[2,.50,.0068],[2,.77,.0043],[2,.93,.0031],[2,1,.0018],
] as const;
const facets = 10;

// Landmarks on the two asymmetric chelipeds in the scan, after shell scaling.
const chelipeds=[
  {side:1,wrist:[.207,.245,-.143],hinge:[.216,.165,-.186],edge:-.149},
  {side:-1,wrist:[-.214,.231,-.139],hinge:[-.227,.147,-.179],edge:-.144},
] as const;
const clawRoll=new T.Vector3(0,0,1),clawYaw=new T.Vector3(0,1,0),fingerAxis=new T.Vector3(1,0,0);

function animateClaws(geometry:TT.BufferGeometry){
  const positions=geometry.attributes.position as TT.BufferAttribute;
  const normals=geometry.attributes.normal as TT.BufferAttribute;
  const point=new T.Vector3(),normal=new T.Vector3(),root=new T.Vector3(),tip=new T.Vector3();
  const palm=new T.Quaternion(),steer=new T.Quaternion(),finger=new T.Quaternion();
  const drawn=new Set(geometry.index!.array);
  const claws=chelipeds.map(({side,wrist,hinge,edge})=>{
    const vertices=[];
    for(const i of drawn){
      const x=positions.getX(i),y=positions.getY(i),z=positions.getZ(i);
      const lateral=x*side;
      const weight=smooth(lateral,.116,.195)*(1-smooth(z,-.102,-.053));
      if(weight<.001)continue;
      // The forward finger originates in front of the fixed finger at the scan's hinge.
      const dactyl=(1-smooth(y,hinge[1]-.016,hinge[1]+.028))
        *(1-smooth(z,(edge-.024)+(lateral-.20)*.40,edge+(lateral-.20)*.40));
      vertices.push({i,weight,dactyl,p:new T.Vector3(x,y,z),n:new T.Vector3().fromBufferAttribute(normals,i)});
    }
    return {side,wrist:new T.Vector3(...wrist),hinge:new T.Vector3(...hinge),vertices};
  });
  positions.setUsage(T.DynamicDrawUsage);
  normals.setUsage(T.DynamicDrawUsage);
  geometry.boundingSphere=new T.Sphere(new T.Vector3(0,.16,-.07),.52);

  return (time:number,walking:number,defense:number)=>{
    for(const {side,wrist,hinge,vertices} of claws){
      const sway=Math.sin(time*6.8+side*1.3)*.041*walking;
      const display=defense*(.95+side*.035);
      // Extend the wrists first; then turn the palms out and lift the fingertips.
      const opening=smooth(display,0,.72);
      palm.setFromAxisAngle(clawRoll,-side*(.86+2.66*display+sway));
      palm.premultiply(steer.setFromAxisAngle(fingerAxis,-.42*display));
      palm.premultiply(steer.setFromAxisAngle(clawYaw,side*(-.16+.29*display)));
      root.copy(wrist).add(tip.set(side*(.094*opening-.019),.006+.057*display,-.021-.039*display));
      finger.setFromAxisAngle(fingerAxis,.65*display);
      for(const {i,weight,dactyl,p,n} of vertices){
        point.copy(p);normal.copy(n);
        if(dactyl>.001&&display>.001){
          point.lerp(tip.copy(p).sub(hinge).applyQuaternion(finger).add(hinge),dactyl);
          normal.lerp(tip.copy(n).applyQuaternion(finger),dactyl);
        }
        point.sub(wrist).applyQuaternion(palm).add(root).lerp(p,1-weight);
        const elbow=4*weight*(1-weight)*opening;
        point.x+=side*.017*elbow;
        point.y-=.025*elbow;
        normal.applyQuaternion(palm).lerp(n,1-weight).normalize();
        positions.setXYZ(i,point.x,point.y,point.z);
        normals.setXYZ(i,normal.x,normal.y,normal.z);
      }
    }
    positions.needsUpdate=normals.needsUpdate=true;
  };
}

export function rigCrab(source: TT.BufferGeometry, material: TT.MeshStandardMaterial) {
  material.vertexColors=true;
  const carapace = source.clone();
  const shellPositions = carapace.attributes.position as TT.BufferAttribute;
  const faces: number[] = [];
  const index = carapace.index!;
  for(let i=0;i<index.count;i+=3){
    const face=[index.getX(i),index.getX(i+1),index.getX(i+2)];
    // Separate the usable carapace and claws from fused walking legs in the scan.
    const inShell=face.every(j=>{
      const lateral=Math.abs(shellPositions.getX(j));
      const rearEdge=.032-.126*smooth(lateral,.12,.205);
      const fusedLeg=.034*smooth(lateral,.10,.15)*(1-smooth(shellPositions.getY(j),.17,.26));
      return shellPositions.getZ(j)<rearEdge-fusedLeg;
    });
    if(inShell)faces.push(...face);
  }
  carapace.setIndex(faces);
  for(let i=0;i<shellPositions.count;i++)shellPositions.setY(i,shellPositions.getY(i)*.79-.006);
  carapace.setAttribute('color',new T.BufferAttribute(new Float32Array(shellPositions.count*3).fill(1),3));
  carapace.computeVertexNormals();
  const poseClaws=animateClaws(carapace);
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
  const rearPivot=new T.Vector3(0,.17,.047),rotatedPivot=new T.Vector3();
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

  const stride=(time:number,effort:number,direction:number,ground?: (x:number,z:number)=>number,defense=0)=>{
    const moving=smooth(effort,.11,.48);
    const lead=direction*moving*.025;
    const pitch=.425-moving*.130+.21*defense+.009*Math.sin(time*10);
    body.rotation.set(pitch,0,moving*.030*Math.sin(time*17));
    body.position.copy(rearPivot).sub(rotatedPivot.copy(rearPivot).applyEuler(body.rotation));
    body.position.y+=-.086+moving*.003*Math.sin(time*16);
    poseClaws(time,moving,defense);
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
      knee.x+=slide*.42+lead;
      knee.y+=lift*.36+Math.max(0,hip.y-path[0][1])*.68;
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
