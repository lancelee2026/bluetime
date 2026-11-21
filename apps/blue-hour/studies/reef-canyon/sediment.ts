import * as T from 'three';
import type * as TT from '../../node_modules/@types/three/index';

const capacity = 128;

export class Sediment {
  readonly mesh: TT.Points<TT.BufferGeometry, TT.ShaderMaterial>;
  private readonly seeds = new Float32Array(capacity * 4);
  private readonly directions = new Float32Array(capacity * 3);
  private readonly origins = new Float32Array(capacity * 3);
  private index = 0;
  emitted = 0;

  constructor(clock: { value: number }, resolution: { value: number }) {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.BufferAttribute(this.origins, 3).setUsage(T.DynamicDrawUsage));
    geometry.setAttribute('birth', new T.BufferAttribute(this.seeds, 4).setUsage(T.DynamicDrawUsage));
    geometry.setAttribute('velocity', new T.BufferAttribute(this.directions, 3).setUsage(T.DynamicDrawUsage));
    this.clear();
    const material = new T.ShaderMaterial({
      uniforms: { clock, resolution },
      vertexShader: `
        uniform float clock, resolution;
        attribute vec4 birth;
        attribute vec3 velocity;
        varying float opacity, grain;
        void main() {
          float seconds=clock-birth.x, period=birth.y;
          if(seconds<0.||seconds>=period) {
            opacity=0.;gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;return;
          }
          float u=seconds/period, spread=1.-exp(-seconds*1.7);
          vec3 p=position+vec3(.17*seconds,.035,.07*seconds)+spread*velocity;
          p.y-=.09*u*u;
          vec4 view=modelViewMatrix*vec4(p,1.);
          gl_Position=projectionMatrix*view;
          grain=birth.z;
          opacity=(.60+.4*grain)*smoothstep(0.,.13,seconds)*(1.-smoothstep(.26,1.,u))
            *smoothstep(.15,.55,-view.z)*(1.-smoothstep(9.,18.,-view.z));
          float width=mix(.105,.43,birth.z)*(.24+1.8*spread)*birth.w;
          gl_PointSize=clamp(width*resolution/max(.1,-view.z),1.,108.);
        }`,
      fragmentShader: `
        varying float opacity, grain;
        void main() {
          if(opacity<.004)discard;
          vec2 p=gl_PointCoord*2.-1.;
          float a=atan(p.y,p.x);
          float r=length(p)/(1.+.065*sin(a*3.+grain*42.)+.11*sin(a*5.-grain*31.));
          if(r>1.)discard;
          float density=exp(-4.*r*r)*(1.-smoothstep(.72,1.,r));
          vec3 tint=mix(vec3(.20,.26,.19),vec3(.52,.49,.32),clamp(.51+p.y*.28+grain*.2,0.,1.));
          gl_FragColor=vec4(tint,opacity*.22*density);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false,
    });
    this.mesh = new T.Points(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
  }

  disturb(at: TT.Vector3, time: number, count: number, heading = 0, force = 1) {
    const attributes = this.mesh.geometry.attributes;
    for (let i = 0; i < count; i++) {
      const slot = this.index++ % capacity;
      const seed = Math.random();
      const angle = heading + (Math.random() - .5) * 3.7;
      const speed = (.22 + Math.random() * .54)*force;
      attributes.position.setXYZ(slot, at.x + (Math.random()-.5)*.14*force, at.y, at.z + (Math.random()-.5)*.14*force);
      attributes.birth.setXYZW(slot, time + Math.random()*.15*force, (1.4 + seed*2.3)*force, seed, force);
      attributes.velocity.setXYZ(slot, Math.cos(angle)*speed, (.09 + Math.random()*.37)*force, Math.sin(angle)*speed);
    }
    attributes.position.needsUpdate = attributes.birth.needsUpdate = attributes.velocity.needsUpdate = true;
    this.emitted += count;
  }

  clear() {
    this.index = this.emitted = 0;
    for (let i = 0; i < capacity; i++) this.seeds[i * 4] = -30;
    if (this.mesh) this.mesh.geometry.attributes.birth.needsUpdate = true;
  }
}
