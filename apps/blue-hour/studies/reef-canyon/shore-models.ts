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

// Joints and palm limits on the two asymmetric scan limbs, after shell scaling.
const chelipeds=[
  {side:1,shoulder:[.151,.224,-.144],elbow:[.223,.260,-.151],wrist:[.278,.219,-.161],palmEnd:.122},
  {side:-1,shoulder:[-.154,.212,-.132],elbow:[-.226,.241,-.139],wrist:[-.282,.199,-.149],palmEnd:.109},
] as const;
const clawRoll=new T.Vector3(0,0,1),clawYaw=new T.Vector3(0,1,0);

function buildClaws(geometry:TT.BufferGeometry){
  const points=Array.from(geometry.attributes.position.array);
  const uv=Array.from(geometry.attributes.uv.array);
  const colors=new Array(points.length).fill(1);
  const indices=Array.from(geometry.index!.array);
  const parts=new Map<number,{side:number;moving:boolean}>();
  const hinges:TT.Vector3[]=[];
  const sections=16, sides=16;

  const sculpt=(path:TT.CatmullRomCurve3,side:number,moving:boolean,palm:boolean)=>{
    const start=points.length/3;
    const frames=path.computeFrenetFrames(sections,false);
    const vertex=new T.Vector3();
    for(let ring=0;ring<=sections;ring++){
      const t=ring/sections,center=path.getPointAt(t);
      const palmWidth=.029+.022*Math.sin(Math.PI*t)**.76-.006*smooth(t,.72,1);
      const fingerWidth=(moving?.022:.026)*(.85+.20*Math.sin(Math.PI*t))*(1-.965*t**1.36);
      const radius=palm?palmWidth:fingerWidth;
      for(let j=0;j<sides;j++){
        const angle=j/sides*Math.PI*2;
        const ridges=1+.027*Math.sin(31*t+3*angle)+.019*Math.cos(23*t-5*angle);
        vertex.copy(center)
          .addScaledVector(frames.normals[ring],Math.cos(angle)*radius*ridges)
          .addScaledVector(frames.binormals[ring],Math.sin(angle)*radius*(palm?.90:.78));
        points.push(vertex.x,vertex.y,vertex.z);
        if(palm){
          uv.push(.339+.016*Math.cos(angle)+t*.011,.489+.008*Math.sin(angle)+t*.002);
          const rim=smooth(t,.76,.99), shade=.87+.14*Math.sin(angle)+.08*Math.sin(23*t+4*angle);
          colors.push(shade*(.48+.52*rim),shade*(.65+.38*rim),shade*(1.22+.11*rim));
        }else{
          uv.push(.349+.006*Math.cos(angle)-t*.005,.494+.0025*Math.sin(angle));
          const enamel=.94+.37*smooth(t,.10,.87);
          colors.push(enamel,enamel*1.03,enamel*1.08);
        }
        parts.set(start+ring*sides+j,{side,moving});
        if(ring===sections)continue;
        const a=start+ring*sides+j,b=a-j+(j+1)%sides;
        indices.push(a,b,a+sides,b,b+sides,a+sides);
      }
    }
    for(const ring of [0,sections]){
      const a=start+ring*sides;
      for(let j=1;j<sides-1;j++)
        indices.push(a,a+j+(ring===0?1:0),a+j+(ring===0?0:1));
    }
  };

  for(const {side,palmEnd} of chelipeds){
    hinges.push(new T.Vector3(side*.256,palmEnd+.033,-.174));
    for(const moving of [false,true]){
      const reach=moving?.062:.081, z=moving?-.175:-.134, base=moving?.257:.254;
      const path=new T.CatmullRomCurve3([
        new T.Vector3(side*(base+.007),palmEnd+.041,z),
        new T.Vector3(side*(base-.021),palmEnd-reach*.17,z+(moving?-.009:.008)),
        new T.Vector3(side*(base-.060),palmEnd-reach*.62,z+(moving?-.007:.007)),
        new T.Vector3(side*(base-(moving?.068:.077)),palmEnd-reach,z+(moving?.011:-.019)),
      ]);
      sculpt(path,side,moving,false);
    }
  }
  for(const {side,wrist,palmEnd} of chelipeds){
    const path=new T.CatmullRomCurve3([
      new T.Vector3(side*(Math.abs(wrist[0])-.010),wrist[1]+.013,wrist[2]),
      new T.Vector3(side*.299,palmEnd+.079,-.156),
      new T.Vector3(side*.279,palmEnd+.048,-.153),
      new T.Vector3(side*.250,palmEnd+.024,-.155),
    ]);
    sculpt(path,side,false,true);
  }
  geometry.setAttribute('position',new T.Float32BufferAttribute(points,3));
  geometry.deleteAttribute('normal');
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);
  return {parts,hinges};
}

function palmBoundary(x:number,y:number,joint:typeof chelipeds[number]){
  return x-Math.abs(joint.wrist[0])+(joint.wrist[1]-y)*1.25;
}

function animateClaws(geometry:TT.BufferGeometry, rig:ReturnType<typeof buildClaws>){
  const positions=geometry.attributes.position as TT.BufferAttribute;
  const normals=geometry.attributes.normal as TT.BufferAttribute;
  const point=new T.Vector3(),normal=new T.Vector3();
  const shoulderTurn=new T.Quaternion(),elbowTurn=new T.Quaternion();
  const wristTurn=new T.Quaternion(),fingerTurn=new T.Quaternion();
  const localTurn=new T.Quaternion(),palmTurn=new T.Quaternion();
  const aim=new T.Vector3(),raisedLocal=new T.Vector3();
  const inverseBody=new T.Quaternion(),inverseArm=new T.Quaternion();
  const drawn=new Set(geometry.index!.array);
  const claws=chelipeds.map(({side,shoulder,elbow,wrist},index)=>{
    const elbowPivot=new T.Vector3(...elbow);
    const forearmAxis=new T.Vector3(...wrist).sub(elbowPivot).normalize();
    const vertices=[];
    for(const i of drawn){
      const x=positions.getX(i),y=positions.getY(i),z=positions.getZ(i);
      const lateral=x*side, part=rig.parts.get(i);
      if(part?part.side!==side:lateral<.149)continue;
      const arm=part?1:smooth(lateral,.149,.205)*(1-smooth(z,-.086,-.047));
      if(arm<.001)continue;
      const along=(x-elbow[0])*forearmAxis.x+(y-elbow[1])*forearmAxis.y+(z-elbow[2])*forearmAxis.z;
      // Keep the scan continuous at the shoulder socket and the elbow crease.
      const forearm=part?1:arm*smooth(along,-.020,.023);
      vertices.push({i,arm,forearm,hand:!!part,moving:part?.moving??false,
        p:new T.Vector3(x,y,z),n:new T.Vector3().fromBufferAttribute(normals,i)});
    }
    return {side,shoulder:new T.Vector3(...shoulder),elbowPivot,wrist:new T.Vector3(...wrist),
      hinge:rig.hinges[index],hingeAxis:new T.Vector3(.68,0,-side*.73).normalize(),
      scanAim:new T.Vector3(-side*.109,-.191,.009).normalize(),
      tuckedAim:new T.Vector3(-side*.89,-.45,-.06),
      forwardAim:new T.Vector3(-side*.13,.76,-1.32),
      raisedAim:new T.Vector3(side*.27,.77,-.64),vertices};
  });
  positions.setUsage(T.DynamicDrawUsage);
  normals.setUsage(T.DynamicDrawUsage);
  geometry.boundingSphere=new T.Sphere(new T.Vector3(0,.16,-.07),.56);

  const rotate=(pivot:TT.Vector3,turn:TT.Quaternion)=>{
    point.sub(pivot).applyQuaternion(turn).add(pivot);
    normal.applyQuaternion(turn);
  };
  return (time:number,walking:number,defense:number,bodyRotation:TT.Quaternion)=>{
    inverseBody.copy(bodyRotation).invert();
    for(const {side,shoulder,elbowPivot,wrist,hinge,hingeAxis,scanAim,tuckedAim,forwardAim,raisedAim,vertices} of claws){
      const sway=Math.sin(time*6.8+side*1.3)*.026*walking;
      const lift=side>0?smooth(defense,0,.96):smooth(defense,.055,1);
      const bend=1-lift;
      const shoulderLift=smooth(lift,0,.82);
      const elbowBend=smooth(lift,.13,.94);
      shoulderTurn.setFromAxisAngle(clawRoll,side*(.04+.40*shoulderLift));
      shoulderTurn.premultiply(palmTurn.setFromAxisAngle(clawYaw,side*.19*shoulderLift));
      elbowTurn.setFromAxisAngle(clawRoll,side*.43*elbowBend);
      elbowTurn.premultiply(palmTurn.setFromAxisAngle(clawYaw,side*.44*elbowBend));

      // Aim the raised pincers relative to the feet after the two arm joints have moved.
      inverseArm.copy(shoulderTurn).multiply(elbowTurn).invert();
      raisedLocal.copy(raisedAim).applyQuaternion(inverseBody).applyQuaternion(inverseArm);
      aim.copy(tuckedAim).multiplyScalar(bend*bend)
        .addScaledVector(forwardAim,2*lift*bend).addScaledVector(raisedLocal,lift*lift).normalize();
      wristTurn.setFromUnitVectors(scanAim,aim);
      // Turn the pincer opening toward the threat once the wrist is up.
      const reveal=smooth(lift,.42,.92);
      wristTurn.premultiply(palmTurn.setFromAxisAngle(aim,-side*.84*reveal+sway));
      fingerTurn.setFromAxisAngle(hingeAxis,.45*smooth(lift,.51,.96));
      for(const {i,arm,forearm,hand,moving,p,n} of vertices){
        point.copy(p);normal.copy(n);
        if(moving)rotate(hinge,fingerTurn);
        // Only rotate across each joint. Blending positions shrinks the palm during large turns.
        if(hand)rotate(wrist,wristTurn);
        if(forearm>.001)rotate(elbowPivot,forearm===1?elbowTurn:localTurn.identity().slerp(elbowTurn,forearm));
        if(arm>.001)rotate(shoulder,arm===1?shoulderTurn:localTurn.identity().slerp(shoulderTurn,arm));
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
      const y=shellPositions.getY(j)*.79-.006;
      const joint=shellPositions.getX(j)>0?chelipeds[0]:chelipeds[1];
      const z=shellPositions.getZ(j);
      const scanPalm=lateral>.149&&z<-.078&&palmBoundary(lateral,y,joint)>-.018;
      return z<rearEdge-fusedLeg&&!scanPalm;
    });
    if(inShell)faces.push(...face);
  }
  carapace.setIndex(faces);
  for(let i=0;i<shellPositions.count;i++)shellPositions.setY(i,shellPositions.getY(i)*.79-.006);
  const scanNormals=carapace.attributes.normal;
  const clawRig=buildClaws(carapace);
  carapace.computeVertexNormals();
  const normal=carapace.attributes.normal;
  const scanNormal=new T.Vector3();
  for(let i=0;i<scanNormals.count;i++){
    scanNormal.fromBufferAttribute(scanNormals,i);
    scanNormal.y/=.79;
    scanNormal.normalize();
    normal.setXYZ(i,scanNormal.x,scanNormal.y,scanNormal.z);
  }
  const poseClaws=animateClaws(carapace,clawRig);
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

  const footPhases=new Float32Array(8).fill(-1);
  const stride=(time:number,effort:number,direction:number,ground?: (x:number,z:number)=>number,defense=0,
    onLanding?: (x:number,z:number)=>void)=>{
    const moving=smooth(effort,.11,.48);
    const lead=direction*moving*.025;
    const pitch=.425-moving*.130+.21*defense+.009*Math.sin(time*10);
    body.rotation.set(pitch,0,moving*.030*Math.sin(time*17));
    body.position.copy(rearPivot).sub(rotatedPivot.copy(rearPivot).applyEuler(body.rotation));
    body.position.y+=-.086+moving*.003*Math.sin(time*16);
    poseClaws(time,moving,defense,body.quaternion);
    for(let leg=0;leg<8;leg++){
      const row=leg%4, side=leg<4?1:-1, path=walkingLegs[row];
      const turns=time*4.4+row*.5+(side>0?0:.5);
      const phase=turns-Math.floor(turns);
      const previous=footPhases[leg];
      footPhases[leg]=moving>.05?turns:-Infinity;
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
      if(onLanding&&moving>.05&&planted&&turns>=previous&&turns-previous<.62
          &&Math.floor(turns)>Math.floor(previous)){
        onLanding(toe.x,toe.z);
      }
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
