// The one look of everything on the map: colours on vertices, warm light, the players'
// colours, and darkness where the player cannot see. WebGL 2, phones first: no textures
// but the small sight map and, for figures, the baked poses.

import * as THREE from 'three';
import { colorsOf, type Look, PLAIN, tintOf } from '../../net/look';

/** The players' colours, by player number; a match or a room changes them through dressPlayers. */
export const PLAYER_COLORS: string[] = colorsOf([PLAIN, PLAIN, PLAIN, PLAIN]);
/** The number of what belongs to nobody: trees, stones, rubble. */
export const NOBODY = 4;
/** What each player's flags show. */
export const PLAYER_FLAGS: string[] = [PLAIN, PLAIN, PLAIN, PLAIN].map(l => l.flag);

/** Values every material shares; the scene keeps them up to date. */
export const shared = {
  /** How well each tile is seen, 0 to 255, one texel a tile. */
  uSight: { value: null as THREE.DataTexture | null },
  uMapSize: { value: 64 },
  uTeams: { value: [...PLAYER_COLORS, '#ffffff'].map(c => new THREE.Color(c)) },
  /** What each player's walls and roofs are tinted with. */
  uTowns: { value: Array.from({ length: 5 }, () => new THREE.Color(1, 1, 1)) },
  /** Match time in seconds, for what the wind moves. */
  uTime: { value: 0 },
};

/** Puts the players' choices on everything drawn from now on. */
export function dressPlayers(looks: readonly Look[]): void {
  const all = [0, 1, 2, 3].map(i => looks[i] ?? PLAIN);
  colorsOf(all).forEach((css, i) => { PLAYER_COLORS[i] = css; shared.uTeams.value[i].set(css); PLAYER_FLAGS[i] = all[i].flag; const [r, g, b] = tintOf(all[i].town); shared.uTowns.value[i].setRGB(r, g, b); });
}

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

/** What the wind does: a crown leans more the higher it is, a cloth waves more the further from its pole. */
const WIND = {
  crown: 'transformed.x += (sin(uTime * 1.3 + gust) + 0.4 * sin(uTime * 2.9 + gust * 1.7)) * 0.035 * transformed.y;',
  cloth: 'float loose = max(0.0, transformed.x - 0.05); transformed.z += sin(transformed.x * 5.5 - uTime * 6.5 + gust) * 0.16 * loose; transformed.y -= loose * 0.08;',
} as const;

/** Adds the shared look to a material; `poses` makes it draw an animated figure, `wind` lets it move. */
export function dress<M extends THREE.Material>(material: M, poses?: THREE.DataTexture, wind?: keyof typeof WIND): M {
  material.onBeforeCompile = s => {
    Object.assign(s.uniforms, shared, poses ? { uPoses: { value: poses } } : {});
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        ${poses ? BONES_VERTEX : ''}
        attribute float _team;
        #ifdef USE_INSTANCING
          attribute vec2 aLook; // the player's number, and extra brightness; below zero, the golden light of a war cry
        #endif
        uniform vec3 uTeams[5]; uniform vec3 uTowns[5]; uniform float uTime; varying vec3 vTint; varying vec2 vGround;`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        ${poses ? 'mat4 pose = skin(); objectNormal = mat3(pose) * objectNormal;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${poses ? '#ifndef LAMBERT\n mat4 pose = skin();\n #endif\n transformed = (pose * vec4(transformed, 1.0)).xyz * shown();' : ''}
        ${wind ? `#ifdef USE_INSTANCING\n float gust = instanceMatrix[3].x * 0.9 + instanceMatrix[3].z * 0.6; ${WIND[wind]}\n #endif` : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 onMap = vec4(transformed, 1.0); vTint = vec3(1.0);
        #ifdef USE_INSTANCING
          onMap = instanceMatrix * onMap;
          vTint = mix(${poses ? 'vec3(1.0)' : 'uTowns[int(aLook.x + 0.5)]'}, uTeams[int(aLook.x + 0.5)], _team) * (aLook.y < 0.0 ? mix(vec3(1.0), vec3(3.2, 1.9, 0.55), -aLook.y) : vec3(1.0 + aLook.y));
        #endif
        vGround = (modelMatrix * onMap).xz;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\n varying vec3 vTint; varying vec2 vGround; uniform sampler2D uSight; uniform float uMapSize;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= vTint;')
      .replace('#include <opaque_fragment>', `float seen = texture2D(uSight, vGround / uMapSize).r;
        outgoingLight *= mix(vec3(0.36, 0.42, 0.55), vec3(1.0), seen);
        #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => `${poses ? 'figure' : 'plain'}-${wind ?? 'still'}`;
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
