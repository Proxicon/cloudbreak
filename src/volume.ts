import { BackSide, BoxGeometry, Color, Mesh, Scene } from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn, Loop, cameraFar, cameraNear, cameraPosition, cameraViewMatrix, float,
  perspectiveDepthToViewZ, positionWorld, screenCoordinate, time, uniform, vec2, vec3,
  vec4, viewportDepthTexture,
} from 'three/tsl';

const center = [0, 12, -124] as const;
const half = [58, 9, 27] as const;

export function createVolume(scene: Scene) {
  const hazeColor = uniform(new Color('#ead1a4'));
  const opacity = uniform(0.13);
  const material = new MeshBasicNodeMaterial({
    side: BackSide,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    fog: false,
  });

  material.fragmentNode = Fn(() => {
    const origin = cameraPosition;
    const direction = positionWorld.sub(origin).normalize();
    const localStart = origin.sub(vec3(...center));
    const bounds = vec3(...half);
    const inverseRay = vec3(1).div(direction.add(vec3(0.000001)));
    const intersectionA = bounds.negate().sub(localStart).mul(inverseRay);
    const intersectionB = bounds.sub(localStart).mul(inverseRay);
    const entries = intersectionA.min(intersectionB);
    const exits = intersectionA.max(intersectionB);
    const start = entries.x.max(entries.y).max(entries.z).max(0);
    const last = exits.x.min(exits.y).min(exits.z);
    const sceneZ = perspectiveDepthToViewZ(viewportDepthTexture(), cameraNear, cameraFar);
    const directionZ = cameraViewMatrix.mul(vec4(direction, 0)).z.min(-0.00001);
    const segment = last.min(sceneZ.div(directionZ)).sub(start).max(0);
    const step = segment.div(12);
    const dither = screenCoordinate.xy.dot(vec2(0.06711056, 0.00583715)).fract().mul(52.9829189).fract();
    const thickness = float(0).toVar();

    Loop(12, ({ i }) => {
      const distance = start.add(i.toFloat().add(dither).mul(step));
      const sample = localStart.add(direction.mul(distance)).div(bounds);
      const envelope = sample.length().smoothstep(0.38, 1).oneMinus();
      const drift = time.mul(0.17);
      const wave = sample.x.mul(6).add(sample.z.mul(4)).add(drift).sin()
        .mul(sample.y.mul(10).sub(sample.z.mul(3)).sub(drift).sin());
      const billow = sample.x.mul(10).sub(sample.z.mul(4)).add(sample.y.mul(7)).add(drift).sin();
      const density = wave.mul(0.22).add(billow.mul(0.12)).add(0.60).mul(envelope);
      thickness.addAssign(density.mul(step));
    });

    const extinction = thickness.mul(0.12).negate().exp().oneMinus().mul(opacity);
    return vec4(hazeColor, extinction);
  })();

  const geometry = new BoxGeometry(half[0] * 2, half[1] * 2, half[2] * 2);
  const mesh = new Mesh(geometry, material);
  mesh.position.set(...center);
  mesh.name = 'High graphics canyon haze volume';
  mesh.visible = false;
  scene.add(mesh);

  const midnight = new Color('#7897bb');
  const daylight = new Color('#e5d8b8');
  const evening = new Color('#eeb47c');
  let previousHour = -10;

  return {
    update(hour: number, enabled: boolean,fog=1) {
      mesh.visible = enabled;
      if (!enabled || Math.abs(hour - previousHour) < 0.025) return;
      previousHour = hour;
      const elevation = Math.sin((hour - 5.8) * Math.PI / 12.2);
      const sun = Math.min(1, Math.max(0, (elevation + 0.14) / 0.8));
      const sunset = sun * (1 - Math.max(0, Math.min(1, elevation * 1.7)));
      hazeColor.value.copy(midnight).lerp(daylight, sun).lerp(evening, sunset * 0.7);
      opacity.value = fog*(0.08 + sun * 0.09 + sunset * 0.07);
    },
    dispose() {
      scene.remove(mesh);
      geometry.dispose();
      material.dispose();
    },
  };
}
