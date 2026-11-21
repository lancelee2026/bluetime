import * as T from 'three';

// Foliose colonies grow outward from a low, buried holdfast. The ridged upper and
// lower tissue are joined around the living margin. No detached fingers or caps.
export function folioseCoral(form: 'rose' | 'lettuce' | 'shelf', detail = true) {
  const positions: number[] = [], indices: number[] = [], uv: number[] = [];
  const spokes = detail ? 56 : 28, rings = detail ? 14 : 8;
  const shellSize = 1 + rings * spokes;
  const folds = form === 'rose' ? 10 : form === 'lettuce' ? 7 : 5;
  for (let side = 0; side < 2; side++) {
    const sign = side ? -1 : 1;
    positions.push(0, -.075 + sign * .034, 0);
    uv.push(.5, .5);
    for (let ring = 1; ring <= rings; ring++) {
      const t = ring / rings;
      for (let i = 0; i < spokes; i++) {
        const a = i * Math.PI * 2 / spokes;
        const lobe = Math.cos(folds * a + .6 * Math.sin(3 * a));
        const ripple = Math.cos((folds * 2 + 1) * a + t * 5);
        const radius = t * (.83 + .105 * lobe + .034 * ripple + .10 * Math.cos(a + .8));
        const sweep = a + .16 * t * t;
        const cup = form === 'shelf' ? .26 : .52;
        const terraces = (.5 + .5 * Math.sin(3 * a + t * 21)) ** 3;
        const y = -.075 + cup * t ** .72 + t * t * (.13 * lobe + .031 * ripple)
          + (.088 + .045 * t) * t * terraces + sign * (.015 + .019 * (1 - t));
        const x = radius * Math.cos(sweep), z = radius * Math.sin(sweep) * (form === 'shelf' ? .73 : 1);
        positions.push(x, y, z);
        uv.push(.5 + x * .48, .5 + z * .48);
      }
    }
    const offset = side * shellSize;
    const at = (j: number, i: number) => offset + 1 + (j - 1) * spokes + i % spokes;
    const face = (a: number, b: number, c: number) => side ? indices.push(a, c, b) : indices.push(a, b, c);
    for (let i = 0; i < spokes; i++) face(offset, at(1, i + 1), at(1, i));
    for (let j = 1; j < rings; j++) {
      for (let i = 0; i < spokes; i++) {
        const a = at(j, i), b = at(j, i + 1), c = at(j + 1, i), d = at(j + 1, i + 1);
        face(a, b, c);
        face(b, d, c);
      }
    }
  }
  for (let i = 0; i < spokes; i++) {
    const a = 1 + (rings - 1) * spokes + i, b = a - i + (i + 1) % spokes;
    const c = a + shellSize, d = b + shellSize;
    indices.push(a, b, c, b, d, c);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}
