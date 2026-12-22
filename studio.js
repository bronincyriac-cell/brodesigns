// Shared look of the 3D views: soft studio light, matte plastic with fine print lines, and the site's filament colour.
(function (root) {
  const FILAMENTS = [['Violet', '#5b3df5', 9], ['Coral', '#ff5a3c', 3], ['Pink', '#f58ab8', 6], ['Sky', '#2fa8e0', 4], ['Green', '#2fa35b', 5], ['Lime', '#c9f03a', 10]];
  function setup(T, r) {
    r.outputEncoding = T.sRGBEncoding; r.physicallyCorrectLights = false;
    const s = new T.Scene(), room = new T.Mesh(new T.SphereGeometry(10, 24, 16), new T.MeshBasicMaterial({ color: 0x8f8f96, side: T.BackSide })); s.add(room);
    const soft = (x, y, z, w, h, v) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ side: T.DoubleSide })); m.material.color.setScalar(v); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
    soft(-5, 6, 5, 7, 5, 5); soft(6, 3, 5, 3, 7, 2.6); soft(0, 2, 8, 9, 2, 1.6); soft(0, -6, 0, 12, 12, 0.5);
    const g = new T.PMREMGenerator(r), env = g.fromScene(s, 0.03).texture; g.dispose(); return env;
  }
  const colour = (T, c) => new T.Color(c).convertSRGBToLinear();
  // axis: the way the layers stack ('y' or 'z'); layer: their height in model units
  function plastic(T, env, c, o = {}) {
    const m = new T.MeshStandardMaterial({ color: colour(T, c), roughness: 0.48, metalness: 0, envMap: env, envMapIntensity: o.light === undefined ? 0.72 : o.light, ...o.more });
    if (o.layer) {
      const ax = o.axis === 'y' ? 'vec3(0.,1.,0.)' : 'vec3(0.,0.,1.)', f = (2 * Math.PI / o.layer).toFixed(4);
      m.onBeforeCompile = p => {
        p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nvarying float vLay; varying vec3 vAx;').replace('#include <begin_vertex>', `#include <begin_vertex>\nvLay = dot(position, ${ax}); vAx = normalMatrix * ${ax};`);
        p.fragmentShader = p.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vLay; varying vec3 vAx;')
          .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\nfloat lw = fwidth(vLay) * ${f}; normal = normalize(normal + normalize(vAx) * sin(vLay * ${f}) * 0.2 * (1. - smoothstep(1.2, 3., lw)));`);
      };
      m.customProgramCacheKey = () => ax + f;
    }
    return m;
  }
  const glow = a => a.map(v => v ** 2.2); // picture colours, for the linear light maths
  const theme = hex => document.documentElement.style.setProperty('--fil', hex);
  root.Studio = { FILAMENTS, setup, plastic, colour, glow, theme };
})(window);
