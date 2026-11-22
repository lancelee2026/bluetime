import { shallowSite } from './open-water';

export function surfaceHeight(x:number,z:number,t:number) {
  return shallowSite.waterline + .072*Math.sin(.59*x+.42*z-t*1.18)
    + .033*Math.sin(-.43*x+1.03*z-t*1.54)+.013*Math.sin(1.51*x+.91*z-t*2.21);
}

const waves=`
const float seaLevel=9.;
float waveHeight(vec2 p,float t){
 return .072*sin(dot(p,vec2(.59,.42))-t*1.18)
  +.033*sin(dot(p,vec2(-.43,1.03))-t*1.54)+.013*sin(dot(p,vec2(1.51,.91))-t*2.21);
}
`;

export const surfaceWaves=waves+`
vec2 waveSlope(vec2 p,float t){
 return .072*vec2(.59,.42)*cos(dot(p,vec2(.59,.42))-t*1.18)
  +.033*vec2(-.43,1.03)*cos(dot(p,vec2(-.43,1.03))-t*1.54)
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
 // Bounded wave intersections keep the foam locked to the crests near the eye.
 for(int i=0;i<2;i++){
  float delta=eye.y+ray.y*distance-seaLevel-waveHeight(p,uOceanTime);
  float slope=min(-.021,ray.y-dot(waveSlope(p,uOceanTime),ray.xz));
  float correction=clamp(delta/slope,-distance*.40,distance*.40);
  distance=clamp(distance-correction*(1.-smoothstep(11.,30.,distance)),.018,240.);
  p=eye.xz+ray.xz*distance;
 }
 vec2 drift=uOceanTime*vec2(.031,-.024);
 vec3 low=texture2D(uSurfaceDetail,p*.137+drift).rgb;
 vec2 chop=texture2D(uSurfaceDetail,mat2(.77,-.64,.64,.77)*p*.57-drift.yx*1.2).rg-.5;
 float far=smoothstep(3.,22.,distance);
 vec2 ripple=texture2D(uSurfaceDetail,p*1.13+drift*1.2+chop*.22).rg-.5;
 vec2 slope=waveSlope(p,uOceanTime)*1.46+(low.rg-.5)*.135+chop*.088+ripple*.030*(1.-far);
 vec3 normal=normalize(vec3(-slope.x,1.,-slope.y));
 vec3 reflection=reflect(ray,normalize(mix(normal,vec3(0.,1.,0.),.14+.20*far)));
 float fresnel=.037+.963*pow(1.-clamp(dot(-ray,normal),0.,1.),4.5);
 vec3 skylight=daylight(reflection);
 // The broad sun reflection remains bounded as the footprint grows near the horizon.
 float facingSun=max(0.,dot(movingSkyRay(reflection),airSun));
 float gloss=pow(facingSun,mix(72.,45.,far))*mix(.35,.24,far);

 // Crest and wake are in the travelling wave's space. Wake time is continuous
 // across the visible strip, so older patches spread and dissolve behind it.
 vec2 heading=normalize(vec2(.59,.42)), crosswind=vec2(-heading.y,heading.x);
 float phase=dot(p,vec2(.59,.42))-uOceanTime*1.18-1.570796327;
 float lag=atan(sin(phase),cos(phase));
 vec2 wind=vec2(dot(p,heading)-uOceanTime*1.63,dot(p,crosswind));
 vec3 breaks=texture2D(uSurfaceDetail,wind*vec2(.18,.38)+vec2(.12,.47)).rgb;
 float crestHeight=waveHeight(p-heading*lag/.724,uOceanTime);
 float exposure=smoothstep(.058,.091,crestHeight)*smoothstep(.33,.65,breaks.b);
 float fray=(breaks.r-.5)*.19;
 float crestBand=smoothstep(-.29,-.05,lag+fray)*(1.-smoothstep(.06,.27,lag+fray));
 float wakeAge=max(0.,-lag);
 // Loose foam lags the travelling crest and stretches as it drains away.
 vec2 wakeFlow=wind+vec2(uOceanTime*.47+.30*wakeAge*wakeAge,
   .10*sin(wind.x*1.9-wakeAge*3.+uOceanTime*.66));
 vec3 lace=texture2D(uSurfaceDetail,wakeFlow*vec2(1.32,.56)+vec2(.16,.72)+breaks.rg*.19).rgb;
 float wakeBand=smoothstep(.05,.23,wakeAge)*(1.-smoothstep(.43,.93,wakeAge));
 float wake=exposure*wakeBand*smoothstep(.38+wakeAge*.14,.73,lace.b);
 float crest=exposure*crestBand*(.70+.30*lace.g);
 float foam=(.16*crest+.41*wake)*(1.-smoothstep(11.,33.,distance));

 vec3 body=mix(vec3(.012,.110,.160),vec3(.020,.211,.265),smoothstep(.23,.83,low.b));
 vec3 water=mix(body,skylight,mix(.14,.83,fresnel))+vec3(1.29,1.09,.79)*gloss;
 float face=exposure*smoothstep(-.05,.17,lag)*(1.-smoothstep(.31,.88,lag))*(1.-far);
 water*=1.-.18*face;
 vec3 aerated=mix(vec3(.43,.61,.65),vec3(.91,.92,.86),clamp(crestBand*.7+lace.r*.42,0.,1.));
 water=mix(water,aerated,clamp(foam,0.,.86));
 vec3 horizon=daylight(normalize(vec3(ray.x,0.,ray.z)));
 return mix(water,horizon,max(smoothstep(38.,204.,distance),smoothstep(-.007,0.,ray.y)));
}
`;
