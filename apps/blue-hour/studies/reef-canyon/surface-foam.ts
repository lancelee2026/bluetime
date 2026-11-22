import * as T from 'three';
import type * as TT from '../../node_modules/@types/three/index';
import {surfaceWaves} from './surface-view';

export function crestFoam(clock:{value:number},detail:TT.Texture) {
  const positions:number[]=[],indices:number[]=[],patches:number[]=[];
  const sections=8, lanes=10;
  for(let swell=-3;swell<=3;swell++){
    for(let lane=-12;lane<=12;lane++){
      const start=positions.length/3;
      for(let row=0;row<=sections;row++){
        for(let col=0;col<=lanes;col++){
          positions.push(col/lanes,row/sections,0);
          patches.push(swell,lane);
          if(row===sections||col===lanes)continue;
          const v=start+row*(lanes+1)+col, below=v+lanes+1;
          indices.push(v,below,v+1,v+1,below,below+1);
        }
      }
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('wavePatch',new T.Float32BufferAttribute(patches,2));
  geometry.setIndex(indices);

  const vertexShader=`
    uniform float uOceanTime;
    attribute vec2 wavePatch;
    varying vec3 foamWorld,foamNormal;
    varying vec2 foamUV;
    varying float density,foamSeed;
    ${surfaceWaves}
    const vec2 wind=vec2(.814637,.579972);
    const vec2 crosswind=vec2(-.579972,.814637);
    const float frequency=.724224;
    const float period=8.675;
    const float laneSpan=1.68;
    float hashCell(vec2 cell){
      vec3 p=fract(vec3(cell.x,cell.y,cell.x)*vec3(.1031,.11369,.13787));
      p+=dot(p,p.yzx+19.19);
      return fract((p.x+p.y)*p.z);
    }
    float rim(vec2 uv,float seed,float time){
      float envelope=smoothstep(.01,.20,uv.x)*(1.-smoothstep(.79,.99,uv.x));
      float waviness=sin(uv.x*14.+seed*11.+time*.63)*.07
        +sin(uv.x*27.-seed*18.+time*1.1)*.04;
      float cross=uv.y+waviness;
      float back=smoothstep(.035,.71,cross);
      float front=1.-smoothstep(.72,1.01,cross);
      float lobes=.74+.16*sin(uv.x*18.+seed*12.-time*.81)+.10*sin(uv.x*39.-seed*8.+time*.95);
      float lip=smoothstep(.33,.66,cross)*(1.-smoothstep(.73,.98,cross));
      float overturn=sin(cross*18.-time*6.2+seed*12.+uv.x*5.9);
      return max(0.,envelope*back*front*(lobes+lip*overturn*.12));
    }
    void main(){
      float travel=uOceanTime*1.18/frequency;
      float first=floor((dot(cameraPosition.xz,wind)-travel-period*.25)/period);
      float column=floor(dot(cameraPosition.xz,crosswind)/laneSpan);
      vec2 cell=vec2(first,column)+wavePatch;
      float seed=hashCell(cell), variation=hashCell(cell+vec2(17.,-31.));
      float peak=travel+period*(cell.x+.25);
      float along=laneSpan*cell.y+(variation-.5)*.39;
      float width=mix(.62,1.62,variation);
      float span=mix(.65,1.08,seed);
      vec2 crown=wind*peak+crosswind*(along+(position.x-.5)*width);
      float wave=waveHeight(crown,uOceanTime);
      float depth=(position.y-.70)*span;
      vec2 p=crown+wind*depth;
      float lift=smoothstep(.054,.093,wave)*smoothstep(.19,.72,seed);
      if(lift<.012||distance(p,cameraPosition.xz)>26.){
        density=0.;
        foamSeed=0.;
        foamWorld=vec3(0.);foamNormal=vec3(0.,1.,0.);foamUV=vec2(0.);
        gl_Position=vec4(2.,2.,2.,1.);
        return;
      }
      float shape=rim(position.xy,seed,uOceanTime);
      float thickness=(.061+.061*variation)*lift;
      float eps=.014;
      float across=(rim(position.xy+vec2(eps,0.),seed,uOceanTime)-rim(position.xy-vec2(eps,0.),seed,uOceanTime))*.5/(eps*width);
      float slope=(rim(position.xy+vec2(0.,eps),seed,uOceanTime)-rim(position.xy-vec2(0.,eps),seed,uOceanTime))*.5/(eps*span);
      vec2 grade=waveSlope(p,uOceanTime)+thickness*(crosswind*across+wind*slope);
      foamWorld=vec3(p.x,seaLevel+waveHeight(p,uOceanTime)+.003+shape*thickness,p.y);
      foamNormal=normalize(vec3(-grade.x,1.,-grade.y));
      foamUV=position.xy;
      foamSeed=seed;
      float tail=smoothstep(.01,.24,position.y)*(1.-smoothstep(.36,.72,position.y))
        *smoothstep(.03,.15,position.x)*(1.-smoothstep(.85,.97,position.x));
      density=lift*max(shape,.29*tail);
      gl_Position=projectionMatrix*viewMatrix*vec4(foamWorld,1.);
    }`;
  const fragmentShader=`
    uniform float uOceanTime;
    uniform sampler2D uFoamDetail;
    varying vec3 foamWorld,foamNormal;
    varying vec2 foamUV;
    varying float density,foamSeed;
    ${surfaceWaves}
    vec2 rolledFoam(vec2 uv,float time){
      // The foam speeds up as it turns over the lip. Lateral shear keeps the
      // bubbles together in streaks and stretches them across the falling face.
      float arc=uv.y+.097*sin((uv.y-.16)*6.283185);
      float fold=sin(uv.x*14.+uv.y*7.-time*2.35+foamSeed*15.);
      float eddy=sin(uv.x*26.-uv.y*9.+time*1.75+foamSeed*21.);
      float cross=uv.x+.046*fold+.020*eddy;
      return vec2(cross+foamSeed,arc-time*.67+.051*fold+.026*eddy+foamSeed*.73);
    }
    vec2 bubbleMarks(vec2 flow,float distance){
      vec2 cells=flow*vec2(21.,7.);
      vec2 grid=floor(cells);
      vec3 variant=fract(vec3(grid.x,grid.y,grid.x)*vec3(.1031,.11369,.13787));
      variant+=dot(variant,variant.yzx+17.19);
      variant=fract((variant.xxy+variant.yzz)*variant.zyx);
      vec2 center=.5+(variant.rg-.5)*.24;
      vec2 local=fract(cells)-center;
      local.x*=.80+.47*variant.b;
      float radius=.13+.17*variant.g;
      float cell=length(local);
      float edge=max(.025,.78*max(length(dFdx(cells)),length(dFdy(cells))));
      float hole=1.-smoothstep(radius-edge,radius+edge,cell);
      float rim=(1.-smoothstep(radius+.045-edge,radius+.045+edge,cell))-hole;
      float visibility=(1.-smoothstep(.07,.39,edge))*(1.-smoothstep(9.,21.,distance));
      return vec2(hole,rim)*visibility;
    }
    void main(){
      vec3 ray=foamWorld-cameraPosition;
      float distance=length(ray);
      if(density<.018||distance>25.)discard;
      vec3 view=ray/max(distance,.001);
      float dry=smoothstep(-.014,.021,lensWaterline(cameraPosition,view,uOceanTime));
      if(dry<.018)discard;
      float flowTime=uOceanTime;
      vec2 flow=rolledFoam(foamUV,flowTime);
      vec3 broad=texture2D(uFoamDetail,flow*vec2(1.34,.88)+vec2(.18,.43)).rgb;
      vec3 fine=texture2D(uFoamDetail,flow*vec2(3.3,2.5)+broad.rg*.14).rgb;
      float lip=smoothstep(.27,.67,foamUV.y);
      float falling=smoothstep(.73,.98,foamUV.y);
      float folds=smoothstep(.29,.69,broad.b*.72+fine.r*.28);
      vec2 cells=bubbleMarks(flow,distance);
      float gaps=cells.x*(.17+.23*falling);
      float alpha=smoothstep(.023,.40,density*(.57+.43*folds-gaps))*(1.-smoothstep(11.,24.,distance))*dry;
      if(alpha<.018)discard;
      vec3 n=normalize(foamNormal);
      float lit=max(0.,dot(n,vec3(-.45,.86,-.25)));
      float glaze=pow(max(0.,dot(reflect(view,n),vec3(-.45,.86,-.25))),7.);
      float white=lit*(.60+.37*lip)*(.62+.38*folds);
      vec3 color=mix(vec3(.19,.36,.40),vec3(1.04,1.07,1.01),white);
      color+=vec3(.074,.090,.091)*(glaze*.70+cells.y*.61);
      color*=1.-cells.x*(.21+.13*falling);
      color=mix(color,vec3(.38,.58,.66),smoothstep(9.,30.,distance)*.50);
      gl_FragColor=vec4(color,alpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`;
  const material=new T.ShaderMaterial({
    uniforms:{uOceanTime:clock,uFoamDetail:{value:detail}},
    vertexShader,fragmentShader,transparent:true,depthWrite:false,side:T.DoubleSide,
  });
  const mesh=new T.Mesh(geometry,material);
  mesh.frustumCulled=false;
  mesh.renderOrder=12;
  return mesh;
}
