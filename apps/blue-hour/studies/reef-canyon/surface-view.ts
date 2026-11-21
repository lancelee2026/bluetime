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
uniform sampler2D uSurfaceDetail;
const vec3 airSun=vec3(-.461132,.609175,-.645185);
const vec3 airHorizon=vec3(.47,.67,.78);
float cloudNoise(vec2 p){return texture2D(uWaterNoise,p).r;}
vec3 daylight(vec3 ray,bool sunDisc){
 float h=max(0.,ray.y);
 float mu=clamp(dot(ray,airSun),0.,1.);
 vec3 clear=mix(airHorizon,vec3(.014,.131,.432),pow(h,.36));
 clear+=vec3(.19,.108,.040)*pow(mu,13.);
 vec2 p=ray.xz/max(.20,ray.y+.18)*.038+vec2(.421,.69)+uOceanTime*vec2(.00043,.000085);
 float large=cloudNoise(p);
 float shape=cloudNoise(p*2.31+vec2(.19,.42));
 float detail=cloudNoise(p*6.13+vec2(.42,.38));
 float mass=large*.66+shape*.27+detail*.07;
 float clouds=smoothstep(.455,.627,mass)*smoothstep(.085,.32,h);
 float bright=cloudNoise(p+vec2(-.014,-.009))*.66+cloudNoise((p+vec2(-.011,-.008))*2.31+vec2(.19,.42))*.27+detail*.07;
 float relief=smoothstep(-.07,.075,mass-bright);
 vec3 cloud=mix(vec3(.67,.79,.90),vec3(1.13,1.12,1.05),relief);
 vec3 sky=mix(clear,cloud,clouds);
 sky+=vec3(.35,.26,.14)*pow(mu,75.)*(1.-clouds*.65);
 if(sunDisc)sky+=vec3(6.2,4.5,2.6)*smoothstep(.99976,.99994,mu)*(1.-clouds*.81);
 return sky;
}

vec3 openSea(vec3 eye,vec3 ray){
 if(ray.y>=0.)return daylight(ray,true);
 float distance=min(240.,max(.019,eye.y-seaLevel-waveHeight(eye.xz,uOceanTime))/max(.001,-ray.y));
 vec2 p=eye.xz+ray.xz*distance;
 // One bounded refinement follows the real wave plane without a near-plane hole.
 float swell=waveHeight(p,uOceanTime)-waveHeight(eye.xz,uOceanTime);
 distance=min(240.,max(.015,eye.y-seaLevel-waveHeight(eye.xz,uOceanTime)-swell*.68)/max(.001,-ray.y));
 p=eye.xz+ray.xz*distance;
 vec2 drift=uOceanTime*vec2(.031,-.024);
 vec3 low=texture2D(uSurfaceDetail,p*.137+drift).rgb;
 vec2 chop=texture2D(uSurfaceDetail,mat2(.77,-.64,.64,.77)*p*.57-drift.yx*1.2).rg-.5;
 vec2 ripple=texture2D(uSurfaceDetail,p*1.93+drift*1.8+chop*.16).rg-.5;
 vec2 slope=waveSlope(p,uOceanTime)*1.54+(low.rg-.5)*.17+chop*.115+ripple*.065;
 vec3 normal=normalize(vec3(-slope.x,1.,-slope.y));
 vec3 reflection=reflect(ray,normal);
 float fresnel=.037+.963*pow(1.-clamp(dot(-ray,normal),0.,1.),4.5);
 vec3 skylight=daylight(reflection,false);
 float gloss=pow(max(0.,dot(reflection,airSun)),88.)*.75;
 float swellTop=smoothstep(.045,.080,waveHeight(p+.17*chop,uOceanTime));
 float ragged=texture2D(uWaterNoise,p*.78+vec2(.16,.33)+drift*.2).r;
 float lace=texture2D(uWaterNoise,p*1.95+chop*.26-drift*.8).r;
 float foam=swellTop*smoothstep(.52,.74,ragged)*smoothstep(.44,.67,lace)*(1.-smoothstep(12.,33.,distance));
 vec3 body=mix(vec3(.013,.116,.167),vec3(.022,.225,.272),smoothstep(.25,.83,low.b));
 vec3 water=mix(body,skylight,mix(.17,.97,fresnel))+vec3(1.4,1.14,.75)*gloss;
 water=mix(water,vec3(.82,.96,.98),foam*.84);
 return mix(water,airHorizon,smoothstep(38.,204.,distance));
}
`;
