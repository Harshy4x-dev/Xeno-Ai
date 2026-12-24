import * as THREE from "three";

type NexusController = {
  select: (index: number) => void;
  stop: () => void;
};

export function startNexus(canvas: HTMLCanvasElement): NexusController {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
  camera.position.set(0, 0, 7);

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  } catch {
    return { select: () => undefined, stop: () => undefined };
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.8));
  renderer.setClearColor(0x000000, 0);

  const globe = new THREE.Group();
  scene.add(globe);

  const sphere = new THREE.Mesh(
    new THREE.SphereGeometry(1.55, 48, 32),
    new THREE.MeshBasicMaterial({
      color: 0x153e50,
      wireframe: true,
      transparent: true,
      opacity: 0.22
    })
  );
  globe.add(sphere);

  const nodePositions: THREE.Vector3[] = [];
  const count = 90;
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const y = 1 - (i / (count - 1)) * 2;
    const radius = Math.sqrt(1 - y * y);
    const theta = goldenAngle * i;
    nodePositions.push(new THREE.Vector3(
      Math.cos(theta) * radius * 1.55,
      y * 1.55,
      Math.sin(theta) * radius * 1.55
    ));
  }

  const pointGeometry = new THREE.BufferGeometry().setFromPoints(nodePositions);
  const points = new THREE.Points(
    pointGeometry,
    new THREE.PointsMaterial({ color: 0x63ddf5, size: 0.035, transparent: true, opacity: 0.8 })
  );
  globe.add(points);

  const lineVertices: number[] = [];
  for (let i = 0; i < nodePositions.length; i++) {
    for (let j = i + 1; j < nodePositions.length; j++) {
      if (nodePositions[i].distanceTo(nodePositions[j]) < 0.53) {
        lineVertices.push(
          nodePositions[i].x, nodePositions[i].y, nodePositions[i].z,
          nodePositions[j].x, nodePositions[j].y, nodePositions[j].z
        );
      }
    }
  }
  const networkGeometry = new THREE.BufferGeometry();
  networkGeometry.setAttribute("position", new THREE.Float32BufferAttribute(lineVertices, 3));
  const network = new THREE.LineSegments(
    networkGeometry,
    new THREE.LineBasicMaterial({ color: 0x00c8ed, transparent: true, opacity: 0.2 })
  );
  globe.add(network);

  const ringMaterial = new THREE.MeshBasicMaterial({
    color: 0x00d9ff,
    transparent: true,
    opacity: 0.23,
    side: THREE.DoubleSide
  });
  const rings: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.85 + i * 0.13, 0.003, 8, 180), ringMaterial.clone());
    ring.rotation.set(0.7 + i * 0.35, 0.25 + i * 0.6, i * 0.45);
    globe.add(ring);
    rings.push(ring);
  }

  const core = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 24, 24),
    new THREE.MeshBasicMaterial({ color: 0x9af2ff })
  );
  const glow = new THREE.PointLight(0x00d9ff, 2.2, 5);
  globe.add(core, glow);
  glow.position.set(0, 0, 0.2);

  const moduleNodes = [12, 34, 56, 76].map((index) => {
    const marker = new THREE.Mesh(
      new THREE.SphereGeometry(0.075, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0x9af2ff })
    );
    marker.position.copy(nodePositions[index]);
    globe.add(marker);
    return marker;
  });

  let active = -1;
  let frame = 0;
  let stopped = false;
  const resize = () => {
    const width = Math.max(canvas.clientWidth, 1);
    const height = Math.max(canvas.clientHeight, 1);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  const animate = () => {
    if (stopped) return;
    frame = requestAnimationFrame(animate);
    const time = performance.now() * 0.00025;
    globe.rotation.y = time * 0.65;
    globe.rotation.x = Math.sin(time * 0.7) * 0.12;
    rings.forEach((ring, index) => {
      ring.rotation.z += 0.0007 * (index % 2 ? -1 : 1);
    });
    moduleNodes.forEach((node, index) => {
      const pulse = 1 + Math.sin(performance.now() * 0.003 + index) * 0.16;
      node.scale.setScalar(active === index ? pulse * 1.6 : pulse);
      (node.material as THREE.MeshBasicMaterial).color.set(active === index ? 0xffffff : 0x65dff6);
    });
    renderer.render(scene, camera);
  };
  animate();

  return {
    select(index: number) {
      active = index >= 0 && index < moduleNodes.length ? index : -1;
    },
    stop() {
      stopped = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Points || object instanceof THREE.LineSegments) {
          object.geometry.dispose();
          const material = object.material;
          if (Array.isArray(material)) material.forEach((item) => item.dispose());
          else material.dispose();
        }
      });
      renderer.dispose();
    }
  };
}
