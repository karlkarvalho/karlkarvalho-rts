// The one look of everything on the map: colours on vertices, warm light, the players'
// colours, and darkness where the player cannot see. WebGL 2, phones first: no textures
// but the small sight map and, for figures, the baked poses.

import * as THREE from 'three';

/** The players' colours, by player number. */
export const PLAYER_COLORS = ['#3d8bff', '#ff4b3e', '#ffc227', '#37c25e'] as const;

/** Values every material shares; the scene keeps them up to date. */
export const shared = {
  /** How well each tile is seen, 0 to 255, one texel a tile. */
  uSight: { value: null as THREE.DataTexture | null },
  uMapSize: { value: 64 },
  uTeams: { value: PLAYER_COLORS.map(c => new THREE.Color(c)) },
};

const BONES_VERTEX = /* glsl */`
  attribute vec4 aBones; attribute vec4 aWeights; attribute float aPart;
  attribute vec2 aPose; // the row of the baked pose, and which held things show
  uniform highp sampler2D uPoses;
  mat4 bone(float i) {
    int x = int(i + 0.5) * 3, y = int(aPose.x + 0.5);
    vec4 a = texelFetch(uPoses, ivec2(x, y), 0), b = texelFetch(uPoses, ivec2(x + 1, y), 0), c = texelFetch(uPoses, ivec2(x + 2, y), 0);
    return mat4(a.x, b.x, c.x, 0.0, a.y, b.y, c.y, 0.0, a.z, b.z, c.z, 0.0, a.w, b.w, c.w, 1.0);
  }
  mat4 skin() { return bone(aBones.x) * aWeights.x + bone(aBones.y) * aWeights.y + bone(aBones.z) * aWeights.z + bone(aBones.w) * aWeights.w; }
  // Part 0 is always there; part n shows when bit n-1 of the mask is set.
  float shown() { return aPart < 0.5 ? 1.0 : mod(floor(aPose.y / exp2(aPart - 1.0)), 2.0); }
`;

/** Adds the shared look to a material; `poses` makes it draw an animated figure. */
export function dress<M extends THREE.Material>(material: M, poses?: THREE.DataTexture): M {
  material.onBeforeCompile = s => {
    Object.assign(s.uniforms, shared, poses ? { uPoses: { value: poses } } : {});
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        ${poses ? BONES_VERTEX : ''}
        attribute float _team;
        #ifdef USE_INSTANCING
          attribute vec2 aLook; // the player's number, and extra brightness
        #endif
        uniform vec3 uTeams[4]; varying vec3 vTint; varying vec2 vGround;`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        ${poses ? 'mat4 pose = skin(); objectNormal = mat3(pose) * objectNormal;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${poses ? '#ifndef LAMBERT\n mat4 pose = skin();\n #endif\n transformed = (pose * vec4(transformed, 1.0)).xyz * shown();' : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 onMap = vec4(transformed, 1.0); vTint = vec3(1.0);
        #ifdef USE_INSTANCING
          onMap = instanceMatrix * onMap;
          vTint = mix(vec3(1.0), uTeams[int(aLook.x + 0.5)], _team) * (1.0 + aLook.y);
        #endif
        vGround = (modelMatrix * onMap).xz;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\n varying vec3 vTint; varying vec2 vGround; uniform sampler2D uSight; uniform float uMapSize;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= vTint;')
      .replace('#include <opaque_fragment>', `float seen = texture2D(uSight, vGround / uMapSize).r;
        outgoingLight *= mix(vec3(0.36, 0.42, 0.55), vec3(1.0), seen);
        #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => poses ? 'figure' : 'plain';
  return material;
}

/** A vertex colour from a CSS colour, in the space the shaders work in. */
export function rgb(css: string): [number, number, number] { const c = new THREE.Color(css); return [c.r, c.g, c.b]; }

/** Paints a whole geometry one colour (or in the player's), so it can join the others. */
export function painted(g: THREE.BufferGeometry, css: string, team = false): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g, n = out.attributes.position.count, c = team ? [1, 1, 1] : rgb(css);
  const color = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) color.set([c[0], c[1], c[2], 1], i * 4);
  out.deleteAttribute('uv'); out.deleteAttribute('uv1');
  out.computeVertexNormals();
  out.setAttribute('color', new THREE.BufferAttribute(color, 4));
  out.setAttribute('_team', new THREE.BufferAttribute(new Float32Array(n).fill(team ? 1 : 0), 1));
  return out;
}
