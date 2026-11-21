import { shallowSite } from './open-water';

export function surfaceHeight(x:number,z:number,t:number) {
  return shallowSite.waterline + .052*Math.sin(.59*x+.42*z-t*1.18)
    + .028*Math.sin(-.43*x+1.03*z-t*1.54)+.013*Math.sin(1.51*x+.91*z-t*2.21);
}

const waves=`
const float seaLevel=9.;
float waveHeight(vec2 p,float t){
 return .052*sin(dot(p,vec2(.59,.42))-t*1.18)
  +.028*sin(dot(p,vec2(-.43,1.03))-t*1.54)+.013*sin(dot(p,vec2(1.51,.91))-t*2.21);
}
`;

export const surfaceWaves=waves+`
vec2 waveSlope(vec2 p,float t){
 return .052*vec2(.59,.42)*cos(dot(p,vec2(.59,.42))-t*1.18)
  +.028*vec2(-.43,1.03)*cos(dot(p,vec2(-.43,1.03))-t*1.54)
  +.013*vec2(1.51,.91)*cos(dot(p,vec2(1.51,.91))-t*2.21);
}
float lensWaterline(vec3 eye,vec3 ray,float t){
 float eyeHeight=eye.y-seaLevel-waveHeight(eye.xz,t);
 float lensRange=.19*(1.-smoothstep(.057,.127,abs(eyeHeight)));
 vec3 lens=eye+ray*lensRange;
 float ripple=.004*sin(dot(lens.xz,vec2(21.,11.))-t*2.3)*smoothstep(0.,.16,lensRange);
 return lens.y-seaLevel-waveHeight(lens.xz,t)-ripple;
}
`;

export const atmosphere=`
uniform sampler2D uSurfaceDetail,uDaylight;
// The panorama azimuth aligns its photographed sun with the underwater light.
const vec3 airSun=vec3(-.585058,.743008,-.325032);
// Rotate the panorama as a sphere. A direction-dependent UV offset shears low clouds.
vec3 movingSkyRay(vec3 ray){
 float rotation=.056*sin(uOceanTime*.011)+.012*sin(uOceanTime*.021);
 vec2 xz=mat2(cos(rotation),-sin(rotation),sin(rotation),cos(rotation))*ray.xz;
 return vec3(xz.x,ray.y,xz.y);
}
vec3 daylight(vec3 ray){
 vec3 skyRay=movingSkyRay(ray);
 float azimuth=atan(skyRay.x,-skyRay.z+.0000001)/6.283185307;
 float elevation=asin(clamp(skyRay.y,0.,1.))/1.570796327;
 float v=clamp(1.-elevation,.002,.998);
 // Repeat in the sampler, and use a second chart at atan's discontinuity.
 float alternate=atan(-skyRay.x,skyRay.z+.0000001)/6.283185307+.5;
 vec3 primarySky=texture2D(uDaylight,vec2(azimuth+.764508,v)).rgb;
 vec3 acrossSeam=texture2D(uDaylight,vec2(alternate+.764508,v)).rgb;
 return mix(primarySky,acrossSeam,smoothstep(.32,.42,abs(azimuth)));
}

vec3 openSea(vec3 eye,vec3 ray){
 if(ray.y>=0.)return daylight(ray);
 float distance=min(240.,max(.019,eye.y-seaLevel-waveHeight(eye.xz,uOceanTime))/max(.001,-ray.y));
 vec2 p=eye.xz+ray.xz*distance;
 // One bounded refinement follows the real wave plane without a near-plane hole.
 float swell=waveHeight(p,uOceanTime)-waveHeight(eye.xz,uOceanTime);
 distance=min(240.,max(.015,eye.y-seaLevel-waveHeight(eye.xz,uOceanTime)-swell*.68)/max(.001,-ray.y));
 p=eye.xz+ray.xz*distance;
 vec2 drift=uOceanTime*vec2(.031,-.024);
 vec3 low=texture2D(uSurfaceDetail,p*.137+drift).rgb;
 vec2 chop=texture2D(uSurfaceDetail,mat2(.77,-.64,.64,.77)*p*.57-drift.yx*1.2).rg-.5;
 float far=smoothstep(3.,22.,distance);
 vec2 ripple=texture2D(uSurfaceDetail,p*1.13+drift*1.2+chop*.22).rg-.5;
 vec2 slope=waveSlope(p,uOceanTime)*1.46+(low.rg-.5)*.135+chop*.088+ripple*.030*(1.-far);
 vec3 normal=normalize(vec3(-slope.x,1.,-slope.y));
 vec3 reflection=reflect(ray,normal);
 float fresnel=.037+.963*pow(1.-clamp(dot(-ray,normal),0.,1.),4.5);
 vec3 skylight=daylight(reflection);
 // The broad sun reflection remains bounded as the footprint grows near the horizon.
 float facingSun=max(0.,dot(movingSkyRay(reflection),airSun));
 float gloss=pow(facingSun,mix(95.,54.,far))*mix(.48,.31,far);
 // Breakers follow the main wave. The film behind a crest moves with that wave
 // and is shaped by broad bands of wind, with no per-texel white noise.
 vec2 heading=normalize(vec2(.59,.42));
 vec2 wind=vec2(dot(p,heading)-uOceanTime*1.63,dot(p,vec2(-heading.y,heading.x)));
 vec3 crestDetail=texture2D(uSurfaceDetail,wind*vec2(.48,.19)+vec2(.12,.47)).rgb;
 float crestHeight=waveHeight(p+.19*(crestDetail.rg-.5),uOceanTime);
 float phase=dot(p,vec2(.59,.42))-uOceanTime*1.18;
 float spine=sin(phase);
 float foamPatch=smoothstep(.49,.70,crestDetail.b);
 float crest=smoothstep(.062,.085,crestHeight)*smoothstep(.76,.98,spine)*foamPatch;
 float trail=smoothstep(.052,.078,crestHeight)*smoothstep(.58,.91,sin(phase+.41))*foamPatch;
 float foam=(crest*.43+trail*.11)*(1.-smoothstep(8.,25.,distance));
 vec3 body=mix(vec3(.012,.110,.160),vec3(.020,.211,.265),smoothstep(.23,.83,low.b));
 vec3 water=mix(body,skylight,mix(.16,.91,fresnel))+vec3(1.29,1.09,.79)*gloss;
 water=mix(water,vec3(.63,.78,.83),foam);
 vec3 horizon=daylight(normalize(vec3(ray.x,0.,ray.z)));
 return mix(water,horizon,max(smoothstep(38.,204.,distance),smoothstep(-.007,0.,ray.y)));
}
`;
